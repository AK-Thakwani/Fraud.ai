from __future__ import annotations

import argparse
import gc
from pathlib import Path

import joblib
import numpy as np
from sklearn import metrics
from sklearn.ensemble import IsolationForest

from train_ieee import (
    require_packages,
    csv_columns,
    transaction_dtypes,
    reduce_identity_memory,
    add_time_features,
    chronological_indices,
    fit_preprocessor,
    transform_partition,
    metric_report,
    print_report,
)

SEED = 42


def train_isolation_forest(
    data_dir: Path,
    model_path: Path,
):
    pd, np, xgb, metrics, joblib = require_packages()

    transaction_path = data_dir / "train_transaction.csv"
    identity_path = data_dir / "train_identity.csv"

    if not transaction_path.exists():
        raise FileNotFoundError(
            f"Missing transaction file:\n{transaction_path}"
        )

    if not identity_path.exists():
        raise FileNotFoundError(
            f"Missing identity file:\n{identity_path}"
        )

    print("=" * 70)
    print("Fraud.ai — IEEE-CIS Isolation Forest Training")
    print("=" * 70)

    print(f"\nData directory:")
    print(f"  {data_dir}")

    print("\nModel output:")
    print(f"  {model_path}")

    # ---------------------------------------------------------
    # LOAD DATA
    # ---------------------------------------------------------

    print("\nLoading transaction data...")

    transaction = pd.read_csv(
        transaction_path,
        dtype=transaction_dtypes(
            csv_columns(transaction_path)
        ),
    )

    print(f"Transaction shape: {transaction.shape}")

    print("\nLoading identity data...")

    identity = reduce_identity_memory(
        pd.read_csv(identity_path),
        pd,
    )

    print(f"Identity shape: {identity.shape}")

    # ---------------------------------------------------------
    # MERGE
    # ---------------------------------------------------------

    print("\nMerging transaction + identity data...")

    frame = transaction.merge(
        identity,
        on="TransactionID",
        how="left",
        sort=False,
        copy=False,
    )

    del transaction
    del identity
    gc.collect()

    print(f"Merged shape: {frame.shape}")

    # ---------------------------------------------------------
    # FEATURE ENGINEERING
    # ---------------------------------------------------------

    print("\nCreating time/amount features...")

    add_time_features(frame, np)

    # ---------------------------------------------------------
    # CHRONOLOGICAL SPLIT
    # ---------------------------------------------------------

    print("\nCreating chronological 70/15/15 split...")

    train_index, validation_index, test_index = (
        chronological_indices(frame, np)
    )

    y = frame["isFraud"].to_numpy(
        dtype="uint8",
        copy=False,
    )

    print(
        f"Train:      {len(train_index):,} "
        f"rows | fraud={int(y[train_index].sum()):,}"
    )

    print(
        f"Validation: {len(validation_index):,} "
        f"rows | fraud={int(y[validation_index].sum()):,}"
    )

    print(
        f"Test:       {len(test_index):,} "
        f"rows | fraud={int(y[test_index].sum()):,}"
    )

    # ---------------------------------------------------------
    # PREPROCESSING
    # ---------------------------------------------------------

    print("\nFitting preprocessing using TRAINING data only...")

    features, categorical, mappings, removed = fit_preprocessor(
        frame,
        train_index,
        pd,
    )

    print(f"Features:              {len(features)}")
    print(f"Categorical features:  {len(categorical)}")
    print(f"Removed high missing:  {len(removed)}")

    # ---------------------------------------------------------
    # TRAINING MATRIX
    # ---------------------------------------------------------

    print("\nTransforming training data...")

    X_train = transform_partition(
        frame,
        train_index,
        features,
        categorical,
        mappings,
        pd,
    )

    print("Transforming validation data...")

    X_validation = transform_partition(
        frame,
        validation_index,
        features,
        categorical,
        mappings,
        pd,
    )

    # ---------------------------------------------------------
    # IMPUTATION
    # ---------------------------------------------------------

    print("\nCalculating training medians...")

    train_medians = X_train.median()

    print("Filling missing values...")

    X_train = X_train.fillna(train_medians)
    X_validation = X_validation.fillna(train_medians)

    X_train = X_train.astype("float32")
    X_validation = X_validation.astype("float32")

    print(f"Training matrix:    {X_train.shape}")
    print(f"Validation matrix: {X_validation.shape}")

    # ---------------------------------------------------------
    # ISOLATION FOREST
    # ---------------------------------------------------------

    print("\nTraining Isolation Forest...")

    isolation_model = IsolationForest(
        n_estimators=300,
        max_samples=10000,
        contamination="auto",
        random_state=SEED,
        n_jobs=-1,
    )

    isolation_model.fit(X_train)

    print("Isolation Forest training complete.")

    # ---------------------------------------------------------
    # VALIDATION
    # ---------------------------------------------------------

    print("\nGenerating validation anomaly scores...")

    validation_scores = -isolation_model.decision_function(
        X_validation
    )

    y_validation = y[validation_index]

    roc_auc = metrics.roc_auc_score(
        y_validation,
        validation_scores,
    )

    pr_auc = metrics.average_precision_score(
        y_validation,
        validation_scores,
    )

    print("\n" + "=" * 70)
    print("ISOLATION FOREST VALIDATION")
    print("=" * 70)

    print(f"ROC-AUC: {roc_auc:.5f}")
    print(f"PR-AUC:  {pr_auc:.5f}")

    # ---------------------------------------------------------
    # FIND BEST THRESHOLD
    # ---------------------------------------------------------

    precision, recall, thresholds = (
        metrics.precision_recall_curve(
            y_validation,
            validation_scores,
        )
    )

    f1_scores = (
        2 * precision[:-1] * recall[:-1]
        / (
            precision[:-1]
            + recall[:-1]
            + 1e-12
        )
    )

    best_index = int(np.argmax(f1_scores))

    selected_threshold = float(
        thresholds[best_index]
    )

    print(
        f"\nBest validation threshold: "
        f"{selected_threshold:.6f}"
    )

    validation_report = metric_report(
        y_validation,
        validation_scores,
        selected_threshold,
        metrics,
        np,
    )

    print_report(
        "Isolation Forest validation",
        validation_report,
    )

    # ---------------------------------------------------------
    # FREE MEMORY
    # ---------------------------------------------------------

    del X_train
    del X_validation
    del validation_scores

    gc.collect()

    # ---------------------------------------------------------
    # TEST
    # ---------------------------------------------------------

    print("\nTransforming untouched test set...")

    X_test = transform_partition(
        frame,
        test_index,
        features,
        categorical,
        mappings,
        pd,
    )

    X_test = X_test.fillna(train_medians)
    X_test = X_test.astype("float32")

    print("Generating Isolation Forest test scores...")

    test_scores = -isolation_model.decision_function(
        X_test
    )

    y_test = y[test_index]

    test_report = metric_report(
        y_test,
        test_scores,
        selected_threshold,
        metrics,
        np,
    )

    print("\n" + "=" * 70)
    print("FINAL UNTOUCHED TEST")
    print("=" * 70)

    print_report(
        "Isolation Forest",
        test_report,
    )

    # ---------------------------------------------------------
    # SAVE MODEL
    # ---------------------------------------------------------

    model_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    artifact = {
        "artifact_type": "ieee_cis_isolation_forest_v1",

        "model": isolation_model,

        "threshold": selected_threshold,

        "feature_names": features,

        "categorical_features": categorical,

        "frequency_mappings": mappings,

        "missing_categorical_token": "__IEEE_MISSING__",

        "removed_high_missing_features": removed,

        "training_medians": train_medians.to_dict(),

        "split": {
            "method": "chronological_by_TransactionDT",
            "train": 0.70,
            "validation": 0.15,
            "test": 0.15,
            "seed": SEED,
        },

        "metrics": {
            "validation": validation_report,
            "test": test_report,
        },

        "feature_engineering": {
            "time_features": [
                "Transaction_hour",
                "Transaction_day",
                "Transaction_week",
            ],
            "amount_feature": "TransactionAmt_log1p",
        },

        "isolation_forest_config": {
            "n_estimators": 300,
            "max_samples": 10000,
            "contamination": "auto",
            "random_state": SEED,
        },
    }

    joblib.dump(
        artifact,
        model_path,
        compress=3,
    )

    print("\n" + "=" * 70)
    print("COMPLETE")
    print("=" * 70)

    print(f"\nSaved Isolation Forest artifact:")
    print(model_path)

    print("\nThis artifact contains:")
    print("  ✓ Isolation Forest model")
    print("  ✓ preprocessing mappings")
    print("  ✓ training medians")
    print("  ✓ feature names")
    print("  ✓ threshold")
    print("  ✓ validation metrics")
    print("  ✓ test metrics")


def main():

    parser = argparse.ArgumentParser(
        description=(
            "Train Isolation Forest on IEEE-CIS "
            "fraud detection data."
        )
    )

    parser.add_argument(
        "--data-dir",
        type=Path,
        required=True,
        help=(
            "Directory containing "
            "train_transaction.csv and train_identity.csv"
        ),
    )

    parser.add_argument(
        "--model",
        type=Path,
        default=(
            Path(__file__).resolve().parent
            / "models"
            / "ieee_isolation_forest.joblib"
        ),
        help="Output Isolation Forest artifact path.",
    )

    args = parser.parse_args()

    train_isolation_forest(
        data_dir=args.data_dir,
        model_path=args.model,
    )


if __name__ == "__main__":
    main()