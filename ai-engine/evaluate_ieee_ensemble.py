from __future__ import annotations

import argparse
import gc
from pathlib import Path

import joblib
import numpy as np
from sklearn import metrics

from train_ieee import (
    require_packages,
    csv_columns,
    transaction_dtypes,
    reduce_identity_memory,
    add_time_features,
    chronological_indices,
    fit_preprocessor,
    transform_partition,
)


SEED = 42


def normalize_scores(scores):
    """Min-max normalize anomaly scores to 0..1."""
    minimum = np.min(scores)
    maximum = np.max(scores)

    if maximum - minimum < 1e-12:
        return np.zeros_like(scores, dtype=np.float32)

    return (
        (scores - minimum) / (maximum - minimum)
    ).astype(np.float32)


def calculate_metrics(y_true, scores, threshold, metrics):
    predictions = (scores >= threshold).astype(np.uint8)

    cm = metrics.confusion_matrix(
        y_true,
        predictions,
        labels=[0, 1],
    )

    return {
        "threshold": float(threshold),
        "roc_auc": float(
            metrics.roc_auc_score(y_true, scores)
        ),
        "pr_auc": float(
            metrics.average_precision_score(y_true, scores)
        ),
        "precision": float(
            metrics.precision_score(
                y_true,
                predictions,
                zero_division=0,
            )
        ),
        "recall": float(
            metrics.recall_score(
                y_true,
                predictions,
                zero_division=0,
            )
        ),
        "f1": float(
            metrics.f1_score(
                y_true,
                predictions,
                zero_division=0,
            )
        ),
        "confusion_matrix": cm.tolist(),
        "false_positives": int(cm[0, 1]),
        "false_negatives": int(cm[1, 0]),
    }


def find_best_threshold(y_true, scores, metrics):
    precision, recall, thresholds = (
        metrics.precision_recall_curve(
            y_true,
            scores,
        )
    )

    if len(thresholds) == 0:
        return 0.5

    f1 = (
        2 * precision[:-1] * recall[:-1]
        / (
            precision[:-1]
            + recall[:-1]
            + 1e-12
        )
    )

    index = int(np.argmax(f1))

    return float(thresholds[index])


def print_result(name, result):
    print(
        f"{name:<22}"
        f"ROC-AUC={result['roc_auc']:.5f}  "
        f"PR-AUC={result['pr_auc']:.5f}  "
        f"Precision={result['precision']:.5f}  "
        f"Recall={result['recall']:.5f}  "
        f"F1={result['f1']:.5f}"
    )


def main():

    parser = argparse.ArgumentParser(
        description="Fraud.ai XGBoost + Isolation Forest ensemble evaluation"
    )

    parser.add_argument(
        "--data-dir",
        type=Path,
        required=True,
    )

    parser.add_argument(
        "--xgb-model",
        type=Path,
        required=True,
    )

    parser.add_argument(
        "--if-model",
        type=Path,
        required=True,
    )

    parser.add_argument(
        "--output",
        type=Path,
        default=Path("models/ieee_ensemble_config.joblib"),
    )

    args = parser.parse_args()

    pd, np, xgb, metrics, joblib = require_packages()

    print("=" * 75)
    print("Fraud.ai — XGBoost + Isolation Forest Ensemble")
    print("=" * 75)

    print(f"\nDataset:")
    print(f"  {args.data_dir}")

    print("\nXGBoost model:")
    print(f"  {args.xgb_model}")

    print("\nIsolation Forest model:")
    print(f"  {args.if_model}")

    # ---------------------------------------------------------
    # LOAD MODELS
    # ---------------------------------------------------------

    print("\nLoading XGBoost artifact...")
    xgb_artifact = joblib.load(args.xgb_model)

    print("Loading Isolation Forest artifact...")
    if_artifact = joblib.load(args.if_model)

    xgb_model = xgb_artifact["model"]
    isolation_model = if_artifact["model"]

    print("Models loaded successfully.")

    # ---------------------------------------------------------
    # LOAD DATA
    # ---------------------------------------------------------

    transaction_path = (
        args.data_dir / "train_transaction.csv"
    )

    identity_path = (
        args.data_dir / "train_identity.csv"
    )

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

    print("\nLoading identity data...")

    identity = reduce_identity_memory(
        pd.read_csv(identity_path),
        pd,
    )

    print(
        f"Identity shape: "
        f"{identity.shape}"
    )

    # ---------------------------------------------------------
    # MERGE
    # ---------------------------------------------------------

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
        f"Merged shape: "
        f"{frame.shape}"
    )

    # ---------------------------------------------------------
    # FEATURE ENGINEERING
    # ---------------------------------------------------------

    print("\nCreating time/amount features...")

    add_time_features(frame, np)

    # ---------------------------------------------------------
    # SPLIT
    # ---------------------------------------------------------

    print(
        "\nCreating chronological "
        "70/15/15 split..."
    )

    train_index, validation_index, test_index = (
        chronological_indices(
            frame,
            np,
        )
    )

    y = frame["isFraud"].to_numpy(
        dtype="uint8",
        copy=False,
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

    # ---------------------------------------------------------
    # PREPROCESSING
    # ---------------------------------------------------------

    print(
        "\nFitting preprocessing using "
        "training data only..."
    )

    features, categorical, mappings, removed = (
        fit_preprocessor(
            frame,
            train_index,
            pd,
        )
    )

    print(
        f"Features: {len(features)}"
    )

    print(
        f"Categorical: {len(categorical)}"
    )

    # ---------------------------------------------------------
    # VALIDATION
    # ---------------------------------------------------------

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

    y_validation = y[validation_index]

    # XGBoost
    print(
        "\nGenerating XGBoost "
        "validation probabilities..."
    )

    xgb_validation = (
        xgb_model.predict_proba(
            X_validation
        )[:, 1]
    )

    # Isolation Forest
    print(
        "Generating Isolation Forest "
        "validation scores..."
    )

    train_medians = X_validation.median()

    X_validation_if = (
        X_validation
        .fillna(train_medians)
        .astype("float32")
    )

    if_validation_raw = (
        -isolation_model.decision_function(
            X_validation_if
        )
    )

    # Normalize IF
    if_validation = normalize_scores(
        if_validation_raw
    )

    # ---------------------------------------------------------
    # XGBOOST BASELINE
    # ---------------------------------------------------------

    print("\n" + "=" * 75)
    print("VALIDATION BASELINE")
    print("=" * 75)

    xgb_threshold = find_best_threshold(
        y_validation,
        xgb_validation,
        metrics,
    )

    xgb_result = calculate_metrics(
        y_validation,
        xgb_validation,
        xgb_threshold,
        metrics,
    )

    print_result(
        "XGBoost",
        xgb_result,
    )

    print(
        f"XGBoost threshold: "
        f"{xgb_threshold:.6f}"
    )

    # ---------------------------------------------------------
    # ENSEMBLE WEIGHT SEARCH
    # ---------------------------------------------------------

    print("\n" + "=" * 75)
    print("ENSEMBLE WEIGHT SEARCH")
    print("=" * 75)

    results = []

    weights = np.arange(
        0.0,
        1.01,
        0.05,
    )

    for xgb_weight in weights:

        if_weight = 1.0 - xgb_weight

        ensemble_validation = (
            xgb_weight * xgb_validation
            + if_weight * if_validation
        )

        threshold = find_best_threshold(
            y_validation,
            ensemble_validation,
            metrics,
        )

        result = calculate_metrics(
            y_validation,
            ensemble_validation,
            threshold,
            metrics,
        )

        result["xgb_weight"] = float(
            xgb_weight
        )

        result["if_weight"] = float(
            if_weight
        )

        results.append(result)

        print(
            f"\nXGBoost={xgb_weight:.0%} | "
            f"Isolation Forest={if_weight:.0%}"
        )

        print(
            f"  threshold={threshold:.6f}"
        )

        print(
            f"  PR-AUC={result['pr_auc']:.5f}"
        )

        print(
            f"  ROC-AUC={result['roc_auc']:.5f}"
        )

        print(
            f"  Precision={result['precision']:.5f}"
        )

        print(
            f"  Recall={result['recall']:.5f}"
        )

        print(
            f"  F1={result['f1']:.5f}"
        )

    # ---------------------------------------------------------
    # SELECT BEST VALIDATION MODEL
    # ---------------------------------------------------------

    best = max(
        results,
        key=lambda item: item["f1"],
    )

    print("\n" + "=" * 75)
    print("BEST ENSEMBLE FROM VALIDATION")
    print("=" * 75)

    print(
        f"XGBoost weight:       "
        f"{best['xgb_weight']:.0%}"
    )

    print(
        f"Isolation Forest:     "
        f"{best['if_weight']:.0%}"
    )

    print(
        f"Validation threshold: "
        f"{best['threshold']:.6f}"
    )

    print(
        f"Validation PR-AUC:    "
        f"{best['pr_auc']:.5f}"
    )

    print(
        f"Validation F1:        "
        f"{best['f1']:.5f}"
    )

    # ---------------------------------------------------------
    # FREE VALIDATION
    # ---------------------------------------------------------

    del X_validation
    del X_validation_if
    del xgb_validation
    del if_validation
    del if_validation_raw

    gc.collect()

    # ---------------------------------------------------------
    # TEST
    # ---------------------------------------------------------

    print("\n" + "=" * 75)
    print("FINAL UNTOUCHED TEST")
    print("=" * 75)

    print(
        "\nTransforming test data..."
    )

    X_test = transform_partition(
        frame,
        test_index,
        features,
        categorical,
        mappings,
        pd,
    )

    y_test = y[test_index]

    print(
        "Generating XGBoost "
        "test probabilities..."
    )

    xgb_test = (
        xgb_model.predict_proba(
            X_test
        )[:, 1]
    )

    print(
        "Generating Isolation Forest "
        "test scores..."
    )

    X_test_if = (
        X_test
        .fillna(train_medians)
        .astype("float32")
    )

    if_test_raw = (
        -isolation_model.decision_function(
            X_test_if
        )
    )

    if_test = normalize_scores(
        if_test_raw
    )

    # IMPORTANT:
    # Use the validation-selected weights.
    # Do NOT optimize them using test data.

    ensemble_test = (
        best["xgb_weight"] * xgb_test
        + best["if_weight"] * if_test
    )

    test_result_xgb = calculate_metrics(
        y_test,
        xgb_test,
        xgb_threshold,
        metrics,
    )

    test_result_ensemble = calculate_metrics(
        y_test,
        ensemble_test,
        best["threshold"],
        metrics,
    )

    print("\nXGBoost baseline:")

    print_result(
        "XGBoost",
        test_result_xgb,
    )

    print(
        f"Threshold: "
        f"{xgb_threshold:.6f}"
    )

    print("\nEnsemble:")

    print_result(
        "XGB + IF",
        test_result_ensemble,
    )

    print(
        f"Threshold: "
        f"{best['threshold']:.6f}"
    )

    # ---------------------------------------------------------
    # COMPARISON
    # ---------------------------------------------------------

    print("\n" + "=" * 75)
    print("FINAL MODEL COMPARISON")
    print("=" * 75)

    print(
        f"\n{'Metric':<20}"
        f"{'XGBoost':>15}"
        f"{'Ensemble':>15}"
    )

    print("-" * 50)

    for metric_name in [
        "roc_auc",
        "pr_auc",
        "precision",
        "recall",
        "f1",
    ]:

        print(
            f"{metric_name:<20}"
            f"{test_result_xgb[metric_name]:>15.5f}"
            f"{test_result_ensemble[metric_name]:>15.5f}"
        )

    print(
        f"{'False Positives':<20}"
        f"{test_result_xgb['false_positives']:>15}"
        f"{test_result_ensemble['false_positives']:>15}"
    )

    print(
        f"{'False Negatives':<20}"
        f"{test_result_xgb['false_negatives']:>15}"
        f"{test_result_ensemble['false_negatives']:>15}"
    )

    # ---------------------------------------------------------
    # DECISION
    # ---------------------------------------------------------

    print("\n" + "=" * 75)
    print("DECISION")
    print("=" * 75)

    if (
        test_result_ensemble["pr_auc"]
        > test_result_xgb["pr_auc"]
    ):

        print(
            "\nEnsemble has higher PR-AUC "
            "on the untouched test set."
        )

    elif (
        test_result_ensemble["pr_auc"]
        < test_result_xgb["pr_auc"]
    ):

        print(
            "\nXGBoost has higher PR-AUC "
            "on the untouched test set."
        )

    else:

        print(
            "\nBoth models have equal PR-AUC."
        )

    # ---------------------------------------------------------
    # SAVE CONFIG
    # ---------------------------------------------------------

    args.output.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    ensemble_config = {
        "artifact_type":
            "ieee_cis_xgboost_isolation_ensemble_v1",

        "xgb_weight":
            best["xgb_weight"],

        "isolation_forest_weight":
            best["if_weight"],

        "threshold":
            best["threshold"],

        "xgb_threshold":
            xgb_threshold,

        "validation_metrics":
            best,

        "test_xgboost_metrics":
            test_result_xgb,

        "test_ensemble_metrics":
            test_result_ensemble,

        "models": {
            "xgboost": str(
                args.xgb_model
            ),
            "isolation_forest": str(
                args.if_model
            ),
        },

        "split": {
            "method":
                "chronological_by_TransactionDT",
            "train": 0.70,
            "validation": 0.15,
            "test": 0.15,
            "seed": SEED,
        },
    }

    joblib.dump(
        ensemble_config,
        args.output,
        compress=3,
    )

    print(
        f"\nSaved ensemble configuration:"
    )

    print(
        args.output
    )

    print("\nEvaluation complete.")


if __name__ == "__main__":
    main()