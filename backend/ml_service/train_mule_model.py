#!/usr/bin/env python3
"""
Train Mule Account & Typology Classifier on the Pakistan Synthetic Financial Mule Network.

Inputs (under ai-engine/data/pakistan_mule_network/massive_dataset/):
  - accounts.csv
  - transactions.csv
  - labels.csv

Outputs (under backend/ml_service/models/):
  - mule_xgb_model.pkl         (Binary is_mule classifier)
  - mule_typology_model.pkl    (Multi-class typology classifier)
  - mule_typology_classes.json (Index -> typology name mapping)
  - mule_metrics.json          (Held-out metrics + look-alike false positive rates)
"""

import json
import os
import pickle
import sys
import time
import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from xgboost import XGBClassifier

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATASET_DIR = os.path.join(
    REPO_ROOT, "ai-engine", "data", "pakistan_mule_network", "massive_dataset"
)
MODEL_DIR = os.path.join(os.path.dirname(__file__), "models")

MULE_FEATURE_NAMES = [
    "opened_day",
    "sim_age_days",
    "is_business_account",
    "device_shared_accounts",
    "cnic_shared_accounts",
    "in_tx_count",
    "in_unique_senders",
    "in_total_amount",
    "in_avg_amount",
    "in_max_amount",
    "out_tx_count",
    "out_unique_receivers",
    "out_total_amount",
    "out_avg_amount",
    "out_max_amount",
    "pass_through_ratio",
    "net_flow_ratio",
    "fan_in_out_product",
    "cross_inst_in_ratio",
    "cross_inst_out_ratio",
    "raast_ratio",
    "ibft_ratio",
    "active_span_days",
    "tx_per_active_day",
    "small_out_ratio",
]


def build_account_feature_matrix(dataset_dir=DATASET_DIR):
    t0 = time.perf_counter()
    print("Loading accounts, labels, and transactions...")
    accounts = pd.read_csv(os.path.join(dataset_dir, "accounts.csv"))
    labels = pd.read_csv(os.path.join(dataset_dir, "labels.csv"))
    tx = pd.read_csv(
        os.path.join(dataset_dir, "transactions.csv"),
        usecols=[
            "sender_id",
            "receiver_id",
            "amount",
            "timestamp",
            "channel",
            "sender_institution",
            "receiver_institution",
        ],
    )
    print(f"Loaded {len(accounts):,} accounts and {len(tx):,} transactions in {time.perf_counter() - t0:.1f}s")

    # Identity-graph sharing degrees
    dev_counts = accounts.groupby("device_id")["account_id"].transform("count")
    cnic_counts = accounts.groupby("cnic")["account_id"].transform("count")

    feat = pd.DataFrame({"account_id": accounts["account_id"]})
    feat["opened_day"] = accounts["opened_day"].astype(float)
    feat["sim_age_days"] = accounts["sim_age_days"].astype(float)
    feat["is_business_account"] = (accounts["account_type"] != "personal").astype(float)
    feat["device_shared_accounts"] = dev_counts.astype(float)
    feat["cnic_shared_accounts"] = cnic_counts.astype(float)

    # Transaction-level helpers
    tx["ts_epoch"] = pd.to_datetime(tx["timestamp"]).astype("int64") // 10**9
    tx["is_cross_inst"] = (tx["sender_institution"] != tx["receiver_institution"]).astype(float)
    tx["is_raast"] = (tx["channel"] == "raast").astype(float)
    tx["is_ibft"] = (tx["channel"] == "1ibft").astype(float)
    tx["is_small_out"] = (tx["amount"] < 25000.0).astype(float)

    # Inbound aggregations (receiver_id)
    in_agg = tx.groupby("receiver_id").agg(
        in_tx_count=("amount", "count"),
        in_unique_senders=("sender_id", "nunique"),
        in_total_amount=("amount", "sum"),
        in_avg_amount=("amount", "mean"),
        in_max_amount=("amount", "max"),
        cross_inst_in_ratio=("is_cross_inst", "mean"),
        in_min_ts=("ts_epoch", "min"),
        in_max_ts=("ts_epoch", "max"),
    )

    # Outbound aggregations (sender_id)
    out_agg = tx.groupby("sender_id").agg(
        out_tx_count=("amount", "count"),
        out_unique_receivers=("receiver_id", "nunique"),
        out_total_amount=("amount", "sum"),
        out_avg_amount=("amount", "mean"),
        out_max_amount=("amount", "max"),
        cross_inst_out_ratio=("is_cross_inst", "mean"),
        raast_ratio=("is_raast", "mean"),
        ibft_ratio=("is_ibft", "mean"),
        small_out_ratio=("is_small_out", "mean"),
        out_min_ts=("ts_epoch", "min"),
        out_max_ts=("ts_epoch", "max"),
    )

    feat = feat.merge(in_agg, left_on="account_id", right_index=True, how="left")
    feat = feat.merge(out_agg, left_on="account_id", right_index=True, how="left")

    num_cols = [c for c in feat.columns if c not in ("account_id", "in_min_ts", "in_max_ts", "out_min_ts", "out_max_ts")]
    feat[num_cols] = feat[num_cols].fillna(0.0)

    # Combined flow & temporal activity features
    in_tot = feat["in_total_amount"]
    out_tot = feat["out_total_amount"]
    feat["pass_through_ratio"] = np.minimum(in_tot, out_tot) / (np.maximum(in_tot, out_tot) + 1.0)
    feat["net_flow_ratio"] = (in_tot - out_tot) / (in_tot + out_tot + 1.0)
    feat["fan_in_out_product"] = feat["in_unique_senders"] * feat["out_unique_receivers"]

    min_ts = np.nanmin(np.vstack([feat["in_min_ts"].to_numpy(), feat["out_min_ts"].to_numpy()]), axis=0)
    max_ts = np.nanmax(np.vstack([feat["in_max_ts"].to_numpy(), feat["out_max_ts"].to_numpy()]), axis=0)
    span_days = np.where(np.isnan(min_ts) | np.isnan(max_ts), 0.0, np.maximum((max_ts - min_ts) / 86400.0, 1.0))
    feat["active_span_days"] = span_days
    total_tx = feat["in_tx_count"] + feat["out_tx_count"]
    feat["tx_per_active_day"] = np.where(span_days > 0, total_tx / span_days, 0.0)

    df = feat.merge(labels[["account_id", "is_mule", "is_legit_hub", "typology"]], on="account_id", how="inner")
    print(f"Engineered {len(MULE_FEATURE_NAMES)} graph/behavioral features in {time.perf_counter() - t0:.1f}s")
    return df


def train_mule_models():
    df = build_account_feature_matrix()
    X = df[MULE_FEATURE_NAMES].astype(float)
    y_bin = df["is_mule"].astype(int)
    typology_classes = sorted(df["typology"].unique().tolist())
    typ_to_idx = {name: i for i, name in enumerate(typology_classes)}
    y_typ = df["typology"].map(typ_to_idx).astype(int)

    # Account-disjoint stratified split by typology
    idx_train, idx_test = train_test_split(
        np.arange(len(df)), test_size=0.20, random_state=42, stratify=y_typ
    )
    X_train, X_test = X.iloc[idx_train], X.iloc[idx_test]
    yb_train, yb_test = y_bin.iloc[idx_train], y_bin.iloc[idx_test]
    yt_train, yt_test = y_typ.iloc[idx_train], y_typ.iloc[idx_test]
    typ_test_names = df["typology"].iloc[idx_test].values

    pos = int(yb_train.sum())
    neg = len(yb_train) - pos
    scale_weight = float(neg) / max(pos, 1)

    print(f"\nTraining Binary Mule Classifier (train={len(X_train):,}, test={len(X_test):,}, pos_weight={scale_weight:.2f})...")
    bin_model = XGBClassifier(
        n_estimators=220,
        max_depth=5,
        learning_rate=0.08,
        subsample=0.85,
        colsample_bytree=0.85,
        scale_pos_weight=scale_weight,
        eval_metric="aucpr",
        random_state=42,
        n_jobs=-1,
    )
    bin_model.fit(X_train, yb_train)

    yb_prob = bin_model.predict_proba(X_test)[:, 1]
    yb_pred = (yb_prob >= 0.7).astype(int)

    # Look-alike false-positive analysis (kameti, remittance, merchant)
    lookalike_fpr = {}
    for look_cls in ("kameti", "remittance", "merchant", "normal"):
        mask = typ_test_names == look_cls
        if mask.any():
            fpr = float((yb_pred[mask] == 1).mean())
            lookalike_fpr[look_cls] = {"count": int(mask.sum()), "false_positive_rate": round(fpr, 4)}

    print("\nTraining Multi-Class Typology Classifier...")
    typ_model = XGBClassifier(
        n_estimators=200,
        max_depth=5,
        learning_rate=0.08,
        subsample=0.85,
        colsample_bytree=0.85,
        objective="multi:softprob",
        num_class=len(typology_classes),
        eval_metric="mlogloss",
        random_state=42,
        n_jobs=-1,
    )
    typ_model.fit(X_train, yt_train)
    yt_pred = typ_model.predict(X_test)

    metrics = {
        "dataset": "sarimahsan/pakistan-financial-mule-network",
        "accounts_total": int(len(df)),
        "train_accounts": int(len(X_train)),
        "test_accounts": int(len(X_test)),
        "feature_names": MULE_FEATURE_NAMES,
        "binary_mule": {
            "roc_auc": round(float(roc_auc_score(yb_test, yb_prob)), 4),
            "pr_auc": round(float(average_precision_score(yb_test, yb_prob)), 4),
            "accuracy": round(float(accuracy_score(yb_test, yb_pred)), 4),
            "precision_at_0_7": round(float(precision_score(yb_test, yb_pred, zero_division=0)), 4),
            "recall_at_0_7": round(float(recall_score(yb_test, yb_pred, zero_division=0)), 4),
            "f1_at_0_7": round(float(f1_score(yb_test, yb_pred, zero_division=0)), 4),
        },
        "lookalike_false_positive_rates": lookalike_fpr,
        "typology_classifier": {
            "accuracy": round(float(accuracy_score(yt_test, yt_pred)), 4),
            "macro_f1": round(float(f1_score(yt_test, yt_pred, average="macro")), 4),
            "classes": typology_classes,
        },
    }

    os.makedirs(MODEL_DIR, exist_ok=True)
    with open(os.path.join(MODEL_DIR, "mule_xgb_model.pkl"), "wb") as f:
        pickle.dump(bin_model, f)
    with open(os.path.join(MODEL_DIR, "mule_typology_model.pkl"), "wb") as f:
        pickle.dump(typ_model, f)
    with open(os.path.join(MODEL_DIR, "mule_typology_classes.json"), "w") as f:
        json.dump(typology_classes, f, indent=2)
    with open(os.path.join(MODEL_DIR, "mule_metrics.json"), "w") as f:
        json.dump(metrics, f, indent=2)

    print("\n=== Pakistan Financial Mule Network Results (Held-Out 20% Accounts) ===")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    train_mule_models()
