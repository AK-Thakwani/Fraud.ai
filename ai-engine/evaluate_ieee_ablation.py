"""
Fraud.ai — IEEE-CIS Ablation Study

Evaluates:
    1. XGBoost
    2. Isolation Forest
    3. MiniLM Encoder
    4. XGBoost + Isolation Forest
    5. XGBoost + MiniLM
    6. Isolation Forest + MiniLM
    7. XGBoost + Isolation Forest + MiniLM

Methodology:
- Same chronological 70/15/15 split as the IEEE-CIS training pipeline.
- XGBoost / Isolation Forest preprocessing comes from their artifacts.
- MiniLM embeddings are loaded from the encoder artifact cache.
- Thresholds are selected on VALIDATION only.
- Ensemble weights are selected on VALIDATION only.
- TEST is evaluated only after all model-selection decisions are frozen.
- The test set is NOT used to choose the final model.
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
from sklearn import metrics

from train_ieee import (
    csv_columns,
    transaction_dtypes,
    reduce_identity_memory,
    add_time_features,
    chronological_indices,
)

SEED = 42


# ---------------------------------------------------------------------
# Printing / validation helpers
# ---------------------------------------------------------------------

def banner(text: str) -> None:
    print()
    print("=" * 78)
    print(text)
    print("=" * 78)


def validate_scores(name: str, scores: np.ndarray, expected_rows: int) -> np.ndarray:
    scores = np.asarray(scores, dtype=np.float64)

    if scores.ndim != 1:
        raise ValueError(
            f"{name} scores must be 1-dimensional. Got {scores.shape}"
        )

    if len(scores) != expected_rows:
        raise ValueError(
            f"{name} score count mismatch. "
            f"Expected {expected_rows}, got {len(scores)}."
        )

    if not np.all(np.isfinite(scores)):
        raise ValueError(
            f"{name} scores contain NaN or infinite values."
        )

    return scores


def print_metric_row(name: str, report: dict[str, Any]) -> None:
    print(
        f"{name:<32}"
        f"ROC-AUC={report['roc_auc']:.5f}  "
        f"PR-AUC={report['pr_auc']:.5f}  "
        f"Precision={report['precision']:.5f}  "
        f"Recall={report['recall']:.5f}  "
        f"F1={report['f1']:.5f}"
    )


# ---------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------

def make_report(
    y_true: np.ndarray,
    scores: np.ndarray,
    threshold: float,
) -> dict[str, Any]:

    y_true = np.asarray(y_true, dtype=np.uint8)
    scores = np.asarray(scores, dtype=np.float64)

    if len(y_true) != len(scores):
        raise ValueError(
            f"y_true / scores length mismatch: "
            f"{len(y_true)} vs {len(scores)}"
        )

    predicted = (scores >= float(threshold)).astype(np.uint8)

    matrix = metrics.confusion_matrix(
        y_true,
        predicted,
        labels=[0, 1],
    )

    return {
        "threshold": float(threshold),
        "roc_auc": float(metrics.roc_auc_score(y_true, scores)),
        "pr_auc": float(metrics.average_precision_score(y_true, scores)),
        "precision": float(
            metrics.precision_score(
                y_true,
                predicted,
                zero_division=0,
            )
        ),
        "recall": float(
            metrics.recall_score(
                y_true,
                predicted,
                zero_division=0,
            )
        ),
        "f1": float(
            metrics.f1_score(
                y_true,
                predicted,
                zero_division=0,
            )
        ),
        "false_positives": int(matrix[0, 1]),
        "false_negatives": int(matrix[1, 0]),
        "true_negatives": int(matrix[0, 0]),
        "true_positives": int(matrix[1, 1]),
        "confusion_matrix": matrix.astype(int).tolist(),
        "predicted_fraud": int(predicted.sum()),
    }


def select_f1_threshold(
    y_true: np.ndarray,
    scores: np.ndarray,
) -> float:

    precision, recall, thresholds = metrics.precision_recall_curve(
        y_true,
        scores,
    )

    if len(thresholds) == 0:
        return 0.5

    numerator = 2.0 * precision[:-1] * recall[:-1]
    denominator = precision[:-1] + recall[:-1] + 1e-12
    f1 = numerator / denominator

    if not np.any(np.isfinite(f1)):
        return 0.5

    index = int(np.nanargmax(f1))
    return float(thresholds[index])


def evaluate_score(
    name: str,
    scores: np.ndarray,
    y_true: np.ndarray,
) -> dict[str, Any]:

    threshold = select_f1_threshold(
        y_true,
        scores,
    )

    report = make_report(
        y_true,
        scores,
        threshold,
    )

    report["name"] = name
    return report


# ---------------------------------------------------------------------
# Score normalization
#
# XGBoost and MiniLM produce probability-like scores, while Isolation
# Forest produces anomaly scores. For an ensemble, all three are put
# onto a common [0, 1] scale.
#
# IMPORTANT:
# The min/max values are learned ONLY from validation data and reused
# unchanged on the test data.
# ---------------------------------------------------------------------

def fit_minmax(values: np.ndarray) -> tuple[float, float]:
    values = np.asarray(values, dtype=np.float64)

    if len(values) == 0:
        raise ValueError("Cannot normalize an empty score array.")

    minimum = float(np.min(values))
    maximum = float(np.max(values))

    if not np.isfinite(minimum) or not np.isfinite(maximum):
        raise ValueError("Score normalizer received non-finite values.")

    if maximum <= minimum:
        maximum = minimum + 1.0

    return minimum, maximum


def apply_minmax(
    values: np.ndarray,
    minimum: float,
    maximum: float,
) -> np.ndarray:

    values = np.asarray(values, dtype=np.float64)

    if maximum <= minimum:
        raise ValueError(
            f"Invalid min/max: {minimum}, {maximum}"
        )

    result = (values - minimum) / (maximum - minimum)

    return np.clip(result, 0.0, 1.0)


# ---------------------------------------------------------------------
# Artifact loading
# ---------------------------------------------------------------------

def load_artifact(path: Path, name: str) -> dict[str, Any]:

    if not path.is_file():
        raise FileNotFoundError(
            f"{name} artifact does not exist:\n{path}"
        )

    print(f"Loading {name}: {path}")

    artifact = joblib.load(path)

    if not isinstance(artifact, dict):
        raise TypeError(
            f"{name} artifact must be a dictionary."
        )

    print(
        f"{name} artifact loaded. "
        f"Keys: {list(artifact.keys())}"
    )

    return artifact


def require_keys(
    artifact: dict[str, Any],
    required: set[str],
    artifact_name: str,
) -> None:

    missing = required - set(artifact.keys())

    if missing:
        raise KeyError(
            f"{artifact_name} artifact is missing required keys: "
            + ", ".join(sorted(missing))
        )


# ---------------------------------------------------------------------
# XGBoost / Isolation Forest preprocessing
# ---------------------------------------------------------------------

def transform_using_artifact(
    frame: pd.DataFrame,
    indices: np.ndarray,
    artifact: dict[str, Any],
) -> pd.DataFrame:

    if "feature_names" not in artifact:
        raise KeyError(
            "Model artifact does not contain 'feature_names'."
        )

    feature_names = list(artifact["feature_names"])

    categorical_features = set(
        artifact.get("categorical_features", [])
    )

    mappings = artifact.get(
        "frequency_mappings",
        {},
    )

    subset = frame.iloc[indices]

    output: dict[str, pd.Series] = {}

    for column in feature_names:

        if column not in subset.columns:
            raise KeyError(
                f"Required feature '{column}' "
                f"is missing from dataset."
            )

        values = subset[column]

        if column in categorical_features:

            keys = (
                values
                .astype("string")
                .fillna("__IEEE_MISSING__")
            )

            mapping = mappings.get(column, {})

            if not isinstance(mapping, dict):
                raise TypeError(
                    f"Frequency mapping for '{column}' "
                    f"must be a dictionary."
                )

            output[column] = (
                keys
                .map(mapping)
                .fillna(0.0)
                .astype("float32")
            )

        else:

            output[column] = (
                pd.to_numeric(
                    values,
                    errors="coerce",
                )
                .astype("float32")
            )

    return pd.DataFrame(
        output,
        index=subset.index,
    )


def prepare_isolation_forest_input(
    X: pd.DataFrame,
    artifact: dict[str, Any],
) -> pd.DataFrame:

    if "training_medians" not in artifact:
        raise KeyError(
            "Isolation Forest artifact does not contain "
            "'training_medians'."
        )

    medians = pd.Series(
        artifact["training_medians"],
        dtype="float32",
    )

    medians = medians.reindex(X.columns)

    if medians.isna().all():
        raise ValueError(
            "Isolation Forest training medians do not overlap "
            "with the model feature columns."
        )

    X = X.fillna(medians)

    # Any remaining NaN means the artifact does not provide a usable
    # training median for that feature.
    remaining_nan = X.isna().any()

    if remaining_nan.any():
        bad_columns = list(
            X.columns[remaining_nan]
        )

        raise ValueError(
            "Isolation Forest input still contains NaN after "
            "training-median imputation. Missing medians for: "
            + ", ".join(bad_columns[:20])
        )

    return X.astype("float32")


# ---------------------------------------------------------------------
# MiniLM artifact / cache
# ---------------------------------------------------------------------

def get_minilm_classifier(
    artifact: dict[str, Any],
) -> Any:

    if "classifier" not in artifact:
        raise KeyError(
            "MiniLM artifact does not contain 'classifier'."
        )

    return artifact["classifier"]


def get_minilm_embeddings(
    artifact: dict[str, Any],
    split: str,
) -> np.ndarray:

    cache = artifact.get("cache", {})

    if not isinstance(cache, dict):
        raise TypeError(
            "MiniLM artifact 'cache' must be a dictionary."
        )

    if split not in cache:
        raise KeyError(
            f"MiniLM artifact cache does not contain "
            f"split '{split}'."
        )

    path = Path(cache[split])

    if not path.is_file():
        raise FileNotFoundError(
            f"MiniLM embedding cache does not exist:\n{path}"
        )

    print(
        f"Opening MiniLM {split} embeddings:\n"
        f"  {path}"
    )

    embeddings = np.load(
        path,
        mmap_mode="r",
    )

    if embeddings.ndim != 2:
        raise ValueError(
            f"MiniLM {split} embeddings must be 2-dimensional. "
            f"Got {embeddings.shape}"
        )

    embedding_config = artifact.get(
        "embedding",
        {},
    )

    expected_dimension = int(
        artifact.get(
            "embedding_dimension",
            embedding_config.get(
                "dimension",
                embeddings.shape[1],
            ),
        )
    )

    if embeddings.shape[1] != expected_dimension:
        raise ValueError(
            "MiniLM embedding dimension mismatch. "
            f"Expected {expected_dimension}, "
            f"got {embeddings.shape[1]}."
        )

    return embeddings


def minilm_probabilities(
    classifier: Any,
    embeddings: np.ndarray,
) -> np.ndarray:

    if hasattr(classifier, "predict_proba"):

        probabilities = (
            classifier
            .predict_proba(embeddings)[:, 1]
        )

        return np.asarray(
            probabilities,
            dtype=np.float64,
        )

    if hasattr(classifier, "decision_function"):

        raw = np.asarray(
            classifier.decision_function(embeddings),
            dtype=np.float64,
        )

        probabilities = 1.0 / (
            1.0
            + np.exp(
                -np.clip(
                    raw,
                    -50.0,
                    50.0,
                )
            )
        )

        return probabilities

    raise TypeError(
        "MiniLM classifier has neither "
        "predict_proba nor decision_function."
    )


# ---------------------------------------------------------------------
# Model score generation
# ---------------------------------------------------------------------

def xgb_scores(
    artifact: dict[str, Any],
    X: pd.DataFrame,
) -> np.ndarray:

    if "model" not in artifact:
        raise KeyError(
            "XGBoost artifact does not contain 'model'."
        )

    model = artifact["model"]

    return np.asarray(
        model.predict_proba(X)[:, 1],
        dtype=np.float64,
    )


def isolation_scores(
    artifact: dict[str, Any],
    X: pd.DataFrame,
) -> np.ndarray:

    if "model" not in artifact:
        raise KeyError(
            "Isolation Forest artifact does not contain 'model'."
        )

    model = artifact["model"]

    # sklearn IsolationForest:
    # larger decision_function = more normal.
    # Negating it makes larger values = more anomalous/fraud-like.
    return np.asarray(
        -model.decision_function(X),
        dtype=np.float64,
    )


# ---------------------------------------------------------------------
# Ensemble
# ---------------------------------------------------------------------

def weighted_score(
    scores: dict[str, np.ndarray],
    weights: dict[str, float],
) -> np.ndarray:

    active = []

    for name, weight in weights.items():
        weight = float(weight)

        if weight < -1e-12:
            raise ValueError(
                f"Negative ensemble weight for {name}: {weight}"
            )

        if name in scores and weight > 0:
            active.append(
                (name, weight)
            )

    if not active:
        raise ValueError(
            "Ensemble must contain at least one positive weight."
        )

    first_name = active[0][0]

    result = np.zeros(
        len(scores[first_name]),
        dtype=np.float64,
    )

    total = 0.0

    for name, weight in active:

        if len(scores[name]) != len(result):
            raise ValueError(
                "Ensemble score arrays have different lengths."
            )

        result += weight * scores[name]
        total += weight

    return result / total


# ---------------------------------------------------------------------
# Ensemble search
# ---------------------------------------------------------------------

def better_validation_candidate(
    candidate: dict[str, Any],
    current: dict[str, Any] | None,
) -> bool:

    if current is None:
        return True

    # Primary selection criterion: PR-AUC.
    # Secondary criterion: F1.
    if candidate["pr_auc"] > current["pr_auc"] + 1e-12:
        return True

    if (
        abs(candidate["pr_auc"] - current["pr_auc"])
        <= 1e-12
        and candidate["f1"] > current["f1"] + 1e-12
    ):
        return True

    return False


def search_two_model_ensemble(
    name_a: str,
    name_b: str,
    scores: dict[str, np.ndarray],
    y: np.ndarray,
    step: float,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:

    rows: list[dict[str, Any]] = []
    best: dict[str, Any] | None = None

    weights = np.arange(
        0.0,
        1.0 + step / 2.0,
        step,
    )

    for weight_a in weights:

        weight_b = 1.0 - float(weight_a)

        combined = weighted_score(
            scores,
            {
                name_a: float(weight_a),
                name_b: float(weight_b),
            },
        )

        threshold = select_f1_threshold(
            y,
            combined,
        )

        report = make_report(
            y,
            combined,
            threshold,
        )

        row = {
            "model_a": name_a,
            "model_b": name_b,
            "weight_a": float(weight_a),
            "weight_b": float(weight_b),
            **report,
        }

        rows.append(row)

        if better_validation_candidate(
            row,
            best,
        ):
            best = row

    assert best is not None

    return best, rows


def search_three_model_ensemble(
    scores: dict[str, np.ndarray],
    y: np.ndarray,
    step: float,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:

    rows: list[dict[str, Any]] = []
    best: dict[str, Any] | None = None

    values = np.arange(
        0.0,
        1.0 + step / 2.0,
        step,
    )

    for xgb_weight in values:

        for if_weight in values:

            minilm_weight = (
                1.0
                - float(xgb_weight)
                - float(if_weight)
            )

            if minilm_weight < -1e-9:
                continue

            minilm_weight = max(
                0.0,
                minilm_weight,
            )

            combined = weighted_score(
                scores,
                {
                    "XGBoost": float(xgb_weight),
                    "IsolationForest": float(if_weight),
                    "MiniLM": float(minilm_weight),
                },
            )

            threshold = select_f1_threshold(
                y,
                combined,
            )

            report = make_report(
                y,
                combined,
                threshold,
            )

            row = {
                "xgb_weight": float(xgb_weight),
                "if_weight": float(if_weight),
                "minilm_weight": float(minilm_weight),
                **report,
            }

            rows.append(row)

            if better_validation_candidate(
                row,
                best,
            ):
                best = row

    assert best is not None

    return best, rows


# ---------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------

def main() -> int:

    parser = argparse.ArgumentParser(
        description=(
            "Fraud.ai IEEE-CIS ablation study for "
            "XGBoost, Isolation Forest and MiniLM."
        )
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
        "--encoder-model",
        type=Path,
        required=True,
    )

    parser.add_argument(
        "--output",
        type=Path,
        default=Path(
            "models/ieee_ablation_results.joblib"
        ),
    )

    parser.add_argument(
        "--weight-step",
        type=float,
        default=0.05,
        help="Ensemble weight grid step. Default: 0.05",
    )

    args = parser.parse_args()

    if not (0 < args.weight_step <= 1):
        raise ValueError(
            "--weight-step must be > 0 and <= 1."
        )

    banner(
        "Fraud.ai — IEEE-CIS ABLATION STUDY"
    )

    print(
        f"\nDataset:\n{args.data_dir}"
    )

    print(
        "\nModels:"
        f"\nXGBoost: {args.xgb_model}"
        f"\nIsolation Forest: {args.if_model}"
        f"\nMiniLM: {args.encoder_model}"
    )

    # -----------------------------------------------------------------
    # Load artifacts
    # -----------------------------------------------------------------

    banner("LOADING MODEL ARTIFACTS")

    xgb_artifact = load_artifact(
        args.xgb_model,
        "XGBoost",
    )

    if_artifact = load_artifact(
        args.if_model,
        "Isolation Forest",
    )

    encoder_artifact = load_artifact(
        args.encoder_model,
        "MiniLM",
    )

    require_keys(
        xgb_artifact,
        {"model", "feature_names"},
        "XGBoost",
    )

    require_keys(
        if_artifact,
        {"model", "feature_names", "training_medians"},
        "Isolation Forest",
    )

    require_keys(
        encoder_artifact,
        {
            "classifier",
            "threshold",
            "text_features",
            "embedding",
            "cache",
        },
        "MiniLM",
    )

    print("\nMiniLM artifact configuration:")

    print(
        f"  encoder_name: "
        f"{encoder_artifact.get('encoder_name')}"
    )

    print(
        f"  embedding_dimension: "
        f"{encoder_artifact.get('embedding_dimension', encoder_artifact.get('embedding', {}).get('dimension'))}"
    )

    print(
        f"  encoder_frozen: "
        f"{encoder_artifact.get('encoder_frozen')}"
    )

    print(
        f"  text_features: "
        f"{encoder_artifact.get('text_features')}"
    )

    print(
        f"  normalization: "
        f"{encoder_artifact.get('embedding', {}).get('normalize_embeddings')}"
    )

    # -----------------------------------------------------------------
    # Load dataset
    # -----------------------------------------------------------------

    banner("LOADING IEEE-CIS DATASET")

    transaction_path = (
        args.data_dir / "train_transaction.csv"
    )

    identity_path = (
        args.data_dir / "train_identity.csv"
    )

    if not transaction_path.is_file():
        raise FileNotFoundError(
            f"Missing:\n{transaction_path}"
        )

    if not identity_path.is_file():
        raise FileNotFoundError(
            f"Missing:\n{identity_path}"
        )

    print("Loading transaction data...")

    transaction = pd.read_csv(
        transaction_path,
        dtype=transaction_dtypes(
            csv_columns(transaction_path)
        ),
    )

    print(
        f"Transaction shape: {transaction.shape}"
    )

    print("Loading identity data...")

    identity = reduce_identity_memory(
        pd.read_csv(identity_path),
        pd,
    )

    print(
        f"Identity shape: {identity.shape}"
    )

    print(
        "\nMerging transaction + identity..."
    )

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

    # -----------------------------------------------------------------
    # Feature engineering
    # -----------------------------------------------------------------

    banner("FEATURE ENGINEERING")

    add_time_features(
        frame,
        np,
    )

    # -----------------------------------------------------------------
    # Chronological split
    # -----------------------------------------------------------------

    print(
        "\nCreating chronological 70/15/15 split..."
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

    print(
        f"\nTrain fraud:      "
        f"{int(y[train_index].sum()):,}"
    )

    print(
        f"Validation fraud: "
        f"{int(y[validation_index].sum()):,}"
    )

    print(
        f"Test fraud:       "
        f"{int(y[test_index].sum()):,}"
    )

    y_validation = y[validation_index]
    y_test = y[test_index]

    # -----------------------------------------------------------------
    # VALIDATION
    # -----------------------------------------------------------------

    banner("VALIDATION — MODEL SCORES")

    # XGBoost
    print(
        "Transforming validation data for XGBoost..."
    )

    X_validation_xgb = transform_using_artifact(
        frame,
        validation_index,
        xgb_artifact,
    )

    print(
        "Generating XGBoost validation probabilities..."
    )

    xgb_validation = validate_scores(
        "XGBoost validation",
        xgb_scores(
            xgb_artifact,
            X_validation_xgb,
        ),
        len(validation_index),
    )

    del X_validation_xgb
    gc.collect()

    # Isolation Forest
    print(
        "\nTransforming validation data for Isolation Forest..."
    )

    X_validation_if = transform_using_artifact(
        frame,
        validation_index,
        if_artifact,
    )

    X_validation_if = prepare_isolation_forest_input(
        X_validation_if,
        if_artifact,
    )

    print(
        "Generating Isolation Forest validation scores..."
    )

    if_validation = validate_scores(
        "Isolation Forest validation",
        isolation_scores(
            if_artifact,
            X_validation_if,
        ),
        len(validation_index),
    )

    del X_validation_if
    gc.collect()

    # MiniLM
    print(
        "\nOpening MiniLM validation embeddings..."
    )

    validation_embeddings = get_minilm_embeddings(
        encoder_artifact,
        "validation",
    )

    if len(validation_embeddings) != len(validation_index):
        raise ValueError(
            "MiniLM validation cache row count does not match "
            "validation split.\n"
            f"Cache: {len(validation_embeddings)}\n"
            f"Split: {len(validation_index)}"
        )

    minilm_classifier = get_minilm_classifier(
        encoder_artifact
    )

    print(
        "Generating MiniLM validation probabilities..."
    )

    minilm_validation = validate_scores(
        "MiniLM validation",
        minilm_probabilities(
            minilm_classifier,
            validation_embeddings,
        ),
        len(validation_index),
    )

    validation_scores = {
        "XGBoost": xgb_validation,
        "IsolationForest": if_validation,
        "MiniLM": minilm_validation,
    }

    # -----------------------------------------------------------------
    # Individual validation results
    # -----------------------------------------------------------------

    banner("INDIVIDUAL MODEL VALIDATION")

    validation_reports: dict[str, dict[str, Any]] = {}

    for name, score in validation_scores.items():

        report = evaluate_score(
            name,
            score,
            y_validation,
        )

        validation_reports[name] = report

        print_metric_row(
            name,
            report,
        )

        print(
            f"  threshold={report['threshold']:.6f}"
        )

        print(
            f"  FP={report['false_positives']}, "
            f"FN={report['false_negatives']}"
        )

    # -----------------------------------------------------------------
    # Validation score normalization
    # -----------------------------------------------------------------

    banner("VALIDATION SCORE NORMALIZATION")

    normalizers: dict[str, tuple[float, float]] = {}

    normalized_validation: dict[str, np.ndarray] = {}

    for name, score in validation_scores.items():

        minimum, maximum = fit_minmax(score)

        normalizers[name] = (
            minimum,
            maximum,
        )

        normalized_validation[name] = apply_minmax(
            score,
            minimum,
            maximum,
        )

        print(
            f"{name:<18}"
            f"min={minimum:.8f} "
            f"max={maximum:.8f}"
        )

    # -----------------------------------------------------------------
    # Pairwise ablation
    # -----------------------------------------------------------------

    banner("PAIRWISE ENSEMBLE ABLATION")

    pair_results: dict[str, dict[str, Any]] = {}
    pair_search_rows: list[dict[str, Any]] = []

    pairs = [
        ("XGBoost", "IsolationForest"),
        ("XGBoost", "MiniLM"),
        ("IsolationForest", "MiniLM"),
    ]

    for name_a, name_b in pairs:

        pair_name = f"{name_a}+{name_b}"

        print(
            f"\nSearching: {pair_name}"
        )

        best, rows = search_two_model_ensemble(
            name_a,
            name_b,
            normalized_validation,
            y_validation,
            args.weight_step,
        )

        pair_results[pair_name] = best
        pair_search_rows.extend(rows)

        print(
            f"BEST {pair_name}:"
        )

        print(
            f"  {name_a} weight: "
            f"{best['weight_a']:.2%}"
        )

        print(
            f"  {name_b} weight: "
            f"{best['weight_b']:.2%}"
        )

        print(
            f"  threshold: {best['threshold']:.6f}"
        )

        print(
            f"  PR-AUC: {best['pr_auc']:.5f}"
        )

        print(
            f"  ROC-AUC: {best['roc_auc']:.5f}"
        )

        print(
            f"  F1: {best['f1']:.5f}"
        )

    # -----------------------------------------------------------------
    # Three-model ablation
    # -----------------------------------------------------------------

    banner("THREE-MODEL ENSEMBLE ABLATION")

    best_three, three_search_rows = (
        search_three_model_ensemble(
            normalized_validation,
            y_validation,
            args.weight_step,
        )
    )

    print(
        "\nBEST THREE-MODEL ENSEMBLE:"
    )

    print(
        f"  XGBoost: "
        f"{best_three['xgb_weight']:.2%}"
    )

    print(
        f"  Isolation Forest: "
        f"{best_three['if_weight']:.2%}"
    )

    print(
        f"  MiniLM: "
        f"{best_three['minilm_weight']:.2%}"
    )

    print(
        f"  threshold: "
        f"{best_three['threshold']:.6f}"
    )

    print(
        f"  PR-AUC: "
        f"{best_three['pr_auc']:.5f}"
    )

    print(
        f"  ROC-AUC: "
        f"{best_three['roc_auc']:.5f}"
    )

    print(
        f"  Precision: "
        f"{best_three['precision']:.5f}"
    )

    print(
        f"  Recall: "
        f"{best_three['recall']:.5f}"
    )

    print(
        f"  F1: "
        f"{best_three['f1']:.5f}"
    )

    # -----------------------------------------------------------------
    # Validation summary
    # -----------------------------------------------------------------

    banner("VALIDATION ABLATION SUMMARY")

    summary_rows: list[dict[str, Any]] = []

    for name, report in validation_reports.items():

        summary_rows.append(
            {
                "model": name,
                "validation_roc_auc": report["roc_auc"],
                "validation_pr_auc": report["pr_auc"],
                "validation_precision": report["precision"],
                "validation_recall": report["recall"],
                "validation_f1": report["f1"],
                "threshold": report["threshold"],
            }
        )

    for name, report in pair_results.items():

        summary_rows.append(
            {
                "model": name,
                "validation_roc_auc": report["roc_auc"],
                "validation_pr_auc": report["pr_auc"],
                "validation_precision": report["precision"],
                "validation_recall": report["recall"],
                "validation_f1": report["f1"],
                "threshold": report["threshold"],
            }
        )

    summary_rows.append(
        {
            "model": "XGBoost+IsolationForest+MiniLM",
            "validation_roc_auc": best_three["roc_auc"],
            "validation_pr_auc": best_three["pr_auc"],
            "validation_precision": best_three["precision"],
            "validation_recall": best_three["recall"],
            "validation_f1": best_three["f1"],
            "threshold": best_three["threshold"],
        }
    )

    summary = pd.DataFrame(summary_rows)

    print(
        summary.to_string(
            index=False,
            float_format=lambda x: f"{x:.5f}",
        )
    )

    # -----------------------------------------------------------------
    # Freeze validation decisions before touching TEST
    # -----------------------------------------------------------------

    frozen_validation_decisions = {
        "individual_thresholds": {
            name: float(report["threshold"])
            for name, report in validation_reports.items()
        },
        "pairwise": {
            name: {
                "model_a": best["model_a"],
                "model_b": best["model_b"],
                "weight_a": float(best["weight_a"]),
                "weight_b": float(best["weight_b"]),
                "threshold": float(best["threshold"]),
            }
            for name, best in pair_results.items()
        },
        "three_model": {
            "xgb_weight": float(best_three["xgb_weight"]),
            "if_weight": float(best_three["if_weight"]),
            "minilm_weight": float(best_three["minilm_weight"]),
            "threshold": float(best_three["threshold"]),
        },
        "score_normalization": {
            name: {
                "min": float(minimum),
                "max": float(maximum),
            }
            for name, (minimum, maximum)
            in normalizers.items()
        },
    }

    print(
        "\nValidation decisions are now frozen."
    )

    # Free validation arrays.
    del validation_embeddings
    del minilm_validation
    del xgb_validation
    del if_validation
    del normalized_validation
    del validation_scores

    gc.collect()

    # -----------------------------------------------------------------
    # TEST
    # -----------------------------------------------------------------

    banner("FINAL UNTOUCHED TEST")

    print(
        "TEST is now evaluated using only decisions "
        "frozen from VALIDATION."
    )

    # XGBoost test
    print(
        "\nTransforming test data for XGBoost..."
    )

    X_test_xgb = transform_using_artifact(
        frame,
        test_index,
        xgb_artifact,
    )

    print(
        "Generating XGBoost test scores..."
    )

    xgb_test = validate_scores(
        "XGBoost test",
        xgb_scores(
            xgb_artifact,
            X_test_xgb,
        ),
        len(test_index),
    )

    del X_test_xgb
    gc.collect()

    # Isolation Forest test
    print(
        "\nTransforming test data for Isolation Forest..."
    )

    X_test_if = transform_using_artifact(
        frame,
        test_index,
        if_artifact,
    )

    X_test_if = prepare_isolation_forest_input(
        X_test_if,
        if_artifact,
    )

    print(
        "Generating Isolation Forest test scores..."
    )

    if_test = validate_scores(
        "Isolation Forest test",
        isolation_scores(
            if_artifact,
            X_test_if,
        ),
        len(test_index),
    )

    del X_test_if
    gc.collect()

    # MiniLM test
    print(
        "\nOpening MiniLM test embeddings..."
    )

    test_embeddings = get_minilm_embeddings(
        encoder_artifact,
        "test",
    )

    if len(test_embeddings) != len(test_index):
        raise ValueError(
            "MiniLM test cache row count does not match "
            "test split.\n"
            f"Cache: {len(test_embeddings)}\n"
            f"Split: {len(test_index)}"
        )

    print(
        "Generating MiniLM test probabilities..."
    )

    minilm_test = validate_scores(
        "MiniLM test",
        minilm_probabilities(
            minilm_classifier,
            test_embeddings,
        ),
        len(test_index),
    )

    # -----------------------------------------------------------------
    # Normalize TEST using frozen VALIDATION normalizers
    # -----------------------------------------------------------------

    test_scores = {
        "XGBoost": xgb_test,
        "IsolationForest": if_test,
        "MiniLM": minilm_test,
    }

    normalized_test: dict[str, np.ndarray] = {}

    for name, score in test_scores.items():

        minimum, maximum = normalizers[name]

        normalized_test[name] = apply_minmax(
            score,
            minimum,
            maximum,
        )

    # -----------------------------------------------------------------
    # Individual test results
    # -----------------------------------------------------------------

    test_reports: dict[str, dict[str, Any]] = {}

    print(
        "\nIndividual model test results:"
    )

    for name, validation_report in validation_reports.items():

        report = make_report(
            y_test,
            test_scores[name],
            validation_report["threshold"],
        )

        test_reports[name] = report

        print_metric_row(
            name,
            report,
        )

        print(
            f"  threshold={report['threshold']:.6f}"
        )

        print(
            f"  FP={report['false_positives']}, "
            f"FN={report['false_negatives']}"
        )

    # -----------------------------------------------------------------
    # Pairwise test
    # -----------------------------------------------------------------

    pair_test_reports: dict[str, dict[str, Any]] = {}

    for pair_name, best in pair_results.items():

        name_a = best["model_a"]
        name_b = best["model_b"]

        combined = weighted_score(
            normalized_test,
            {
                name_a: best["weight_a"],
                name_b: best["weight_b"],
            },
        )

        report = make_report(
            y_test,
            combined,
            best["threshold"],
        )

        pair_test_reports[pair_name] = report

        print()
        print_metric_row(
            pair_name,
            report,
        )

    # -----------------------------------------------------------------
    # Three-model test
    # -----------------------------------------------------------------

    three_test_score = weighted_score(
        normalized_test,
        {
            "XGBoost": best_three["xgb_weight"],
            "IsolationForest": best_three["if_weight"],
            "MiniLM": best_three["minilm_weight"],
        },
    )

    three_test_report = make_report(
        y_test,
        three_test_score,
        best_three["threshold"],
    )

    print()
    print_metric_row(
        "XGBoost+IsolationForest+MiniLM",
        three_test_report,
    )

    # -----------------------------------------------------------------
    # Final test comparison
    # -----------------------------------------------------------------

    banner("FINAL ABLATION COMPARISON")

    final_rows: list[dict[str, Any]] = []

    for name, report in test_reports.items():

        final_rows.append(
            {
                "model": name,
                "roc_auc": report["roc_auc"],
                "pr_auc": report["pr_auc"],
                "precision": report["precision"],
                "recall": report["recall"],
                "f1": report["f1"],
                "false_positives": report["false_positives"],
                "false_negatives": report["false_negatives"],
            }
        )

    for name, report in pair_test_reports.items():

        final_rows.append(
            {
                "model": name,
                "roc_auc": report["roc_auc"],
                "pr_auc": report["pr_auc"],
                "precision": report["precision"],
                "recall": report["recall"],
                "f1": report["f1"],
                "false_positives": report["false_positives"],
                "false_negatives": report["false_negatives"],
            }
        )

    final_rows.append(
        {
            "model": "XGBoost+IsolationForest+MiniLM",
            "roc_auc": three_test_report["roc_auc"],
            "pr_auc": three_test_report["pr_auc"],
            "precision": three_test_report["precision"],
            "recall": three_test_report["recall"],
            "f1": three_test_report["f1"],
            "false_positives": three_test_report["false_positives"],
            "false_negatives": three_test_report["false_negatives"],
        }
    )

    final_summary = pd.DataFrame(final_rows)

    print(
        final_summary.to_string(
            index=False,
            float_format=lambda x: f"{x:.5f}",
        )
    )

    # -----------------------------------------------------------------
    # Descriptive test ranking ONLY
    #
    # IMPORTANT:
    # This does NOT select the production model. It only reports which
    # model happened to have the highest PR-AUC on the untouched test.
    # Production/model-selection decisions remain validation-only.
    # -----------------------------------------------------------------

    descriptive_best_test_row = (
        final_summary
        .sort_values(
            by=["pr_auc", "f1"],
            ascending=False,
        )
        .iloc[0]
    )

    print(
        "\nDescriptive highest test PR-AUC "
        "(NOT used for model selection):"
    )

    print(
        f"  {descriptive_best_test_row['model']}"
    )

    print(
        f"  PR-AUC: "
        f"{descriptive_best_test_row['pr_auc']:.5f}"
    )

    print(
        f"  ROC-AUC: "
        f"{descriptive_best_test_row['roc_auc']:.5f}"
    )

    print(
        f"  F1: "
        f"{descriptive_best_test_row['f1']:.5f}"
    )

    # -----------------------------------------------------------------
    # Save results
    # -----------------------------------------------------------------

    banner("SAVING ABLATION RESULTS")

    args.output.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    result_artifact = {
        "artifact_type":
            "ieee_cis_ablation_study_v2",

        "seed":
            SEED,

        "data": {
            "data_dir":
                str(args.data_dir),
            "split":
                "chronological_by_TransactionDT",
            "train_rows":
                int(len(train_index)),
            "validation_rows":
                int(len(validation_index)),
            "test_rows":
                int(len(test_index)),
            "train_fraud":
                int(y[train_index].sum()),
            "validation_fraud":
                int(y[validation_index].sum()),
            "test_fraud":
                int(y[test_index].sum()),
        },

        "models": {
            "xgboost":
                str(args.xgb_model),
            "isolation_forest":
                str(args.if_model),
            "minilm":
                str(args.encoder_model),
        },

        "minilm": {
            "encoder_name":
                encoder_artifact.get(
                    "encoder_name"
                ),
            "embedding_dimension":
                encoder_artifact.get(
                    "embedding_dimension",
                    encoder_artifact.get(
                        "embedding",
                        {},
                    ).get("dimension"),
                ),
            "encoder_frozen":
                encoder_artifact.get(
                    "encoder_frozen"
                ),
            "text_features":
                encoder_artifact.get(
                    "text_features"
                ),
            "embedding":
                encoder_artifact.get(
                    "embedding"
                ),
            "cache":
                encoder_artifact.get(
                    "cache"
                ),
        },

        "validation": {
            "individual":
                validation_reports,
            "pairwise":
                pair_results,
            "three_model":
                best_three,
            "summary":
                summary.to_dict(
                    orient="records"
                ),
        },

        "frozen_validation_decisions":
            frozen_validation_decisions,

        "test": {
            "individual":
                test_reports,
            "pairwise":
                pair_test_reports,
            "three_model":
                three_test_report,
            "summary":
                final_summary.to_dict(
                    orient="records"
                ),
            "descriptive_highest_pr_auc":
                descriptive_best_test_row.to_dict(),
        },

        "score_normalization": {
            name: {
                "min": float(minimum),
                "max": float(maximum),
                "fit_on":
                    "validation_only",
            }
            for name, (minimum, maximum)
            in normalizers.items()
        },

        "ensemble_search": {
            "weight_step":
                float(args.weight_step),
            "selection_metric":
                "validation PR-AUC, F1 tie-break",
            "pairwise_candidates":
                pair_search_rows,
            "three_model_candidates":
                three_search_rows,
        },

        "methodology": {
            "threshold_selection":
                "validation_only",
            "ensemble_weight_selection":
                "validation_only",
            "score_normalization":
                "validation_only",
            "test_usage":
                "single_final_evaluation",
            "test_used_for_selection":
                False,
            "test_best_model_used_for_selection":
                False,
            "descriptive_test_ranking":
                True,
        },
    }

    joblib.dump(
        result_artifact,
        args.output,
        compress=3,
    )

    json_output = (
        args.output.parent
        / (args.output.stem + ".json")
    )

    json_summary = {
        "validation":
            summary.to_dict(
                orient="records"
            ),
        "test":
            final_summary.to_dict(
                orient="records"
            ),
        "descriptive_highest_test_pr_auc":
            str(
                descriptive_best_test_row["model"]
            ),
        "descriptive_highest_test_pr_auc_value":
            float(
                descriptive_best_test_row["pr_auc"]
            ),
        "three_model_validation":
            best_three,
        "three_model_test":
            three_test_report,
        "methodology":
            result_artifact["methodology"],
    }

    with json_output.open(
        "w",
        encoding="utf-8",
    ) as handle:

        json.dump(
            json_summary,
            handle,
            indent=2,
        )

    print(
        f"\nSaved ablation artifact:"
        f"\n{args.output}"
    )

    print(
        f"\nSaved readable summary:"
        f"\n{json_output}"
    )

    # -----------------------------------------------------------------
    # Cleanup
    # -----------------------------------------------------------------

    del test_embeddings
    del normalized_test
    del three_test_score
    del frame

    del xgb_test
    del if_test
    del minilm_test

    gc.collect()

    banner("ABLATION STUDY COMPLETE")

    print("Important:")
    print("  ✓ Chronological 70/15/15 split")
    print("  ✓ Individual thresholds selected on validation")
    print("  ✓ Pairwise weights selected on validation")
    print("  ✓ Three-model weights selected on validation")
    print("  ✓ Score normalization fitted on validation only")
    print("  ✓ Test evaluated only after validation decisions were frozen")
    print("  ✓ Test ranking is descriptive, not model selection")
    print("  ✓ MiniLM embeddings loaded from artifact cache")
    print("  ✓ MiniLM artifact schema handled correctly")
    print("  ✓ No invalid conditional 'del' statements")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())