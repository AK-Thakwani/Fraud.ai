from __future__ import annotations

import argparse
import gc
from pathlib import Path
from typing import Any

import joblib
import numpy as np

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
)


SEED = 42


# ============================================================
# MiniLM context fields
# MUST match train_ieee_encoder.py
# ============================================================

ENCODER_CONTEXT_FIELDS = [
    "TransactionAmt",
    "ProductCD",
    "card1",
    "card2",
    "card3",
    "card4",
    "card5",
    "card6",
    "addr1",
    "addr2",
    "P_emaildomain",
    "R_emaildomain",
    "DeviceType",
    "DeviceInfo",
    "Transaction_hour",
    "Transaction_day",
    "Transaction_week",
]


# ============================================================
# ARGUMENTS
# ============================================================

def parse_args():
    parser = argparse.ArgumentParser(
        description=(
            "Fraud.ai — XGBoost + Isolation Forest + MiniLM "
            "three-model evaluation"
        )
    )

    parser.add_argument(
        "--data-dir",
        type=Path,
        required=True,
        help="Directory containing train_transaction.csv and train_identity.csv",
    )

    parser.add_argument(
        "--xgb-model",
        type=Path,
        required=True,
        help="Path to XGBoost artifact",
    )

    parser.add_argument(
        "--if-model",
        type=Path,
        required=True,
        help="Path to Isolation Forest artifact",
    )

    parser.add_argument(
        "--encoder-model",
        type=Path,
        required=True,
        help="Path to MiniLM encoder artifact",
    )

    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional output path for ensemble configuration",
    )

    parser.add_argument(
        "--batch-size",
        type=int,
        default=256,
        help="MiniLM encoding batch size",
    )

    return parser.parse_args()


# ============================================================
# FILE CHECK
# ============================================================

def check_file(path: Path, name: str):

    if not path.is_file():
        raise FileNotFoundError(
            f"{name} not found:\n{path}"
        )


# ============================================================
# SAFE VALUE
# ============================================================

def safe_value(value: Any) -> str:

    if value is None:
        return "missing"

    try:
        if np.isnan(value):
            return "missing"
    except (TypeError, ValueError):
        pass

    text = str(value).strip()

    if not text:
        return "missing"

    if text.lower() in {
        "nan",
        "none",
        "nat",
    }:
        return "missing"

    return text


# ============================================================
# BUILD MINILM CONTEXTS
# ============================================================

def build_contexts(frame, index, pd):

    """
    Recreate the same text representation used
    during MiniLM training.
    """

    subset = frame.iloc[index]

    contexts = []

    for _, row in subset.iterrows():

        context = (
            "Transaction context. "
            f"TransactionAmt: {safe_value(row.get('TransactionAmt'))}. "
            f"ProductCD: {safe_value(row.get('ProductCD'))}. "
            f"card1: {safe_value(row.get('card1'))}. "
            f"card2: {safe_value(row.get('card2'))}. "
            f"card3: {safe_value(row.get('card3'))}. "
            f"card4: {safe_value(row.get('card4'))}. "
            f"card5: {safe_value(row.get('card5'))}. "
            f"card6: {safe_value(row.get('card6'))}. "
            f"addr1: {safe_value(row.get('addr1'))}. "
            f"addr2: {safe_value(row.get('addr2'))}. "
            f"P emaildomain: {safe_value(row.get('P_emaildomain'))}. "
            f"R emaildomain: {safe_value(row.get('R_emaildomain'))}. "
            f"DeviceType: {safe_value(row.get('DeviceType'))}. "
            f"DeviceInfo: {safe_value(row.get('DeviceInfo'))}. "
            f"Transaction hour: {safe_value(row.get('Transaction_hour'))}. "
            f"Transaction day: {safe_value(row.get('Transaction_day'))}. "
            f"Transaction week: {safe_value(row.get('Transaction_week'))}."
        )

        contexts.append(context)

    return contexts


# ============================================================
# LOAD MINILM ARTIFACT
# ============================================================

def load_encoder_artifact(path: Path):

    print("Loading MiniLM encoder artifact...")

    artifact = joblib.load(path)

    print("MiniLM artifact loaded.")

    print()
    print("MiniLM artifact keys:")

    for key in artifact.keys():
        print(f"  - {key}")

    # --------------------------------------------------------
    # IMPORTANT:
    #
    # Your actual artifact contains:
    #
    # encoder_model
    # encoder_dimension
    # fraud_head
    #
    # NOT:
    #
    # encoder
    # model
    # --------------------------------------------------------

    encoder = artifact.get("encoder_model")

    if encoder is None:
        raise KeyError(
            "MiniLM artifact does not contain 'encoder_model'. "
            f"Available keys: {list(artifact.keys())}"
        )

    fraud_head = artifact.get("fraud_head")

    if fraud_head is None:
        raise KeyError(
            "MiniLM artifact does not contain 'fraud_head'. "
            f"Available keys: {list(artifact.keys())}"
        )

    dimension = artifact.get(
        "encoder_dimension",
        384,
    )

    print()
    print("Encoder loaded successfully.")
    print(f"Embedding dimension: {dimension}")

    # --------------------------------------------------------
    # encoder_model may be the actual SentenceTransformer
    # object OR a model-name string.
    # --------------------------------------------------------

    if isinstance(encoder, str):

        print(
            f"Encoder model name: {encoder}"
        )

    else:

        print(
            "Encoder model object loaded from artifact."
        )

        if hasattr(
            encoder,
            "get_sentence_embedding_dimension",
        ):

            try:
                dimension = (
                    encoder
                    .get_sentence_embedding_dimension()
                )

                print(
                    f"Detected embedding dimension: {dimension}"
                )

            except Exception:
                pass

    return artifact


# ============================================================
# MINILM PROBABILITIES
# ============================================================

def encoder_probabilities(
    artifact,
    contexts,
    batch_size,
):

    """
    Generate fraud probabilities from the pretrained
    MiniLM encoder + supervised fraud head.
    """

    encoder = artifact.get(
        "encoder_model"
    )

    fraud_head = artifact.get(
        "fraud_head"
    )

    if encoder is None:

        raise KeyError(
            "MiniLM artifact does not contain "
            "'encoder_model'. "
            f"Available keys: {list(artifact.keys())}"
        )

    if fraud_head is None:

        raise KeyError(
            "MiniLM artifact does not contain "
            "'fraud_head'. "
            f"Available keys: {list(artifact.keys())}"
        )

    # --------------------------------------------------------
    # If only a model name was saved, load it.
    # --------------------------------------------------------

    if isinstance(encoder, str):

        print()
        print(
            "Loading pretrained MiniLM from Hugging Face:"
        )
        print(
            f"  {encoder}"
        )

        try:

            from sentence_transformers import (
                SentenceTransformer
            )

        except ImportError as exc:

            raise ImportError(
                "sentence-transformers is required "
                "to load the MiniLM encoder."
            ) from exc

        encoder = SentenceTransformer(
            encoder
        )

        print(
            "Pretrained MiniLM loaded."
        )

    print()
    print(
        f"Encoding {len(contexts):,} contexts..."
    )

    print(
        f"Batch size: {batch_size}"
    )

    # --------------------------------------------------------
    # Reuse the same normalization configuration used
    # during training.
    # --------------------------------------------------------

    normalization = artifact.get(
        "embedding_normalization",
        False,
    )

    embeddings = encoder.encode(
        contexts,
        batch_size=batch_size,
        show_progress_bar=True,
        convert_to_numpy=True,
        normalize_embeddings=bool(
            normalization
        ),
    )

    embeddings = np.asarray(
        embeddings,
        dtype=np.float32,
    )

    print(
        f"Embeddings generated: "
        f"{embeddings.shape}"
    )

    # --------------------------------------------------------
    # Fraud head
    # --------------------------------------------------------

    probabilities = fraud_head.predict_proba(
        embeddings
    )[:, 1]

    return np.asarray(
        probabilities,
        dtype=np.float32,
    )


# ============================================================
# SCORE NORMALIZATION
# ============================================================

def percentile_normalize(values):

    """
    Robust 1st-99th percentile normalization.

    This puts XGBoost, Isolation Forest and MiniLM
    scores onto a comparable 0-1 scale.
    """

    values = np.asarray(
        values,
        dtype=np.float32,
    )

    low = np.percentile(
        values,
        1,
    )

    high = np.percentile(
        values,
        99,
    )

    if high - low < 1e-12:

        return np.zeros_like(
            values
        )

    normalized = (
        values - low
    ) / (
        high - low
    )

    return np.clip(
        normalized,
        0.0,
        1.0,
    )


# ============================================================
# BEST THRESHOLD
# ============================================================

def find_best_threshold(
    y_true,
    scores,
    metrics,
):

    precision, recall, thresholds = (
        metrics.precision_recall_curve(
            y_true,
            scores,
        )
    )

    if len(thresholds) == 0:

        return 0.5

    f1_scores = (
        2.0
        * precision[:-1]
        * recall[:-1]
        /
        (
            precision[:-1]
            + recall[:-1]
            + 1e-12
        )
    )

    best_index = int(
        np.argmax(
            f1_scores
        )
    )

    return float(
        thresholds[
            best_index
        ]
    )


# ============================================================
# EVALUATE ENSEMBLE
# ============================================================

def evaluate_ensemble(
    name,
    y,
    xgb_scores,
    if_scores,
    encoder_scores,
    weights,
    metrics,
):

    wxgb, wif, wenc = weights

    combined = (
        wxgb * xgb_scores
        + wif * if_scores
        + wenc * encoder_scores
    )

    threshold = find_best_threshold(
        y,
        combined,
        metrics,
    )

    report = metric_report(
        y,
        combined,
        threshold,
        metrics,
        np,
    )

    print(
        f"{name:<35}"
        f"PR-AUC={report['pr_auc_average_precision']:.5f} "
        f"ROC-AUC={report['roc_auc']:.5f} "
        f"Precision={report['precision']:.5f} "
        f"Recall={report['recall']:.5f} "
        f"F1={report['f1']:.5f}"
    )

    return (
        report,
        threshold,
        combined,
    )


# ============================================================
# MAIN
# ============================================================

def main():

    args = parse_args()

    (
        pd,
        np_module,
        xgb,
        metrics,
        joblib_module,
    ) = require_packages()

    print(
        "=" * 78
    )

    print(
        "Fraud.ai — THREE MODEL EVALUATION"
    )

    print(
        "XGBoost + Isolation Forest + MiniLM Encoder"
    )

    print(
        "=" * 78
    )

    print()
    print("Dataset:")
    print(f"  {args.data_dir}")

    print()
    print("XGBoost:")
    print(f"  {args.xgb_model}")

    print()
    print("Isolation Forest:")
    print(f"  {args.if_model}")

    print()
    print("MiniLM Encoder:")
    print(f"  {args.encoder_model}")

    # ========================================================
    # FILES
    # ========================================================

    transaction_path = (
        args.data_dir
        / "train_transaction.csv"
    )

    identity_path = (
        args.data_dir
        / "train_identity.csv"
    )

    check_file(
        transaction_path,
        "train_transaction.csv",
    )

    check_file(
        identity_path,
        "train_identity.csv",
    )

    check_file(
        args.xgb_model,
        "XGBoost model",
    )

    check_file(
        args.if_model,
        "Isolation Forest model",
    )

    check_file(
        args.encoder_model,
        "MiniLM encoder model",
    )

    # ========================================================
    # LOAD ARTIFACTS
    # ========================================================

    print()
    print(
        "Loading model artifacts..."
    )

    xgb_artifact = joblib.load(
        args.xgb_model
    )

    if_artifact = joblib.load(
        args.if_model
    )

    encoder_artifact = (
        load_encoder_artifact(
            args.encoder_model
        )
    )

    xgb_model = (
        xgb_artifact["model"]
    )

    isolation_model = (
        if_artifact["model"]
    )

    print()
    print(
        "All model artifacts loaded."
    )

    # ========================================================
    # LOAD DATA
    # ========================================================

    print()
    print(
        "Loading transaction data..."
    )

    transaction = pd.read_csv(
        transaction_path,
        dtype=transaction_dtypes(
            csv_columns(
                transaction_path
            )
        ),
    )

    print(
        f"Transaction shape: "
        f"{transaction.shape}"
    )

    print()
    print(
        "Loading identity data..."
    )

    identity = reduce_identity_memory(
        pd.read_csv(
            identity_path
        ),
        pd,
    )

    print(
        f"Identity shape: "
        f"{identity.shape}"
    )

    # ========================================================
    # MERGE
    # ========================================================

    print()
    print(
        "Merging transaction + identity..."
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
        f"Merged shape: "
        f"{frame.shape}"
    )

    # ========================================================
    # FEATURE ENGINEERING
    # ========================================================

    print()
    print(
        "Creating time/amount features..."
    )

    add_time_features(
        frame,
        np_module,
    )

    # ========================================================
    # CHRONOLOGICAL SPLIT
    # ========================================================

    print()
    print(
        "Creating chronological "
        "70/15/15 split..."
    )

    (
        train_index,
        validation_index,
        test_index,
    ) = chronological_indices(
        frame,
        np_module,
    )

    y = frame[
        "isFraud"
    ].to_numpy(
        dtype="uint8",
        copy=False,
    )

    print(
        f"Train:      "
        f"{len(train_index):,}"
    )

    print(
        f"Validation: "
        f"{len(validation_index):,}"
    )

    print(
        f"Test:       "
        f"{len(test_index):,}"
    )

    # ========================================================
    # PREPROCESSING
    # ========================================================

    print()
    print(
        "Fitting preprocessing using "
        "training data only..."
    )

    (
        features,
        categorical,
        mappings,
        removed,
    ) = fit_preprocessor(
        frame,
        train_index,
        pd,
    )

    print(
        f"Features: "
        f"{len(features)}"
    )

    print(
        f"Categorical: "
        f"{len(categorical)}"
    )

    print(
        f"Removed high-missing: "
        f"{len(removed)}"
    )

    # ========================================================
    # VALIDATION
    # ========================================================

    print()
    print(
        "=" * 78
    )

    print(
        "VALIDATION"
    )

    print(
        "=" * 78
    )

    # --------------------------------------------------------
    # XGBoost
    # --------------------------------------------------------

    print()
    print(
        "Transforming validation data "
        "for XGBoost..."
    )

    X_validation = (
        transform_partition(
            frame,
            validation_index,
            features,
            categorical,
            mappings,
            pd,
        )
    )

    print(
        "Generating XGBoost "
        "validation probabilities..."
    )

    xgb_validation = (
        xgb_model
        .predict_proba(
            X_validation
        )[:, 1]
    )

    del X_validation
    gc.collect()

    # --------------------------------------------------------
    # Isolation Forest
    # --------------------------------------------------------

    print()
    print(
        "Transforming validation data "
        "for Isolation Forest..."
    )

    X_validation_if = (
        transform_partition(
            frame,
            validation_index,
            if_artifact[
                "feature_names"
            ],
            if_artifact[
                "categorical_features"
            ],
            if_artifact[
                "frequency_mappings"
            ],
            pd,
        )
    )

    train_medians = pd.Series(
        if_artifact[
            "training_medians"
        ]
    )

    X_validation_if = (
        X_validation_if
        .fillna(train_medians)
        .astype("float32")
    )

    print(
        "Generating Isolation Forest "
        "validation scores..."
    )

    if_validation = (
        -isolation_model
        .decision_function(
            X_validation_if
        )
    )

    del X_validation_if
    gc.collect()

    # --------------------------------------------------------
    # MiniLM
    # --------------------------------------------------------

    print()
    print(
        "Building MiniLM validation contexts..."
    )

    validation_contexts = (
        build_contexts(
            frame,
            validation_index,
            pd,
        )
    )

    encoder_validation = (
        encoder_probabilities(
            encoder_artifact,
            validation_contexts,
            args.batch_size,
        )
    )

    del validation_contexts
    gc.collect()

    # ========================================================
    # NORMALIZATION
    # ========================================================

    print()
    print(
        "Normalizing model scores..."
    )

    xgb_validation_norm = (
        percentile_normalize(
            xgb_validation
        )
    )

    if_validation_norm = (
        percentile_normalize(
            if_validation
        )
    )

    encoder_validation_norm = (
        percentile_normalize(
            encoder_validation
        )
    )

    y_validation = y[
        validation_index
    ]

    # ========================================================
    # INDIVIDUAL MODELS
    # ========================================================

    print()
    print(
        "=" * 78
    )

    print(
        "INDIVIDUAL VALIDATION MODELS"
    )

    print(
        "=" * 78
    )

    (
        xgb_report,
        xgb_threshold,
        _,
    ) = evaluate_ensemble(
        "XGBoost",
        y_validation,
        xgb_validation_norm,
        np.zeros_like(
            xgb_validation_norm
        ),
        np.zeros_like(
            xgb_validation_norm
        ),
        (1.0, 0.0, 0.0),
        metrics,
    )

    (
        if_report,
        if_threshold,
        _,
    ) = evaluate_ensemble(
        "Isolation Forest",
        y_validation,
        np.zeros_like(
            xgb_validation_norm
        ),
        if_validation_norm,
        np.zeros_like(
            xgb_validation_norm
        ),
        (0.0, 1.0, 0.0),
        metrics,
    )

    (
        encoder_report,
        encoder_threshold,
        _,
    ) = evaluate_ensemble(
        "MiniLM Encoder",
        y_validation,
        np.zeros_like(
            xgb_validation_norm
        ),
        np.zeros_like(
            xgb_validation_norm
        ),
        encoder_validation_norm,
        (0.0, 0.0, 1.0),
        metrics,
    )

    # ========================================================
    # TWO MODEL COMPARISONS
    # ========================================================

    print()
    print(
        "=" * 78
    )

    print(
        "TWO MODEL COMPARISONS"
    )

    print(
        "=" * 78
    )

    (
        xgb_if_report,
        xgb_if_threshold,
        _,
    ) = evaluate_ensemble(
        "XGBoost + Isolation Forest",
        y_validation,
        xgb_validation_norm,
        if_validation_norm,
        np.zeros_like(
            xgb_validation_norm
        ),
        (0.90, 0.10, 0.0),
        metrics,
    )

    (
        xgb_encoder_report,
        xgb_encoder_threshold,
        _,
    ) = evaluate_ensemble(
        "XGBoost + MiniLM",
        y_validation,
        xgb_validation_norm,
        np.zeros_like(
            xgb_validation_norm
        ),
        encoder_validation_norm,
        (0.90, 0.0, 0.10),
        metrics,
    )

    # ========================================================
    # THREE MODEL WEIGHT SEARCH
    # ========================================================

    print()
    print(
        "=" * 78
    )

    print(
        "THREE MODEL WEIGHT SEARCH"
    )

    print(
        "=" * 78
    )

    print()
    print(
        "Searching weights in 5% increments..."
    )

    best = None
    results = []

    for xgb_weight in range(
        0,
        101,
        5,
    ):

        for if_weight in range(
            0,
            101 - xgb_weight,
            5,
        ):

            encoder_weight = (
                100
                - xgb_weight
                - if_weight
            )

            weights = (
                xgb_weight / 100.0,
                if_weight / 100.0,
                encoder_weight / 100.0,
            )

            combined = (
                weights[0]
                * xgb_validation_norm
                +
                weights[1]
                * if_validation_norm
                +
                weights[2]
                * encoder_validation_norm
            )

            threshold = (
                find_best_threshold(
                    y_validation,
                    combined,
                    metrics,
                )
            )

            report = metric_report(
                y_validation,
                combined,
                threshold,
                metrics,
                np_module,
            )

            result = {
                "xgb_weight":
                    xgb_weight,

                "if_weight":
                    if_weight,

                "encoder_weight":
                    encoder_weight,

                "threshold":
                    threshold,

                "pr_auc":
                    report[
                        "pr_auc_average_precision"
                    ],

                "roc_auc":
                    report[
                        "roc_auc"
                    ],

                "precision":
                    report[
                        "precision"
                    ],

                "recall":
                    report[
                        "recall"
                    ],

                "f1":
                    report[
                        "f1"
                    ],

                "false_positives":
                    report[
                        "false_positives"
                    ],

                "false_negatives":
                    report[
                        "false_negatives"
                    ],
            }

            results.append(
                result
            )

            if (
                best is None
                or result["f1"]
                > best["f1"]
            ):

                best = result

    # ========================================================
    # TOP CONFIGURATIONS
    # ========================================================

    results.sort(
        key=lambda item:
            item["f1"],
        reverse=True,
    )

    print()
    print(
        "=" * 78
    )

    print(
        "TOP 15 THREE-MODEL CONFIGURATIONS"
    )

    print(
        "=" * 78
    )

    print()

    print(
        f"{'XGB':>5} "
        f"{'IF':>5} "
        f"{'MiniLM':>7} "
        f"{'Threshold':>10} "
        f"{'PR-AUC':>9} "
        f"{'ROC-AUC':>9} "
        f"{'Precision':>10} "
        f"{'Recall':>9} "
        f"{'F1':>9}"
    )

    print(
        "-" * 78
    )

    for result in results[:15]:

        print(
            f"{result['xgb_weight']:>4}% "
            f"{result['if_weight']:>4}% "
            f"{result['encoder_weight']:>6}% "
            f"{result['threshold']:>10.6f} "
            f"{result['pr_auc']:>9.5f} "
            f"{result['roc_auc']:>9.5f} "
            f"{result['precision']:>10.5f} "
            f"{result['recall']:>9.5f} "
            f"{result['f1']:>9.5f}"
        )

    # ========================================================
    # BEST CONFIGURATION
    # ========================================================

    print()
    print(
        "=" * 78
    )

    print(
        "BEST THREE-MODEL CONFIGURATION"
    )

    print(
        "=" * 78
    )

    print(
        f"XGBoost weight:          "
        f"{best['xgb_weight']}%"
    )

    print(
        f"Isolation Forest weight: "
        f"{best['if_weight']}%"
    )

    print(
        f"MiniLM weight:           "
        f"{best['encoder_weight']}%"
    )

    print(
        f"Validation threshold:    "
        f"{best['threshold']:.6f}"
    )

    print(
        f"Validation PR-AUC:       "
        f"{best['pr_auc']:.5f}"
    )

    print(
        f"Validation ROC-AUC:      "
        f"{best['roc_auc']:.5f}"
    )

    print(
        f"Validation Precision:    "
        f"{best['precision']:.5f}"
    )

    print(
        f"Validation Recall:       "
        f"{best['recall']:.5f}"
    )

    print(
        f"Validation F1:           "
        f"{best['f1']:.5f}"
    )

    # ========================================================
    # FREE VALIDATION MEMORY
    # ========================================================

    del xgb_validation
    del if_validation
    del encoder_validation

    del xgb_validation_norm
    del if_validation_norm
    del encoder_validation_norm

    gc.collect()

    # ========================================================
    # FINAL UNTOUCHED TEST
    # ========================================================

    print()
    print(
        "=" * 78
    )

    print(
        "FINAL UNTOUCHED TEST"
    )

    print(
        "=" * 78
    )

    # --------------------------------------------------------
    # XGBoost
    # --------------------------------------------------------

    print()
    print(
        "Transforming test data "
        "for XGBoost..."
    )

    X_test = transform_partition(
        frame,
        test_index,
        features,
        categorical,
        mappings,
        pd,
    )

    print(
        "Generating XGBoost "
        "test probabilities..."
    )

    xgb_test = (
        xgb_model
        .predict_proba(
            X_test
        )[:, 1]
    )

    del X_test
    gc.collect()

    # --------------------------------------------------------
    # Isolation Forest
    # --------------------------------------------------------

    print()
    print(
        "Transforming test data "
        "for Isolation Forest..."
    )

    X_test_if = transform_partition(
        frame,
        test_index,
        if_artifact[
            "feature_names"
        ],
        if_artifact[
            "categorical_features"
        ],
        if_artifact[
            "frequency_mappings"
        ],
        pd,
    )

    X_test_if = (
        X_test_if
        .fillna(train_medians)
        .astype("float32")
    )

    print(
        "Generating Isolation Forest "
        "test scores..."
    )

    if_test = (
        -isolation_model
        .decision_function(
            X_test_if
        )
    )

    del X_test_if
    gc.collect()

    # --------------------------------------------------------
    # MiniLM
    # --------------------------------------------------------

    print()
    print(
        "Building MiniLM test contexts..."
    )

    test_contexts = build_contexts(
        frame,
        test_index,
        pd,
    )

    encoder_test = (
        encoder_probabilities(
            encoder_artifact,
            test_contexts,
            args.batch_size,
        )
    )

    del test_contexts
    gc.collect()

    # ========================================================
    # NORMALIZE TEST SCORES
    # ========================================================

    xgb_test_norm = (
        percentile_normalize(
            xgb_test
        )
    )

    if_test_norm = (
        percentile_normalize(
            if_test
        )
    )

    encoder_test_norm = (
        percentile_normalize(
            encoder_test
        )
    )

    y_test = y[
        test_index
    ]

    # ========================================================
    # XGBOOST BASELINE
    # ========================================================

    xgb_test_report = metric_report(
        y_test,
        xgb_test_norm,
        xgb_threshold,
        metrics,
        np_module,
    )

    # ========================================================
    # XGB + IF
    # ========================================================

    xgb_if_scores = (
        0.90
        * xgb_test_norm
        +
        0.10
        * if_test_norm
    )

    xgb_if_test_report = metric_report(
        y_test,
        xgb_if_scores,
        xgb_if_threshold,
        metrics,
        np_module,
    )

    # ========================================================
    # XGB + MINILM
    # ========================================================

    xgb_encoder_scores = (
        0.90
        * xgb_test_norm
        +
        0.10
        * encoder_test_norm
    )

    xgb_encoder_test_report = (
        metric_report(
            y_test,
            xgb_encoder_scores,
            xgb_encoder_threshold,
            metrics,
            np_module,
        )
    )

    # ========================================================
    # BEST THREE-MODEL
    # ========================================================

    best_weights = (
        best["xgb_weight"] / 100.0,
        best["if_weight"] / 100.0,
        best["encoder_weight"] / 100.0,
    )

    three_model_scores = (
        best_weights[0]
        * xgb_test_norm
        +
        best_weights[1]
        * if_test_norm
        +
        best_weights[2]
        * encoder_test_norm
    )

    three_model_test_report = (
        metric_report(
            y_test,
            three_model_scores,
            best["threshold"],
            metrics,
            np_module,
        )
    )

    # ========================================================
    # FINAL COMPARISON
    # ========================================================

    print()
    print(
        "=" * 78
    )

    print(
        "FINAL MODEL COMPARISON"
    )

    print(
        "=" * 78
    )

    print()

    print(
        f"{'Metric':<25}"
        f"{'XGBoost':>14}"
        f"{'XGB + IF':>14}"
        f"{'XGB + MiniLM':>16}"
        f"{'3-Model':>14}"
    )

    print(
        "-" * 83
    )

    rows = [

        (
            "ROC-AUC",
            xgb_test_report[
                "roc_auc"
            ],
            xgb_if_test_report[
                "roc_auc"
            ],
            xgb_encoder_test_report[
                "roc_auc"
            ],
            three_model_test_report[
                "roc_auc"
            ],
        ),

        (
            "PR-AUC",
            xgb_test_report[
                "pr_auc_average_precision"
            ],
            xgb_if_test_report[
                "pr_auc_average_precision"
            ],
            xgb_encoder_test_report[
                "pr_auc_average_precision"
            ],
            three_model_test_report[
                "pr_auc_average_precision"
            ],
        ),

        (
            "Precision",
            xgb_test_report[
                "precision"
            ],
            xgb_if_test_report[
                "precision"
            ],
            xgb_encoder_test_report[
                "precision"
            ],
            three_model_test_report[
                "precision"
            ],
        ),

        (
            "Recall",
            xgb_test_report[
                "recall"
            ],
            xgb_if_test_report[
                "recall"
            ],
            xgb_encoder_test_report[
                "recall"
            ],
            three_model_test_report[
                "recall"
            ],
        ),

        (
            "F1",
            xgb_test_report[
                "f1"
            ],
            xgb_if_test_report[
                "f1"
            ],
            xgb_encoder_test_report[
                "f1"
            ],
            three_model_test_report[
                "f1"
            ],
        ),
    ]

    for row in rows:

        print(
            f"{row[0]:<25}"
            f"{row[1]:>14.5f}"
            f"{row[2]:>14.5f}"
            f"{row[3]:>16.5f}"
            f"{row[4]:>14.5f}"
        )

    # ========================================================
    # THRESHOLDS
    # ========================================================

    print()

    print(
        f"XGBoost threshold: "
        f"{xgb_threshold:.6f}"
    )

    print(
        f"XGB + IF threshold: "
        f"{xgb_if_threshold:.6f}"
    )

    print(
        f"XGB + MiniLM threshold: "
        f"{xgb_encoder_threshold:.6f}"
    )

    print(
        f"Three-model threshold: "
        f"{best['threshold']:.6f}"
    )

    # ========================================================
    # CONFUSION MATRIX
    # ========================================================

    print()

    print(
        "Three-model confusion matrix "
        "[[TN, FP], [FN, TP]]:"
    )

    print(
        three_model_test_report[
            "confusion_matrix"
        ]
    )

    print(
        f"False positives: "
        f"{three_model_test_report['false_positives']}"
    )

    print(
        f"False negatives: "
        f"{three_model_test_report['false_negatives']}"
    )

    # ========================================================
    # SAVE CONFIGURATION
    # ========================================================

    if args.output is None:

        output_path = (
            args.xgb_model.parent
            / "ieee_three_model_config.joblib"
        )

    else:

        output_path = args.output

    output_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    configuration = {

        "artifact_type":
            "fraud_ai_three_model_ensemble_v2",

        "models": {

            "xgboost":
                str(
                    args.xgb_model
                ),

            "isolation_forest":
                str(
                    args.if_model
                ),

            "minilm_encoder":
                str(
                    args.encoder_model
                ),
        },

        "weights": {

            "xgboost":
                best_weights[0],

            "isolation_forest":
                best_weights[1],

            "minilm_encoder":
                best_weights[2],
        },

        "threshold":
            float(
                best["threshold"]
            ),

        "validation":
            best,

        "test":
            three_model_test_report,

        "comparison": {

            "xgboost":
                xgb_test_report,

            "xgboost_isolation_forest":
                xgb_if_test_report,

            "xgboost_minilm":
                xgb_encoder_test_report,

            "three_model":
                three_model_test_report,
        },

        "normalization":
            "percentile_1_99",

        "split": {

            "method":
                "chronological_by_TransactionDT",

            "train":
                0.70,

            "validation":
                0.15,

            "test":
                0.15,
        },

        "seed":
            SEED,
    }

    joblib.dump(
        configuration,
        output_path,
        compress=3,
    )

    # ========================================================
    # COMPLETE
    # ========================================================

    print()

    print(
        "=" * 78
    )

    print(
        "THREE-MODEL EVALUATION COMPLETE"
    )

    print(
        "=" * 78
    )

    print()

    print(
        "Saved configuration:"
    )

    print(
        output_path
    )

    print()

    print(
        "The weights and threshold were "
        "selected using VALIDATION only."
    )

    print(
        "The TEST set was used only once "
        "for final evaluation."
    )


if __name__ == "__main__":
    main()