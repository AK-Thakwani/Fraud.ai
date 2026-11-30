"""Memory-conscious IEEE-CIS Fraud Detection training pipeline.

This is deliberately independent from train.py and its production artifacts.
It trains only from the labelled Kaggle *train* files and writes a single,
self-contained IEEE artifact suitable for a later, dataset-specific scorer.
"""

from __future__ import annotations

import argparse
import gc
import inspect
import os
from pathlib import Path
from typing import Any


SEED = 42
MISSING_TOKEN = "__IEEE_MISSING__"
TRANSACTION_CATEGORICAL = {
    "ProductCD", "card4", "card6", "P_emaildomain", "R_emaildomain",
    *(f"M{i}" for i in range(1, 10)),
}


def require_packages() -> tuple[Any, Any, Any, Any, Any]:
    """Import runtime dependencies here so --sanity-check gives a clear error."""
    try:
        import joblib
        import numpy as np
        import pandas as pd
        import xgboost as xgb
        from sklearn import metrics
    except ImportError as exc:
        raise SystemExit(
            "Missing training dependency: " + str(exc) +
            "\nInstall the AI engine requirements with:\n"
            "  py -3.14 -m pip install -r requirements.txt"
        ) from exc
    return pd, np, xgb, metrics, joblib


def csv_columns(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8") as handle:
        return handle.readline().rstrip("\r\n").split(",")


def transaction_dtypes(columns: list[str]) -> dict[str, str]:
    """Avoid pandas' default float64/object allocation for the large CSV."""
    dtypes: dict[str, str] = {}
    for column in columns:
        if column == "TransactionID":
            dtypes[column] = "uint32"
        elif column == "isFraud":
            dtypes[column] = "uint8"
        elif column == "TransactionDT":
            dtypes[column] = "int32"
        elif column == "TransactionAmt":
            dtypes[column] = "float32"
        elif column in TRANSACTION_CATEGORICAL:
            dtypes[column] = "category"
        else:
            # IEEE numeric columns include legitimate NaNs, so float32 is
            # safer than integer dtypes and halves the default float64 memory.
            dtypes[column] = "float32"
    return dtypes


def reduce_identity_memory(frame: Any, pd: Any) -> Any:
    """Identity is much smaller; downcast it after parsing its mixed columns."""
    for column in frame.columns:
        if column == "TransactionID":
            frame[column] = frame[column].astype("uint32", copy=False)
        elif pd.api.types.is_numeric_dtype(frame[column]):
            frame[column] = pd.to_numeric(frame[column], downcast="float")
        else:
            frame[column] = frame[column].astype("category")
    return frame


def add_time_features(frame: Any, np: Any) -> None:
    # TransactionDT is seconds from a dataset-relative reference point.
    seconds = frame["TransactionDT"].astype("int64", copy=False)
    frame["Transaction_hour"] = ((seconds // 3600) % 24).astype("int8")
    frame["Transaction_day"] = (seconds // 86400).astype("int16")
    frame["Transaction_week"] = (seconds // 604800).astype("int16")
    frame["TransactionAmt_log1p"] = np.log1p(frame["TransactionAmt"].clip(lower=0)).astype("float32")


def chronological_indices(frame: Any, np: Any) -> tuple[Any, Any, Any]:
    order = np.argsort(frame["TransactionDT"].to_numpy(), kind="stable")
    total = len(order)
    train_end, validation_end = int(total * 0.70), int(total * 0.85)
    return order[:train_end], order[train_end:validation_end], order[validation_end:]


def fit_preprocessor(frame: Any, train_index: Any, pd: Any) -> tuple[list[str], list[str], dict[str, dict[Any, float]], list[str]]:
    """Fit all data-dependent preprocessing using training rows only."""
    excluded = {"TransactionID", "isFraud"}
    candidates = [column for column in frame.columns if column not in excluded]
    training_rows = frame.iloc[train_index]
    missing_rate = training_rows[candidates].isna().mean()
    removed = missing_rate[missing_rate > 0.98].index.tolist()
    features = [column for column in candidates if column not in set(removed)]
    categorical = [
        column for column in features
        if pd.api.types.is_object_dtype(frame[column]) or pd.api.types.is_categorical_dtype(frame[column])
    ]
    mappings: dict[str, dict[Any, float]] = {}
    for column in categorical:
        values = training_rows[column].astype("string").fillna(MISSING_TOKEN)
        # Relative frequency is stable across partitions and avoids target use.
        mappings[column] = (values.value_counts(dropna=False) / len(values)).to_dict()
    del training_rows
    return features, categorical, mappings, removed


def transform_partition(frame: Any, index: Any, features: list[str], categorical: list[str], mappings: dict[str, dict[Any, float]], pd: Any) -> Any:
    """Create a numeric XGBoost matrix for one partition without one-hot encoding."""
    subset = frame.iloc[index]
    output: dict[str, Any] = {}
    categorical_set = set(categorical)
    for column in features:
        values = subset[column]
        if column in categorical_set:
            keys = values.astype("string").fillna(MISSING_TOKEN)
            # 0 represents a category unseen in the training partition.
            output[column] = keys.map(mappings[column]).fillna(0).astype("float32")
        else:
            output[column] = values.astype("float32", copy=False)
    return pd.DataFrame(output, index=subset.index)


def metric_report(y_true: Any, probabilities: Any, threshold: float, metrics: Any, np: Any) -> dict[str, Any]:
    predicted = (probabilities >= threshold).astype("uint8")
    matrix = metrics.confusion_matrix(y_true, predicted, labels=[0, 1])
    return {
        "threshold": float(threshold),
        "precision": float(metrics.precision_score(y_true, predicted, zero_division=0)),
        "recall": float(metrics.recall_score(y_true, predicted, zero_division=0)),
        "f1": float(metrics.f1_score(y_true, predicted, zero_division=0)),
        "roc_auc": float(metrics.roc_auc_score(y_true, probabilities)),
        "pr_auc_average_precision": float(metrics.average_precision_score(y_true, probabilities)),
        "confusion_matrix": matrix.astype(int).tolist(),
        "false_positives": int(matrix[0, 1]),
        "false_negatives": int(matrix[1, 0]),
        "predicted_fraud": int(np.sum(predicted)),
    }


def print_report(name: str, report: dict[str, Any]) -> None:
    print(f"{name}: ROC-AUC={report['roc_auc']:.5f}, PR-AUC={report['pr_auc_average_precision']:.5f}, "
          f"precision={report['precision']:.5f}, recall={report['recall']:.5f}, F1={report['f1']:.5f}")
    print(f"{name} confusion matrix [[TN, FP], [FN, TP]]: {report['confusion_matrix']} "
          f"(FP={report['false_positives']}, FN={report['false_negatives']})")


def sanity_check(data_dir: Path) -> int:
    pd, _, xgb, _, _ = require_packages()
    required = [data_dir / "train_transaction.csv", data_dir / "train_identity.csv"]
    absent = [str(path) for path in required if not path.is_file()]
    if absent:
        print("Missing required labelled files:\n  " + "\n  ".join(absent))
        return 1
    transaction_columns = csv_columns(required[0])
    identity_columns = csv_columns(required[1])
    print(f"Dependencies: pandas {pd.__version__}, xgboost {xgb.__version__}")
    print(f"Headers OK: transaction={len(transaction_columns)} columns, identity={len(identity_columns)} columns")
    print("Sanity check passed. No dataset rows were loaded and no model was trained.")
    return 0


def train(data_dir: Path, artifact_path: Path) -> None:
    pd, np, xgb, metrics, joblib = require_packages()
    transaction_path, identity_path = data_dir / "train_transaction.csv", data_dir / "train_identity.csv"
    if not transaction_path.is_file() or not identity_path.is_file():
        raise FileNotFoundError("Both train_transaction.csv and train_identity.csv are required; Kaggle test files are not used.")

    print("Loading labelled IEEE-CIS training files with memory-efficient dtypes...")
    transaction = pd.read_csv(transaction_path, dtype=transaction_dtypes(csv_columns(transaction_path)))
    identity = reduce_identity_memory(pd.read_csv(identity_path), pd)
    print(f"Loaded transaction={transaction.shape}, identity={identity.shape}")
    frame = transaction.merge(identity, on="TransactionID", how="left", sort=False, copy=False)
    del transaction, identity
    gc.collect()
    print(f"Left-joined labelled dataset: {frame.shape}")

    # Feature engineering is label-independent. The chronological split itself
    # was computed solely from TransactionDT, before any fitted preprocessing.
    add_time_features(frame, np)
    train_index, validation_index, test_index = chronological_indices(frame, np)
    y = frame["isFraud"].to_numpy(dtype="uint8", copy=False)
    for name, index in (("train", train_index), ("validation", validation_index), ("test", test_index)):
        positives = int(y[index].sum())
        print(f"{name}: {len(index):,} rows; fraud={positives:,} ({positives / len(index):.3%})")

    features, categorical, mappings, removed = fit_preprocessor(frame, train_index, pd)
    print(f"Features: {len(features)} total; {len(categorical)} frequency-encoded categorical")
    print(f"Removed {len(removed)} training features with >98% missingness: {removed}")
    print("Missing numerical values are retained for XGBoost; categorical missing values have a distinct frequency encoding.")

    X_train = transform_partition(frame, train_index, features, categorical, mappings, pd)
    X_validation = transform_partition(frame, validation_index, features, categorical, mappings, pd)
    y_train, y_validation = y[train_index], y[validation_index]
    positives = int(y_train.sum())
    scale_pos_weight = (len(y_train) - positives) / positives if positives else 1.0
    print(f"Training XGBoost (scale_pos_weight={scale_pos_weight:.3f}, eval_metric=aucpr)...")
    model = xgb.XGBClassifier(
        n_estimators=500, max_depth=7, learning_rate=0.05, subsample=0.8,
        colsample_bytree=0.8, tree_method="hist", n_jobs=-1, random_state=SEED,
        eval_metric="aucpr", objective="binary:logistic", missing=np.nan,
    )
    fit_kwargs = {"eval_set": [(X_validation, y_validation)], "verbose": 50}
    if "early_stopping_rounds" in inspect.signature(model.fit).parameters:
        fit_kwargs["early_stopping_rounds"] = 50
    else:
        model.set_params(early_stopping_rounds=50)
    model.fit(X_train, y_train, **fit_kwargs)

    validation_probabilities = model.predict_proba(X_validation)[:, 1]
    precision, recall, thresholds = metrics.precision_recall_curve(y_validation, validation_probabilities)
    f1_scores = (2 * precision[:-1] * recall[:-1]) / (precision[:-1] + recall[:-1] + 1e-12)
    selected_threshold = float(thresholds[int(np.argmax(f1_scores))])
    validation_report = metric_report(y_validation, validation_probabilities, selected_threshold, metrics, np)
    validation_at_half = metric_report(y_validation, validation_probabilities, 0.5, metrics, np)
    print_report("Validation (selected F1 threshold)", validation_report)
    print_report("Validation (threshold 0.5 comparison)", validation_at_half)
    print(f"Selected validation-only threshold: {selected_threshold:.6f}")

    del X_train, X_validation, validation_probabilities
    gc.collect()
    X_test = transform_partition(frame, test_index, features, categorical, mappings, pd)
    test_probabilities = model.predict_proba(X_test)[:, 1]
    test_report = metric_report(y[test_index], test_probabilities, selected_threshold, metrics, np)
    test_at_half = metric_report(y[test_index], test_probabilities, 0.5, metrics, np)
    print_report("Final untouched test (selected validation threshold)", test_report)
    print_report("Final untouched test (threshold 0.5 comparison)", test_at_half)

    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    artifact = {
        "artifact_type": "ieee_cis_xgboost_frequency_encoded_v1",
        "model": model,
        "threshold": selected_threshold,
        "feature_names": features,
        "categorical_features": categorical,
        "frequency_mappings": mappings,
        "missing_categorical_token": MISSING_TOKEN,
        "removed_high_missing_features": removed,
        "feature_engineering": {"time_features": ["Transaction_hour", "Transaction_day", "Transaction_week"], "amount_feature": "TransactionAmt_log1p"},
        "split": {"method": "chronological_by_TransactionDT", "train": 0.70, "validation": 0.15, "test": 0.15, "seed": SEED},
        "metrics": {"validation": validation_report, "validation_at_0_5": validation_at_half, "test": test_report, "test_at_0_5": test_at_half},
        "scale_pos_weight": float(scale_pos_weight),
    }
    joblib.dump(artifact, artifact_path, compress=3)
    print(f"Saved independent IEEE-CIS artifact: {artifact_path}")
    print("Accuracy is intentionally not reported as a primary metric: with rare fraud, predicting every transaction as legitimate can look accurate while missing fraud.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Train the separate Fraud.ai IEEE-CIS XGBoost baseline.")
    parser.add_argument("--data-dir", type=Path, default=Path(r"E:\ieee-fraud-detection"))
    parser.add_argument("--artifact-path", type=Path, default=Path(__file__).resolve().parent / "models" / "ieee_xgboost_fraud_model.joblib")
    parser.add_argument("--sanity-check", action="store_true", help="Verify packages/files/headers without loading the dataset or training.")
    args = parser.parse_args()
    if args.sanity_check:
        return sanity_check(args.data_dir)
    train(args.data_dir, args.artifact_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
