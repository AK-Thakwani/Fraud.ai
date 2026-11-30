"""Fraud.ai — IEEE-CIS error-overlap analysis.

Purpose
-------
Measure whether Isolation Forest and MiniLM recover fraud transactions that
the strong XGBoost baseline misses.

The analysis is intentionally evaluation-only:
- uses the existing trained artifacts;
- reconstructs the same chronological 70/15/15 split;
- selects no new thresholds from the test set;
- uses thresholds stored in the artifacts (or explicitly supplied);
- reports overlap/recovery on validation and untouched test;
- saves JSON + joblib results.

Expected artifact schemas:
XGBoost:
  model, feature_names, categorical_features, frequency_mappings, threshold

Isolation Forest:
  model, feature_names, categorical_features, frequency_mappings,
  training_medians, threshold

MiniLM:
  classifier, threshold, text_features, embedding, cache
"""

from __future__ import annotations

import argparse
import gc
import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd


SEED = 42
MISSING_TOKEN = "__IEEE_MISSING__"


def banner(title: str) -> None:
    print("\n" + "=" * 78)
    print(title)
    print("=" * 78)


def load_artifact(path: Path, name: str) -> dict[str, Any]:
    if not path.is_file():
        raise FileNotFoundError(f"{name} artifact does not exist:\n{path}")
    print(f"Loading {name}: {path}")
    artifact = joblib.load(path)
    if not isinstance(artifact, dict):
        raise TypeError(f"{name} artifact must be a dictionary.")
    print(f"{name} keys: {list(artifact.keys())}")
    return artifact


def require_keys(artifact: dict[str, Any], required: set[str], name: str) -> None:
    missing = required - set(artifact)
    if missing:
        raise KeyError(
            f"{name} artifact is missing required keys: "
            + ", ".join(sorted(missing))
        )


def csv_columns(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8") as handle:
        return handle.readline().rstrip("\r\n").split(",")


TRANSACTION_CATEGORICAL = {
    "ProductCD",
    "card4",
    "card6",
    "P_emaildomain",
    "R_emaildomain",
    *(f"M{i}" for i in range(1, 10)),
}


def transaction_dtypes(columns: list[str]) -> dict[str, str]:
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
            dtypes[column] = "float32"
    return dtypes


def reduce_identity_memory(frame: pd.DataFrame) -> pd.DataFrame:
    for column in frame.columns:
        if column == "TransactionID":
            frame[column] = frame[column].astype("uint32", copy=False)
        elif pd.api.types.is_numeric_dtype(frame[column]):
            frame[column] = pd.to_numeric(frame[column], downcast="float")
        else:
            frame[column] = frame[column].astype("category")
    return frame


def add_time_features(frame: pd.DataFrame) -> None:
    seconds = frame["TransactionDT"].astype("int64", copy=False)
    frame["Transaction_hour"] = ((seconds // 3600) % 24).astype("int8")
    frame["Transaction_day"] = (seconds // 86400).astype("int16")
    frame["Transaction_week"] = (seconds // 604800).astype("int16")
    frame["TransactionAmt_log1p"] = np.log1p(
        frame["TransactionAmt"].clip(lower=0)
    ).astype("float32")


def chronological_split(frame: pd.DataFrame) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    order = np.argsort(
        frame["TransactionDT"].to_numpy(),
        kind="stable",
    )
    total = len(order)
    train_end = int(total * 0.70)
    validation_end = int(total * 0.85)
    return (
        order[:train_end],
        order[train_end:validation_end],
        order[validation_end:],
    )


def transform_using_artifact(
    frame: pd.DataFrame,
    indices: np.ndarray,
    artifact: dict[str, Any],
) -> pd.DataFrame:
    feature_names = list(artifact["feature_names"])
    categorical_features = set(artifact.get("categorical_features", []))
    mappings = artifact.get("frequency_mappings", {})

    subset = frame.iloc[indices]
    output: dict[str, pd.Series] = {}

    for column in feature_names:
        if column not in subset.columns:
            raise KeyError(
                f"Required feature '{column}' is missing from dataset."
            )

        values = subset[column]

        if column in categorical_features:
            keys = values.astype("string").fillna(MISSING_TOKEN)
            mapping = mappings.get(column, {})
            if not isinstance(mapping, dict):
                raise TypeError(
                    f"Frequency mapping for '{column}' must be a dictionary."
                )
            output[column] = (
                keys.map(mapping)
                .fillna(0.0)
                .astype("float32")
            )
        else:
            output[column] = pd.to_numeric(
                values,
                errors="coerce",
            ).astype("float32")

    return pd.DataFrame(output, index=subset.index)


def prepare_isolation_input(
    X: pd.DataFrame,
    artifact: dict[str, Any],
) -> pd.DataFrame:
    medians = pd.Series(
        artifact["training_medians"],
        dtype="float32",
    ).reindex(X.columns)

    if medians.isna().all():
        raise ValueError(
            "Isolation Forest training medians do not overlap "
            "with the model feature columns."
        )

    result = X.fillna(medians)
    remaining = result.isna().any()

    if remaining.any():
        bad = list(result.columns[remaining])
        raise ValueError(
            "Isolation Forest input still contains NaN after training-median "
            "imputation. Missing medians for: " + ", ".join(bad[:20])
        )

    return result.astype("float32")


def load_minilm_embeddings(
    artifact: dict[str, Any],
    split: str,
) -> np.ndarray:
    cache = artifact.get("cache", {})
    if split not in cache:
        raise KeyError(
            f"MiniLM artifact cache does not contain split '{split}'."
        )

    path = Path(cache[split])
    if not path.is_file():
        raise FileNotFoundError(
            f"MiniLM {split} embedding cache does not exist:\n{path}"
        )

    embeddings = np.load(path, mmap_mode="r")

    if embeddings.ndim != 2:
        raise ValueError(
            f"MiniLM embeddings must be 2-D; got {embeddings.shape}."
        )

    embedding_config = artifact.get("embedding", {})
    expected_dimension = int(
        artifact.get(
            "embedding_dimension",
            embedding_config.get("dimension", embeddings.shape[1]),
        )
    )

    if embeddings.shape[1] != expected_dimension:
        raise ValueError(
            f"MiniLM dimension mismatch: expected {expected_dimension}, "
            f"got {embeddings.shape[1]}."
        )

    return embeddings


def xgb_scores(
    artifact: dict[str, Any],
    X: pd.DataFrame,
) -> np.ndarray:
    return np.asarray(
        artifact["model"].predict_proba(X)[:, 1],
        dtype=np.float64,
    )


def isolation_scores(
    artifact: dict[str, Any],
    X: pd.DataFrame,
) -> np.ndarray:
    # sklearn IsolationForest decision_function:
    # larger = more normal. Negate so larger = more anomalous.
    return np.asarray(
        -artifact["model"].decision_function(X),
        dtype=np.float64,
    )


def minilm_scores(
    artifact: dict[str, Any],
    embeddings: np.ndarray,
) -> np.ndarray:
    classifier = artifact["classifier"]

    if hasattr(classifier, "predict_proba"):
        return np.asarray(
            classifier.predict_proba(embeddings)[:, 1],
            dtype=np.float64,
        )

    if hasattr(classifier, "decision_function"):
        raw = np.asarray(
            classifier.decision_function(embeddings),
            dtype=np.float64,
        )
        return 1.0 / (
            1.0 + np.exp(-np.clip(raw, -50.0, 50.0))
        )

    raise TypeError(
        "MiniLM classifier has neither predict_proba nor decision_function."
    )


def binary_predictions(
    scores: np.ndarray,
    threshold: float,
) -> np.ndarray:
    return np.asarray(scores >= threshold, dtype=bool)


def safe_rate(numerator: int, denominator: int) -> float:
    return float(numerator / denominator) if denominator else 0.0


def overlap_metrics(
    y: np.ndarray,
    xgb_pred: np.ndarray,
    if_pred: np.ndarray,
    minilm_pred: np.ndarray,
) -> dict[str, Any]:
    fraud = y.astype(bool)
    xgb_fn = fraud & ~xgb_pred
    if_catches_xgb_misses = xgb_fn & if_pred
    minilm_catches_xgb_misses = xgb_fn & minilm_pred
    either_catches_xgb_misses = xgb_fn & (if_pred | minilm_pred)
    both_catch_xgb_misses = xgb_fn & if_pred & minilm_pred
    all_three_miss = fraud & ~xgb_pred & ~if_pred & ~minilm_pred

    # Model-level false negatives/positives.
    xgb_tp = fraud & xgb_pred
    if_tp = fraud & if_pred
    minilm_tp = fraud & minilm_pred

    # Pairwise overlap among all positive fraud predictions.
    xgb_if_both = fraud & xgb_pred & if_pred
    xgb_minilm_both = fraud & xgb_pred & minilm_pred
    if_minilm_both = fraud & if_pred & minilm_pred

    total_fraud = int(fraud.sum())
    xgb_fn_count = int(xgb_fn.sum())

    return {
        "total_fraud": total_fraud,
        "xgb_true_positives": int(xgb_tp.sum()),
        "xgb_false_negatives": xgb_fn_count,
        "isolation_forest_true_positives": int(if_tp.sum()),
        "minilm_true_positives": int(minilm_tp.sum()),
        "xgb_misses_caught_by_isolation_forest": int(
            if_catches_xgb_misses.sum()
        ),
        "xgb_misses_caught_by_minilm": int(
            minilm_catches_xgb_misses.sum()
        ),
        "xgb_misses_caught_by_either": int(
            either_catches_xgb_misses.sum()
        ),
        "xgb_misses_caught_by_both": int(
            both_catch_xgb_misses.sum()
        ),
        "fraud_missed_by_all_three": int(all_three_miss.sum()),
        "isolation_forest_recovery_rate_of_xgb_misses": safe_rate(
            int(if_catches_xgb_misses.sum()),
            xgb_fn_count,
        ),
        "minilm_recovery_rate_of_xgb_misses": safe_rate(
            int(minilm_catches_xgb_misses.sum()),
            xgb_fn_count,
        ),
        "either_model_recovery_rate_of_xgb_misses": safe_rate(
            int(either_catches_xgb_misses.sum()),
            xgb_fn_count,
        ),
        "both_model_recovery_rate_of_xgb_misses": safe_rate(
            int(both_catch_xgb_misses.sum()),
            xgb_fn_count,
        ),
        "all_three_miss_rate_among_fraud": safe_rate(
            int(all_three_miss.sum()),
            total_fraud,
        ),
        "fraud_xgb_if_prediction_overlap": int(xgb_if_both.sum()),
        "fraud_xgb_minilm_prediction_overlap": int(xgb_minilm_both.sum()),
        "fraud_if_minilm_prediction_overlap": int(if_minilm_both.sum()),
    }


def model_report(
    y: np.ndarray,
    scores: np.ndarray,
    threshold: float,
) -> dict[str, Any]:
    from sklearn import metrics

    pred = scores >= threshold
    matrix = metrics.confusion_matrix(y, pred, labels=[0, 1])

    return {
        "threshold": float(threshold),
        "roc_auc": float(metrics.roc_auc_score(y, scores)),
        "pr_auc": float(metrics.average_precision_score(y, scores)),
        "precision": float(
            metrics.precision_score(y, pred, zero_division=0)
        ),
        "recall": float(
            metrics.recall_score(y, pred, zero_division=0)
        ),
        "f1": float(
            metrics.f1_score(y, pred, zero_division=0)
        ),
        "false_positives": int(matrix[0, 1]),
        "false_negatives": int(matrix[1, 0]),
        "true_positives": int(matrix[1, 1]),
        "true_negatives": int(matrix[0, 0]),
        "confusion_matrix": matrix.astype(int).tolist(),
    }


def print_model_report(
    name: str,
    report: dict[str, Any],
) -> None:
    print(
        f"{name:<18} "
        f"ROC-AUC={report['roc_auc']:.5f}  "
        f"PR-AUC={report['pr_auc']:.5f}  "
        f"Precision={report['precision']:.5f}  "
        f"Recall={report['recall']:.5f}  "
        f"F1={report['f1']:.5f}"
    )
    print(
        f"  threshold={report['threshold']:.6f}  "
        f"FP={report['false_positives']}  "
        f"FN={report['false_negatives']}"
    )


def print_overlap(
    name: str,
    result: dict[str, Any],
) -> None:
    print(f"\n{name}")
    print("-" * 70)
    print(f"Total fraud:                         {result['total_fraud']:,}")
    print(f"XGBoost true positives:              {result['xgb_true_positives']:,}")
    print(f"XGBoost false negatives:             {result['xgb_false_negatives']:,}")
    print(
        "IF catches XGBoost misses:           "
        f"{result['xgb_misses_caught_by_isolation_forest']:,} "
        f"({result['isolation_forest_recovery_rate_of_xgb_misses']:.2%})"
    )
    print(
        "MiniLM catches XGBoost misses:       "
        f"{result['xgb_misses_caught_by_minilm']:,} "
        f"({result['minilm_recovery_rate_of_xgb_misses']:.2%})"
    )
    print(
        "Either IF or MiniLM catches misses:  "
        f"{result['xgb_misses_caught_by_either']:,} "
        f"({result['either_model_recovery_rate_of_xgb_misses']:.2%})"
    )
    print(
        "Both IF and MiniLM catch misses:     "
        f"{result['xgb_misses_caught_by_both']:,} "
        f"({result['both_model_recovery_rate_of_xgb_misses']:.2%})"
    )
    print(
        "All three miss fraud:                "
        f"{result['fraud_missed_by_all_three']:,} "
        f"({result['all_three_miss_rate_among_fraud']:.2%})"
    )


def evaluate_partition(
    name: str,
    y: np.ndarray,
    xgb_scores_arr: np.ndarray,
    if_scores_arr: np.ndarray,
    minilm_scores_arr: np.ndarray,
    xgb_threshold: float,
    if_threshold: float,
    minilm_threshold: float,
) -> dict[str, Any]:
    xgb_pred = binary_predictions(xgb_scores_arr, xgb_threshold)
    if_pred = binary_predictions(if_scores_arr, if_threshold)
    minilm_pred = binary_predictions(minilm_scores_arr, minilm_threshold)

    result = {
        "models": {
            "XGBoost": model_report(
                y, xgb_scores_arr, xgb_threshold
            ),
            "IsolationForest": model_report(
                y, if_scores_arr, if_threshold
            ),
            "MiniLM": model_report(
                y, minilm_scores_arr, minilm_threshold
            ),
        },
        "error_overlap": overlap_metrics(
            y,
            xgb_pred,
            if_pred,
            minilm_pred,
        ),
    }

    banner(f"{name.upper()} ERROR-OVERLAP ANALYSIS")
    for model_name, report in result["models"].items():
        print_model_report(model_name, report)

    print_overlap(
        "Fraud recovery relative to XGBoost",
        result["error_overlap"],
    )

    return result


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Measure whether Isolation Forest and MiniLM recover "
            "fraud transactions missed by XGBoost."
        )
    )
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--xgb-model", type=Path, required=True)
    parser.add_argument("--if-model", type=Path, required=True)
    parser.add_argument("--encoder-model", type=Path, required=True)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("models/ieee_error_overlap_results.joblib"),
    )
    parser.add_argument(
        "--json-output",
        type=Path,
        default=Path("models/ieee_error_overlap_results.json"),
    )
    parser.add_argument(
        "--xgb-threshold",
        type=float,
        default=None,
        help="Optional override. Default: threshold stored in XGBoost artifact.",
    )
    parser.add_argument(
        "--if-threshold",
        type=float,
        default=None,
        help="Optional override. Default: threshold stored in Isolation Forest artifact.",
    )
    parser.add_argument(
        "--minilm-threshold",
        type=float,
        default=None,
        help="Optional override. Default: threshold stored in MiniLM artifact.",
    )
    args = parser.parse_args()

    banner("Fraud.ai — IEEE-CIS ERROR-OVERLAP ANALYSIS")

    print(f"Dataset:\n{args.data_dir}")
    print("\nModels:")
    print(f"XGBoost: {args.xgb_model}")
    print(f"Isolation Forest: {args.if_model}")
    print(f"MiniLM: {args.encoder_model}")

    banner("LOADING MODEL ARTIFACTS")

    xgb_artifact = load_artifact(args.xgb_model, "XGBoost")
    if_artifact = load_artifact(args.if_model, "Isolation Forest")
    minilm_artifact = load_artifact(args.encoder_model, "MiniLM")

    require_keys(
        xgb_artifact,
        {"model", "feature_names", "threshold"},
        "XGBoost",
    )
    require_keys(
        if_artifact,
        {"model", "feature_names", "training_medians", "threshold"},
        "Isolation Forest",
    )
    require_keys(
        minilm_artifact,
        {"classifier", "threshold", "cache", "embedding"},
        "MiniLM",
    )

    xgb_threshold = (
        float(args.xgb_threshold)
        if args.xgb_threshold is not None
        else float(xgb_artifact["threshold"])
    )
    if_threshold = (
        float(args.if_threshold)
        if args.if_threshold is not None
        else float(if_artifact["threshold"])
    )
    minilm_threshold = (
        float(args.minilm_threshold)
        if args.minilm_threshold is not None
        else float(minilm_artifact["threshold"])
    )

    print("\nFrozen thresholds:")
    print(f"  XGBoost:           {xgb_threshold:.6f}")
    print(f"  Isolation Forest:  {if_threshold:.6f}")
    print(f"  MiniLM:            {minilm_threshold:.6f}")

    banner("LOADING IEEE-CIS DATASET")

    transaction_path = args.data_dir / "train_transaction.csv"
    identity_path = args.data_dir / "train_identity.csv"

    if not transaction_path.is_file():
        raise FileNotFoundError(transaction_path)
    if not identity_path.is_file():
        raise FileNotFoundError(identity_path)

    transaction = pd.read_csv(
        transaction_path,
        dtype=transaction_dtypes(csv_columns(transaction_path)),
    )
    identity = reduce_identity_memory(
        pd.read_csv(identity_path),
    )

    print(f"Transaction shape: {transaction.shape}")
    print(f"Identity shape:    {identity.shape}")

    frame = transaction.merge(
        identity,
        on="TransactionID",
        how="left",
        sort=False,
    )
    del transaction, identity
    gc.collect()

    print(f"Merged shape:      {frame.shape}")

    banner("FEATURE ENGINEERING")

    add_time_features(frame)

    train_idx, validation_idx, test_idx = chronological_split(frame)

    y = frame["isFraud"].to_numpy(
        dtype=np.uint8,
        copy=False,
    )

    print(f"Train:      {len(train_idx):,}")
    print(f"Validation: {len(validation_idx):,}")
    print(f"Test:       {len(test_idx):,}")

    for split_name, idx in (
        ("Train", train_idx),
        ("Validation", validation_idx),
        ("Test", test_idx),
    ):
        positives = int(y[idx].sum())
        print(
            f"{split_name} fraud: {positives:,} "
            f"({positives / len(idx):.3%})"
        )

    results: dict[str, Any] = {
        "artifact_type": "ieee_cis_error_overlap_v1",
        "seed": SEED,
        "split": {
            "method": "chronological_by_TransactionDT",
            "train": 0.70,
            "validation": 0.15,
            "test": 0.15,
        },
        "thresholds": {
            "XGBoost": xgb_threshold,
            "IsolationForest": if_threshold,
            "MiniLM": minilm_threshold,
        },
    }

    # ------------------------------------------------------------------
    # VALIDATION
    # ------------------------------------------------------------------
    banner("VALIDATION")

    X_validation_xgb = transform_using_artifact(
        frame,
        validation_idx,
        xgb_artifact,
    )
    X_validation_if = transform_using_artifact(
        frame,
        validation_idx,
        if_artifact,
    )
    X_validation_if = prepare_isolation_input(
        X_validation_if,
        if_artifact,
    )

    print("Generating XGBoost validation scores...")
    xgb_validation = xgb_scores(
        xgb_artifact,
        X_validation_xgb,
    )

    print("Generating Isolation Forest validation scores...")
    if_validation = isolation_scores(
        if_artifact,
        X_validation_if,
    )

    del X_validation_xgb, X_validation_if
    gc.collect()

    print("Opening MiniLM validation embeddings...")
    validation_embeddings = load_minilm_embeddings(
        minilm_artifact,
        "validation",
    )

    if len(validation_embeddings) != len(validation_idx):
        raise ValueError(
            "MiniLM validation embedding count does not match "
            f"validation rows: {len(validation_embeddings)} vs "
            f"{len(validation_idx)}"
        )

    print("Generating MiniLM validation scores...")
    minilm_validation = minilm_scores(
        minilm_artifact,
        validation_embeddings,
    )

    validation_result = evaluate_partition(
        "VALIDATION",
        y[validation_idx],
        xgb_validation,
        if_validation,
        minilm_validation,
        xgb_threshold,
        if_threshold,
        minilm_threshold,
    )

    results["validation"] = validation_result

    del validation_embeddings
    del xgb_validation, if_validation, minilm_validation
    gc.collect()

    # ------------------------------------------------------------------
    # UNTOUCHED TEST
    # ------------------------------------------------------------------
    banner("FINAL UNTOUCHED TEST")

    print(
        "Test thresholds are NOT optimized here. "
        "Only frozen artifact thresholds are used."
    )

    X_test_xgb = transform_using_artifact(
        frame,
        test_idx,
        xgb_artifact,
    )
    X_test_if = transform_using_artifact(
        frame,
        test_idx,
        if_artifact,
    )
    X_test_if = prepare_isolation_input(
        X_test_if,
        if_artifact,
    )

    print("Generating XGBoost test scores...")
    xgb_test = xgb_scores(
        xgb_artifact,
        X_test_xgb,
    )

    print("Generating Isolation Forest test scores...")
    if_test = isolation_scores(
        if_artifact,
        X_test_if,
    )

    del X_test_xgb, X_test_if
    gc.collect()

    print("Opening MiniLM test embeddings...")
    test_embeddings = load_minilm_embeddings(
        minilm_artifact,
        "test",
    )

    if len(test_embeddings) != len(test_idx):
        raise ValueError(
            "MiniLM test embedding count does not match "
            f"test rows: {len(test_embeddings)} vs {len(test_idx)}"
        )

    print("Generating MiniLM test scores...")
    minilm_test = minilm_scores(
        minilm_artifact,
        test_embeddings,
    )

    test_result = evaluate_partition(
        "FINAL UNTOUCHED TEST",
        y[test_idx],
        xgb_test,
        if_test,
        minilm_test,
        xgb_threshold,
        if_threshold,
        minilm_threshold,
    )

    results["test"] = test_result

    # ------------------------------------------------------------------
    # Main research conclusion
    # ------------------------------------------------------------------
    banner("RESEARCH SUMMARY")

    validation_overlap = results["validation"]["error_overlap"]
    test_overlap = results["test"]["error_overlap"]

    print("XGBoost false-negative recovery")
    print("-" * 70)

    for split_name, overlap in (
        ("Validation", validation_overlap),
        ("Test", test_overlap),
    ):
        print(f"\n{split_name}:")
        print(
            f"  IF recovery:      "
            f"{overlap['isolation_forest_recovery_rate_of_xgb_misses']:.2%}"
        )
        print(
            f"  MiniLM recovery:  "
            f"{overlap['minilm_recovery_rate_of_xgb_misses']:.2%}"
        )
        print(
            f"  Either recovery:  "
            f"{overlap['either_model_recovery_rate_of_xgb_misses']:.2%}"
        )
        print(
            f"  Both recovery:    "
            f"{overlap['both_model_recovery_rate_of_xgb_misses']:.2%}"
        )
        print(
            f"  All-three miss:   "
            f"{overlap['all_three_miss_rate_among_fraud']:.2%}"
        )

    test_either = test_overlap[
        "either_model_recovery_rate_of_xgb_misses"
    ]

    if test_either >= 0.10:
        conclusion = (
            "Meaningful complementary recovery detected: "
            "IF/MiniLM recover at least 10% of XGBoost's test false negatives."
        )
    elif test_either > 0.0:
        conclusion = (
            "Some complementary recovery exists, but it is below 10% "
            "of XGBoost's test false negatives."
        )
    else:
        conclusion = (
            "No complementary recovery was detected under the frozen "
            "thresholds."
        )

    print(f"\nConclusion: {conclusion}")

    results["research_conclusion"] = conclusion

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.json_output.parent.mkdir(parents=True, exist_ok=True)

    joblib.dump(results, args.output, compress=3)

    with args.json_output.open(
        "w",
        encoding="utf-8",
    ) as handle:
        json.dump(
            results,
            handle,
            indent=2,
        )

    banner("COMPLETE")
    print(f"Saved joblib result:\n{args.output}")
    print(f"Saved JSON result:\n{args.json_output}")
    print("\nImportant:")
    print("  ✓ Same chronological 70/15/15 split")
    print("  ✓ Existing model artifacts only")
    print("  ✓ Thresholds frozen from artifacts")
    print("  ✓ No test threshold optimization")
    print("  ✓ Measures XGBoost false-negative recovery")
    print("  ✓ Measures IF/MiniLM complementary overlap")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())