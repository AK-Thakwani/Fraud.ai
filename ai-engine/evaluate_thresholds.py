"""
Evaluate XGBoost fraud thresholds on IEEE-CIS.

Purpose:
    Find a practical classification threshold for the existing
    XGBoost model without retraining it.

Design:
    - No hard-coded machine-specific paths.
    - Reuses preprocessing from train_ieee.py.
    - Chronological 70/15/15 split.
    - Threshold is selected using VALIDATION only.
    - TEST remains untouched until the final evaluation.
    - Supports configurable threshold range and optimization metric.

Example:
    py evaluate_thresholds.py ^
        --data-dir E:\\ieee-fraud-detection ^
        --model models\\ieee_xgboost_fraud_model.joblib

Linux/macOS:
    python evaluate_thresholds.py \
        --data-dir /path/to/ieee-fraud-detection \
        --model models/ieee_xgboost_fraud_model.joblib
"""

from __future__ import annotations

import argparse
import gc
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn import metrics

from train_ieee import (
    add_time_features,
    chronological_indices,
    csv_columns,
    reduce_identity_memory,
    transaction_dtypes,
    transform_partition,
)


# ---------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------

DEFAULT_THRESHOLD_START = 0.01
DEFAULT_THRESHOLD_END = 0.50
DEFAULT_THRESHOLD_STEP = 0.01

DEFAULT_SELECTION_METRIC = "f1"

VALID_METRICS = {
    "f1",
    "recall",
    "precision",
    "pr_auc",
}


# ---------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------

def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Evaluate XGBoost classification thresholds "
            "for IEEE-CIS fraud detection."
        )
    )

    parser.add_argument(
        "--data-dir",
        type=Path,
        required=True,
        help=(
            "Directory containing train_transaction.csv "
            "and train_identity.csv."
        ),
    )

    parser.add_argument(
        "--model",
        type=Path,
        required=True,
        help="Path to the saved XGBoost joblib artifact.",
    )

    parser.add_argument(
        "--transaction-file",
        default="train_transaction.csv",
        help="Transaction CSV filename.",
    )

    parser.add_argument(
        "--identity-file",
        default="train_identity.csv",
        help="Identity CSV filename.",
    )

    parser.add_argument(
        "--threshold-start",
        type=float,
        default=DEFAULT_THRESHOLD_START,
        help="Starting threshold.",
    )

    parser.add_argument(
        "--threshold-end",
        type=float,
        default=DEFAULT_THRESHOLD_END,
        help="Ending threshold.",
    )

    parser.add_argument(
        "--threshold-step",
        type=float,
        default=DEFAULT_THRESHOLD_STEP,
        help="Threshold step size.",
    )

    parser.add_argument(
        "--selection-metric",
        choices=sorted(VALID_METRICS),
        default=DEFAULT_SELECTION_METRIC,
        help=(
            "Metric used to select the best validation threshold."
        ),
    )

    parser.add_argument(
        "--min-recall",
        type=float,
        default=None,
        help=(
            "Optional minimum recall constraint. "
            "Example: --min-recall 0.50"
        ),
    )

    parser.add_argument(
        "--min-precision",
        type=float,
        default=None,
        help=(
            "Optional minimum precision constraint. "
            "Example: --min-precision 0.50"
        ),
    )

    parser.add_argument(
        "--top-n",
        type=int,
        default=10,
        help="Number of best thresholds to display.",
    )

    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help=(
            "Optional CSV output path for threshold results."
        ),
    )

    return parser.parse_args()


# ---------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------

def validate_args(args: argparse.Namespace) -> None:

    if not 0.0 < args.threshold_start < 1.0:
        raise ValueError(
            "--threshold-start must be between 0 and 1."
        )

    if not 0.0 < args.threshold_end <= 1.0:
        raise ValueError(
            "--threshold-end must be between 0 and 1."
        )

    if args.threshold_start >= args.threshold_end:
        raise ValueError(
            "--threshold-start must be smaller than "
            "--threshold-end."
        )

    if args.threshold_step <= 0:
        raise ValueError(
            "--threshold-step must be greater than 0."
        )

    if args.min_recall is not None:
        if not 0.0 <= args.min_recall <= 1.0:
            raise ValueError(
                "--min-recall must be between 0 and 1."
            )

    if args.min_precision is not None:
        if not 0.0 <= args.min_precision <= 1.0:
            raise ValueError(
                "--min-precision must be between 0 and 1."
            )

    if args.top_n <= 0:
        raise ValueError(
            "--top-n must be greater than 0."
        )


# ---------------------------------------------------------------------
# Threshold generation
# ---------------------------------------------------------------------

def generate_thresholds(
    start: float,
    end: float,
    step: float,
) -> np.ndarray:

    thresholds = np.arange(
        start,
        end + step / 2,
        step,
        dtype=np.float64,
    )

    thresholds = np.clip(
        thresholds,
        0.0,
        1.0,
    )

    return np.unique(
        np.round(thresholds, 10)
    )


# ---------------------------------------------------------------------
# Efficient threshold evaluation
# ---------------------------------------------------------------------

def evaluate_thresholds(
    y_true: np.ndarray,
    probabilities: np.ndarray,
    thresholds: np.ndarray,
    min_recall: float | None = None,
    min_precision: float | None = None,
) -> pd.DataFrame:

    rows = []

    total_fraud = int(np.sum(y_true))
    total_legitimate = int(len(y_true) - total_fraud)

    # PR-AUC does not depend on threshold, so calculate once.
    pr_auc = float(
        metrics.average_precision_score(
            y_true,
            probabilities,
        )
    )

    roc_auc = float(
        metrics.roc_auc_score(
            y_true,
            probabilities,
        )
    )

    for threshold in thresholds:

        predictions = (
            probabilities >= threshold
        ).astype(np.uint8)

        tp = int(
            np.sum(
                (y_true == 1)
                & (predictions == 1)
            )
        )

        fp = int(
            np.sum(
                (y_true == 0)
                & (predictions == 1)
            )
        )

        fn = int(
            np.sum(
                (y_true == 1)
                & (predictions == 0)
            )
        )

        tn = int(
            np.sum(
                (y_true == 0)
                & (predictions == 0)
            )
        )

        precision = (
            tp / (tp + fp)
            if tp + fp > 0
            else 0.0
        )

        recall = (
            tp / (tp + fn)
            if tp + fn > 0
            else 0.0
        )

        f1 = (
            2 * precision * recall
            / (precision + recall)
            if precision + recall > 0
            else 0.0
        )

        false_positive_rate = (
            fp / total_legitimate
            if total_legitimate > 0
            else 0.0
        )

        fraud_detection_rate = (
            tp / total_fraud
            if total_fraud > 0
            else 0.0
        )

        predicted_fraud_rate = (
            (tp + fp) / len(y_true)
        )

        rows.append(
            {
                "threshold": float(threshold),
                "precision": precision,
                "recall": recall,
                "f1": f1,
                "pr_auc": pr_auc,
                "roc_auc": roc_auc,
                "false_positives": fp,
                "false_negatives": fn,
                "true_positives": tp,
                "true_negatives": tn,
                "false_positive_rate": false_positive_rate,
                "fraud_detection_rate": fraud_detection_rate,
                "predicted_fraud_rate": predicted_fraud_rate,
            }
        )

    results = pd.DataFrame(rows)

    # Apply optional business constraints.
    if min_recall is not None:
        results = results[
            results["recall"] >= min_recall
        ]

    if min_precision is not None:
        results = results[
            results["precision"] >= min_precision
        ]

    return results.reset_index(drop=True)


# ---------------------------------------------------------------------
# Select threshold
# ---------------------------------------------------------------------

def select_threshold(
    results: pd.DataFrame,
    metric: str,
) -> pd.Series:

    if results.empty:
        raise RuntimeError(
            "No threshold satisfies the requested constraints."
        )

    # If several thresholds have almost identical performance,
    # prefer the higher threshold because it generally produces
    # fewer false positives.
    results = results.copy()

    metric_values = results[metric]

    best_value = metric_values.max()

    candidates = results[
        np.isclose(
            metric_values,
            best_value,
            rtol=1e-6,
            atol=1e-8,
        )
    ]

    best_index = candidates[
        "threshold"
    ].idxmax()

    return results.loc[best_index]


# ---------------------------------------------------------------------
# Display
# ---------------------------------------------------------------------

def print_threshold_table(
    results: pd.DataFrame,
    top_n: int,
    metric: str,
) -> None:

    display_columns = [
        "threshold",
        "precision",
        "recall",
        "f1",
        "false_positives",
        "false_negatives",
        "predicted_fraud_rate",
    ]

    table = (
        results
        .sort_values(
            by=[metric, "threshold"],
            ascending=[False, False],
        )
        .head(top_n)
        [display_columns]
        .copy()
    )

    for column in [
        "threshold",
        "precision",
        "recall",
        "f1",
        "predicted_fraud_rate",
    ]:
        table[column] = table[column].map(
            lambda value: f"{value:.4f}"
        )

    print(table.to_string(index=False))


def print_confusion_matrix(row: pd.Series) -> None:

    print(
        "\nConfusion Matrix"
    )

    print(
        "                 Predicted"
    )

    print(
        "                 Legit   Fraud"
    )

    print(
        f"Actual Legit     "
        f"{int(row['true_negatives']):>7,} "
        f"{int(row['false_positives']):>7,}"
    )

    print(
        f"Actual Fraud     "
        f"{int(row['false_negatives']):>7,} "
        f"{int(row['true_positives']):>7,}"
    )


# ---------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------

def main() -> None:

    args = parse_args()

    validate_args(args)

    print("=" * 75)
    print("Fraud.ai — XGBoost Threshold Optimization")
    print("=" * 75)

    # -------------------------------------------------------------
    # Paths
    # -------------------------------------------------------------

    data_dir = args.data_dir.expanduser().resolve()
    model_path = args.model.expanduser().resolve()

    transaction_path = (
        data_dir / args.transaction_file
    )

    identity_path = (
        data_dir / args.identity_file
    )

    if not data_dir.is_dir():
        raise FileNotFoundError(
            f"Data directory not found:\n{data_dir}"
        )

    if not transaction_path.is_file():
        raise FileNotFoundError(
            f"Transaction file not found:\n"
            f"{transaction_path}"
        )

    if not identity_path.is_file():
        raise FileNotFoundError(
            f"Identity file not found:\n"
            f"{identity_path}"
        )

    if not model_path.is_file():
        raise FileNotFoundError(
            f"Model file not found:\n"
            f"{model_path}"
        )

    print(f"\nData directory: {data_dir}")
    print(f"Model:          {model_path}")

    # -------------------------------------------------------------
    # Load model artifact
    # -------------------------------------------------------------

    print("\nLoading XGBoost artifact...")

    artifact = joblib.load(model_path)

    model = artifact["model"]

    features = artifact["feature_names"]

    categorical = artifact["categorical_features"]

    mappings = artifact["frequency_mappings"]

    removed_features = artifact[
        "removed_high_missing_features"
    ]

    print(
        f"Features:                 {len(features)}"
    )

    print(
        f"Categorical features:     {len(categorical)}"
    )

    print(
        f"Removed high-missing:     "
        f"{len(removed_features)}"
    )

    # -------------------------------------------------------------
    # Load transaction data
    # -------------------------------------------------------------

    print("\nLoading transaction data...")

    transaction = pd.read_csv(
        transaction_path,
        dtype=transaction_dtypes(
            csv_columns(transaction_path)
        ),
    )

    print(
        f"Transaction shape: "
        f"{transaction.shape}"
    )

    # -------------------------------------------------------------
    # Load identity data
    # -------------------------------------------------------------

    print("Loading identity data...")

    identity = reduce_identity_memory(
        pd.read_csv(identity_path),
        pd,
    )

    print(
        f"Identity shape: "
        f"{identity.shape}"
    )

    # -------------------------------------------------------------
    # Merge
    # -------------------------------------------------------------

    print("\nMerging transaction + identity...")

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

    print(
        f"Merged shape: {frame.shape}"
    )

    # -------------------------------------------------------------
    # Feature engineering
    # -------------------------------------------------------------

    print(
        "\nCreating time/amount features..."
    )

    add_time_features(
        frame,
        np,
    )

    # -------------------------------------------------------------
    # Chronological split
    # -------------------------------------------------------------

    print(
        "\nCreating chronological 70/15/15 split..."
    )

    (
        train_index,
        validation_index,
        test_index,
    ) = chronological_indices(
        frame,
        np,
    )

    print(
        f"Train:      {len(train_index):,}"
    )

    print(
        f"Validation: {len(validation_index):,}"
    )

    print(
        f"Test:       {len(test_index):,}"
    )

    # -------------------------------------------------------------
    # Target
    # -------------------------------------------------------------

    y = frame[
        "isFraud"
    ].to_numpy(
        dtype="uint8",
        copy=False,
    )

    y_validation = y[
        validation_index
    ]

    y_test = y[
        test_index
    ]

    # -------------------------------------------------------------
    # Validation preprocessing
    # -------------------------------------------------------------

    print(
        "\nTransforming validation data..."
    )

    X_validation = transform_partition(
        frame,
        validation_index,
        features,
        categorical,
        mappings,
        pd,
    )

    # XGBoost artifact already contains the preprocessing
    # assumptions used by train_ieee.py. Keep numeric values
    # compatible with the trained model.
    X_validation = X_validation.astype(
        "float32"
    )

    # -------------------------------------------------------------
    # Validation prediction
    # -------------------------------------------------------------

    print(
        "\nGenerating validation probabilities..."
    )

    validation_probabilities = (
        model.predict_proba(
            X_validation
        )[:, 1]
    )

    del X_validation
    gc.collect()

    print(
        f"Validation fraud cases: "
        f"{int(y_validation.sum()):,}"
    )

    print(
        f"Validation legitimate cases: "
        f"{int((y_validation == 0).sum()):,}"
    )

    # -------------------------------------------------------------
    # Threshold evaluation
    # -------------------------------------------------------------

    thresholds = generate_thresholds(
        args.threshold_start,
        args.threshold_end,
        args.threshold_step,
    )

    print(
        "\n" + "=" * 75
    )

    print(
        "THRESHOLD SEARCH — VALIDATION ONLY"
    )

    print(
        "=" * 75
    )

    print(
        f"Range: {args.threshold_start:.4f} "
        f"→ {args.threshold_end:.4f}"
    )

    print(
        f"Step:  {args.threshold_step:.4f}"
    )

    print(
        f"Selection metric: "
        f"{args.selection_metric}"
    )

    if args.min_recall is not None:
        print(
            f"Minimum recall: "
            f"{args.min_recall:.4f}"
        )

    if args.min_precision is not None:
        print(
            f"Minimum precision: "
            f"{args.min_precision:.4f}"
        )

    validation_results = evaluate_thresholds(
        y_validation,
        validation_probabilities,
        thresholds,
        min_recall=args.min_recall,
        min_precision=args.min_precision,
    )

    print(
        f"\nThresholds evaluated: "
        f"{len(validation_results)}"
    )

    print(
        f"\nTop {args.top_n} thresholds:"
    )

    print_threshold_table(
        validation_results,
        args.top_n,
        args.selection_metric,
    )

    # -------------------------------------------------------------
    # Best threshold
    # -------------------------------------------------------------

    best = select_threshold(
        validation_results,
        args.selection_metric,
    )

    selected_threshold = float(
        best["threshold"]
    )

    print(
        "\n" + "=" * 75
    )

    print(
        "SELECTED THRESHOLD"
    )

    print(
        "=" * 75
    )

    print(
        f"Threshold:          "
        f"{selected_threshold:.6f}"
    )

    print(
        f"Precision:          "
        f"{best['precision']:.4f}"
    )

    print(
        f"Recall:             "
        f"{best['recall']:.4f}"
    )

    print(
        f"F1:                 "
        f"{best['f1']:.4f}"
    )

    print(
        f"PR-AUC:             "
        f"{best['pr_auc']:.4f}"
    )

    print(
        f"ROC-AUC:            "
        f"{best['roc_auc']:.4f}"
    )

    print(
        f"False positives:    "
        f"{int(best['false_positives']):,}"
    )

    print(
        f"False negatives:    "
        f"{int(best['false_negatives']):,}"
    )

    print_confusion_matrix(best)

    # -------------------------------------------------------------
    # Optional CSV output
    # -------------------------------------------------------------

    if args.output is not None:

        output_path = (
            args.output
            .expanduser()
            .resolve()
        )

        output_path.parent.mkdir(
            parents=True,
            exist_ok=True,
        )

        validation_results.to_csv(
            output_path,
            index=False,
        )

        print(
            f"\nThreshold results saved to:"
            f"\n{output_path}"
        )

    # -------------------------------------------------------------
    # Final TEST evaluation
    #
    # IMPORTANT:
    # The threshold was selected using validation.
    # The test set is evaluated only after the threshold
    # is frozen.
    # -------------------------------------------------------------

    print(
        "\n" + "=" * 75
    )

    print(
        "FINAL TEST EVALUATION"
    )

    print(
        "=" * 75
    )

    print(
        "Transforming untouched test data..."
    )

    X_test = transform_partition(
        frame,
        test_index,
        features,
        categorical,
        mappings,
        pd,
    )

    X_test = X_test.astype(
        "float32"
    )

    print(
        "Generating test probabilities..."
    )

    test_probabilities = (
        model.predict_proba(
            X_test
        )[:, 1]
    )

    del X_test
    del frame

    gc.collect()

    test_results = evaluate_thresholds(
        y_test,
        test_probabilities,
        np.array(
            [selected_threshold],
            dtype=np.float64,
        ),
    )

    test_row = test_results.iloc[0]

    print(
        f"\nFrozen validation threshold: "
        f"{selected_threshold:.6f}"
    )

    print(
        f"Test ROC-AUC:        "
        f"{test_row['roc_auc']:.5f}"
    )

    print(
        f"Test PR-AUC:         "
        f"{test_row['pr_auc']:.5f}"
    )

    print(
        f"Test Precision:      "
        f"{test_row['precision']:.5f}"
    )

    print(
        f"Test Recall:         "
        f"{test_row['recall']:.5f}"
    )

    print(
        f"Test F1:             "
        f"{test_row['f1']:.5f}"
    )

    print(
        f"Test False Positives:"
        f" {int(test_row['false_positives']):,}"
    )

    print(
        f"Test False Negatives:"
        f" {int(test_row['false_negatives']):,}"
    )

    print_confusion_matrix(
        test_row
    )

    print(
        "\n" + "=" * 75
    )

    print(
        "DONE"
    )

    print(
        "=" * 75
    )

    print(
        "\nThe threshold was selected from VALIDATION "
        "and then evaluated once on the untouched TEST set."
    )


if __name__ == "__main__":
    main()