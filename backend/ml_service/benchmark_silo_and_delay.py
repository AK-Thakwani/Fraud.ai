#!/usr/bin/env python3
"""
Benchmark 1: Single-Bank Silo vs. Cross-Bank Shared Graph Detection
Benchmark 2: Delayed Fraud-Report Label Learning (Day 30, 60, 90 vs. Full Ground Truth)

Outputs: backend/ml_service/models/mule_silo_delay_benchmark.json
"""

import json
import os
import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import train_test_split
from xgboost import XGBClassifier

from train_mule_model import DATASET_DIR, MODEL_DIR, MULE_FEATURE_NAMES, build_account_feature_matrix


def build_features_from_tx_df(accounts, labels, tx):
    dev_counts = accounts.groupby("device_id")["account_id"].transform("count")
    cnic_counts = accounts.groupby("cnic")["account_id"].transform("count")

    feat = pd.DataFrame({"account_id": accounts["account_id"]})
    feat["opened_day"] = accounts["opened_day"].astype(float)
    feat["sim_age_days"] = accounts["sim_age_days"].astype(float)
    feat["is_business_account"] = (accounts["account_type"] != "personal").astype(float)
    feat["device_shared_accounts"] = dev_counts.astype(float)
    feat["cnic_shared_accounts"] = cnic_counts.astype(float)

    tx = tx.copy()
    tx["ts_epoch"] = pd.to_datetime(tx["timestamp"]).astype("int64") // 10**9
    tx["is_cross_inst"] = (tx["sender_institution"] != tx["receiver_institution"]).astype(float)
    tx["is_raast"] = (tx["channel"] == "raast").astype(float)
    tx["is_ibft"] = (tx["channel"] == "1ibft").astype(float)
    tx["is_small_out"] = (tx["amount"] < 25000.0).astype(float)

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

    return feat.merge(labels[["account_id", "is_mule", "typology"]], on="account_id", how="inner")


def eval_binary(X_train, y_train, X_test, y_test):
    pos = int(y_train.sum())
    neg = len(y_train) - pos
    model = XGBClassifier(
        n_estimators=160,
        max_depth=5,
        learning_rate=0.08,
        subsample=0.85,
        colsample_bytree=0.85,
        scale_pos_weight=float(neg) / max(pos, 1),
        eval_metric="aucpr",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)
    probs = model.predict_proba(X_test)[:, 1]
    preds = (probs >= 0.7).astype(int)
    return {
        "roc_auc": round(float(roc_auc_score(y_test, probs)), 4),
        "pr_auc": round(float(average_precision_score(y_test, probs)), 4),
        "precision": round(float(precision_score(y_test, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_test, preds, zero_division=0)), 4),
    }


def run_benchmarks():
    accounts = pd.read_csv(os.path.join(DATASET_DIR, "accounts.csv"))
    labels = pd.read_csv(os.path.join(DATASET_DIR, "labels.csv"))
    full_df = build_account_feature_matrix()

    idx_train, idx_test = train_test_split(
        np.arange(len(full_df)), test_size=0.20, random_state=42, stratify=full_df["typology"]
    )
    train_ids = set(full_df.iloc[idx_train]["account_id"])
    test_ids = set(full_df.iloc[idx_test]["account_id"])

    cross_bank = eval_binary(
        full_df.iloc[idx_train][MULE_FEATURE_NAMES],
        full_df.iloc[idx_train]["is_mule"].astype(int),
        full_df.iloc[idx_test][MULE_FEATURE_NAMES],
        full_df.iloc[idx_test]["is_mule"].astype(int),
    )

    # Experiment A: Single-Bank Silos (HBL, Meezan, Wallet_A)
    silo_dir = os.path.join(DATASET_DIR, "transactions_by_institution")
    silo_results = {}
    for inst in ("HBL", "Meezan", "Wallet_A"):
        inst_accounts = accounts[accounts["institution"] == inst].copy()
        inst_tx = pd.read_csv(os.path.join(silo_dir, f"{inst}.csv"))
        inst_df = build_features_from_tx_df(inst_accounts, labels, inst_tx)
        tr = inst_df[inst_df["account_id"].isin(train_ids)]
        te = inst_df[inst_df["account_id"].isin(test_ids)]
        silo_results[inst] = {
            "accounts": int(len(inst_df)),
            "mules_in_test": int(te["is_mule"].sum()),
            **eval_binary(tr[MULE_FEATURE_NAMES], tr["is_mule"].astype(int), te[MULE_FEATURE_NAMES], te["is_mule"].astype(int)),
        }

    # Experiment B: Delayed Fraud-Report Learning (using confirmed fraud_reports.csv by cutoff day)
    reports = pd.read_csv(os.path.join(DATASET_DIR, "fraud_reports.csv"))
    tx_reported = pd.read_csv(
        os.path.join(DATASET_DIR, "transactions.csv"),
        usecols=["txn_id", "sender_id", "receiver_id"],
    )
    rep_merged = reports.merge(tx_reported, on="txn_id", how="inner")

    X_train_full = full_df.iloc[idx_train][MULE_FEATURE_NAMES]
    X_test_full = full_df.iloc[idx_test][MULE_FEATURE_NAMES]
    y_test_full = full_df.iloc[idx_test]["is_mule"].astype(int)
    train_acc_series = full_df.iloc[idx_train]["account_id"]

    delay_results = {}
    for cutoff_day in (30, 60, 90):
        known = rep_merged[rep_merged["report_day"] <= cutoff_day]
        known_mules = set(known["sender_id"]).union(set(known["receiver_id"]))
        y_train_delayed = train_acc_series.isin(known_mules).astype(int)
        delay_results[f"day_{cutoff_day}"] = {
            "confirmed_mules_known_in_train": int(y_train_delayed.sum()),
            "true_mules_in_train": int(full_df.iloc[idx_train]["is_mule"].sum()),
            **eval_binary(X_train_full, y_train_delayed, X_test_full, y_test_full),
        }

    report = {
        "cross_bank_consortium": cross_bank,
        "single_bank_silos": silo_results,
        "delayed_label_learning": delay_results,
    }
    os.makedirs(MODEL_DIR, exist_ok=True)
    out_path = os.path.join(MODEL_DIR, "mule_silo_delay_benchmark.json")
    with open(out_path, "w") as f:
        json.dump(report, f, indent=2)
    print("\n=== Silo vs Cross-Bank & Delayed-Label Benchmark ===")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    run_benchmarks()
