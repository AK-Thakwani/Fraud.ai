"""
Fraud.ai — Memory-Optimized IEEE-CIS MiniLM Encoder

Pipeline:

IEEE-CIS transactions
        ↓
Feature engineering
        ↓
Chronological 70/15/15 split
        ↓
Frozen all-MiniLM-L6-v2
        ↓
384-dim embeddings
        ↓
Disk-backed .npy files
        ↓
Logistic Regression fraud head
        ↓
Validation threshold selection
        ↓
Untouched test evaluation
        ↓
Saved encoder artifact
"""

from __future__ import annotations

import argparse
import gc
import json
import os
from pathlib import Path
from typing import Any

import numpy as np


SEED = 42

DEFAULT_DATA_DIR = Path(r"E:\ieee-fraud-detection")

DEFAULT_MODEL_PATH = (
    Path(__file__).resolve().parent
    / "models"
    / "ieee_minilm_encoder.joblib"
)

DEFAULT_CACHE_DIR = (
    Path(__file__).resolve().parent
    / "models"
    / "ieee_encoder_cache"
)

ENCODER_NAME = "sentence-transformers/all-MiniLM-L6-v2"

# Start conservatively.
BATCH_SIZE = 64

# Number of rows processed before progress is printed.
PROGRESS_EVERY = 1000


def load_dependencies():
    try:
        import joblib
        import pandas as pd
        from sentence_transformers import SentenceTransformer
        from sklearn import metrics
        from sklearn.linear_model import LogisticRegression
    except ImportError as exc:
        raise SystemExit(
            f"Missing dependency: {exc}\n\n"
            "Install with:\n"
            "  py -m pip install sentence-transformers scikit-learn joblib pandas"
        ) from exc

    return (
        pd,
        joblib,
        SentenceTransformer,
        metrics,
        LogisticRegression,
    )


def csv_columns(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8") as handle:
        return handle.readline().rstrip("\r\n").split(",")


def transaction_dtypes(columns: list[str]) -> dict[str, str]:
    """
    Memory-conscious transaction CSV dtypes.
    """
    categorical = {
        "ProductCD",
        "card4",
        "card6",
        "P_emaildomain",
        "R_emaildomain",
        *(f"M{i}" for i in range(1, 10)),
    }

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

        elif column in categorical:
            dtypes[column] = "category"

        else:
            dtypes[column] = "float32"

    return dtypes


def reduce_identity_memory(frame: Any, pd: Any) -> Any:
    """
    Reduce identity dataframe memory.
    """
    for column in frame.columns:

        if column == "TransactionID":
            frame[column] = frame[column].astype(
                "uint32",
                copy=False,
            )

        elif pd.api.types.is_numeric_dtype(frame[column]):
            frame[column] = pd.to_numeric(
                frame[column],
                downcast="float",
            )

        else:
            frame[column] = frame[column].astype("category")

    return frame


def add_time_features(frame: Any, np: Any) -> None:
    """
    Add the same time/amount features used by the existing IEEE pipeline.

    We create them together and then defragment the dataframe.
    """
    seconds = frame["TransactionDT"].astype(
        "int64",
        copy=False,
    )

    new_features = frame[[]].copy()

    new_features["Transaction_hour"] = (
        ((seconds // 3600) % 24)
        .astype("int8")
    )

    new_features["Transaction_day"] = (
        (seconds // 86400)
        .astype("int16")
    )

    new_features["Transaction_week"] = (
        (seconds // 604800)
        .astype("int16")
    )

    new_features["TransactionAmt_log1p"] = (
        np.log1p(
            frame["TransactionAmt"].clip(lower=0)
        )
        .astype("float32")
    )

    frame = None

    # Caller cannot receive this reassignment.
    # Therefore this function is intentionally implemented below
    # using column assignment through concat instead.
    return new_features


def add_time_features_efficient(frame: Any, np: Any):
    """
    Efficient feature engineering using pd.concat.
    """
    seconds = frame["TransactionDT"].astype(
        "int64",
        copy=False,
    )

    new_features = {
        "Transaction_hour": (
            ((seconds // 3600) % 24)
            .astype("int8")
        ),
        "Transaction_day": (
            (seconds // 86400)
            .astype("int16")
        ),
        "Transaction_week": (
            (seconds // 604800)
            .astype("int16")
        ),
        "TransactionAmt_log1p": (
            np.log1p(
                frame["TransactionAmt"].clip(lower=0)
            )
            .astype("float32")
        ),
    }

    feature_frame = __import__("pandas").DataFrame(
        new_features,
        index=frame.index,
    )

    return __import__("pandas").concat(
        [frame, feature_frame],
        axis=1,
        copy=False,
    )


def chronological_indices(frame: Any, np: Any):
    """
    Chronological 70/15/15 split.
    """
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


def safe_value(value: Any) -> str:
    """
    Convert pandas values into compact text.
    """
    if value is None:
        return "missing"

    try:
        if isinstance(value, float) and np.isnan(value):
            return "missing"
    except Exception:
        pass

    text = str(value)

    if not text or text.lower() == "nan":
        return "missing"

    return text


def build_transaction_text(row: Any) -> str:
    """
    Convert transaction context into natural-language structured text.

    We deliberately keep this compact because MiniLM is a contextual
    encoder, not the primary numerical fraud model.
    """

    return (
        f"transaction amount {safe_value(row.get('TransactionAmt'))}; "
        f"product {safe_value(row.get('ProductCD'))}; "
        f"card type {safe_value(row.get('card4'))}; "
        f"card level {safe_value(row.get('card6'))}; "
        f"email domain {safe_value(row.get('P_emaildomain'))}; "
        f"recipient email {safe_value(row.get('R_emaildomain'))}; "
        f"hour {safe_value(row.get('Transaction_hour'))}; "
        f"day {safe_value(row.get('Transaction_day'))}; "
        f"week {safe_value(row.get('Transaction_week'))}; "
        f"amount log {safe_value(row.get('TransactionAmt_log1p'))}"
    )


def build_text_batch(frame: Any, indices: Any) -> list[str]:
    """
    Build only one batch of text at a time.
    """
    columns = [
        "TransactionAmt",
        "ProductCD",
        "card4",
        "card6",
        "P_emaildomain",
        "R_emaildomain",
        "Transaction_hour",
        "Transaction_day",
        "Transaction_week",
        "TransactionAmt_log1p",
    ]

    subset = frame.iloc[indices][columns]

    texts = []

    for row in subset.to_dict("records"):
        texts.append(build_transaction_text(row))

    del subset

    return texts


def encode_partition_to_disk(
    frame: Any,
    indices: Any,
    encoder: Any,
    output_path: Path,
    batch_size: int,
    partition_name: str,
):
    """
    Encode one partition in batches and write embeddings to a memory-mapped
    NumPy file.

    The complete embedding matrix is NEVER held in RAM.
    """

    total = len(indices)
    dimension = 384

    output_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    embeddings = np.lib.format.open_memmap(
        output_path,
        mode="w+",
        dtype="float32",
        shape=(total, dimension),
    )

    print()
    print("=" * 70)
    print(f"Encoding {partition_name}")
    print("=" * 70)
    print(f"Rows:       {total:,}")
    print(f"Batch size: {batch_size}")
    print(f"Output:     {output_path}")

    completed = 0

    for start in range(0, total, batch_size):

        end = min(
            start + batch_size,
            total,
        )

        batch_indices = indices[start:end]

        texts = build_text_batch(
            frame,
            batch_indices,
        )

        batch_embeddings = encoder.encode(
            texts,
            batch_size=batch_size,
            show_progress_bar=False,
            convert_to_numpy=True,
            normalize_embeddings=True,
        )

        batch_embeddings = np.asarray(
            batch_embeddings,
            dtype="float32",
        )

        embeddings[start:end] = batch_embeddings

        completed = end

        del texts
        del batch_embeddings

        if completed % PROGRESS_EVERY < batch_size or completed == total:
            percent = completed / total * 100

            print(
                f"{partition_name}: "
                f"{completed:,}/{total:,} "
                f"({percent:.1f}%)"
            )

        if start % (batch_size * 20) == 0:
            embeddings.flush()
            gc.collect()

    embeddings.flush()

    del embeddings
    gc.collect()

    print(f"{partition_name} encoding complete.")

    return output_path


def load_memmap(path: Path):
    return np.load(
        path,
        mmap_mode="r",
    )


def evaluate_predictions(
    y_true,
    probabilities,
    threshold,
    metrics,
):
    predicted = (
        probabilities >= threshold
    ).astype("uint8")

    matrix = metrics.confusion_matrix(
        y_true,
        predicted,
        labels=[0, 1],
    )

    return {
        "threshold": float(threshold),
        "roc_auc": float(
            metrics.roc_auc_score(
                y_true,
                probabilities,
            )
        ),
        "pr_auc": float(
            metrics.average_precision_score(
                y_true,
                probabilities,
            )
        ),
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
        "confusion_matrix": matrix.astype(int).tolist(),
        "false_positives": int(matrix[0, 1]),
        "false_negatives": int(matrix[1, 0]),
        "predicted_fraud": int(predicted.sum()),
    }


def select_threshold(
    y_true,
    probabilities,
    metrics,
):
    precision, recall, thresholds = (
        metrics.precision_recall_curve(
            y_true,
            probabilities,
        )
    )

    if len(thresholds) == 0:
        return 0.5

    f1_scores = (
        2 * precision[:-1] * recall[:-1]
        / (
            precision[:-1]
            + recall[:-1]
            + 1e-12
        )
    )

    best_index = int(
        np.argmax(f1_scores)
    )

    return float(
        thresholds[best_index]
    )


def print_report(name, report):
    print()
    print(name)
    print("-" * 70)

    print(
        f"ROC-AUC:  {report['roc_auc']:.5f}"
    )

    print(
        f"PR-AUC:   {report['pr_auc']:.5f}"
    )

    print(
        f"Precision: {report['precision']:.5f}"
    )

    print(
        f"Recall:    {report['recall']:.5f}"
    )

    print(
        f"F1:        {report['f1']:.5f}"
    )

    print(
        f"False positives: {report['false_positives']:,}"
    )

    print(
        f"False negatives: {report['false_negatives']:,}"
    )

    print(
        "Confusion matrix "
        "[[TN, FP], [FN, TP]]: "
        f"{report['confusion_matrix']}"
    )


def train(
    data_dir: Path,
    model_path: Path,
    cache_dir: Path,
    batch_size: int,
):
    (
        pd,
        joblib,
        SentenceTransformer,
        metrics,
        LogisticRegression,
    ) = load_dependencies()

    transaction_path = (
        data_dir / "train_transaction.csv"
    )

    identity_path = (
        data_dir / "train_identity.csv"
    )

    if not transaction_path.is_file():
        raise FileNotFoundError(
            transaction_path
        )

    if not identity_path.is_file():
        raise FileNotFoundError(
            identity_path
        )

    print("=" * 70)
    print("Fraud.ai — Memory-Optimized MiniLM Encoder")
    print("=" * 70)

    print()
    print("Data directory:")
    print(data_dir)

    print()
    print("Encoder:")
    print(ENCODER_NAME)

    print()
    print("Model output:")
    print(model_path)

    print()
    print("Embedding cache:")
    print(cache_dir)

    # ------------------------------------------------------------------
    # LOAD DATA
    # ------------------------------------------------------------------

    print()
    print("Loading transaction data...")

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

    print()
    print("Loading identity data...")

    identity = reduce_identity_memory(
        pd.read_csv(identity_path),
        pd,
    )

    print(
        f"Identity shape: "
        f"{identity.shape}"
    )

    print()
    print("Merging transaction + identity...")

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

    # ------------------------------------------------------------------
    # FEATURE ENGINEERING
    # ------------------------------------------------------------------

    print()
    print("Creating time/amount features...")

    frame = add_time_features_efficient(
        frame,
        np,
    )

    gc.collect()

    # ------------------------------------------------------------------
    # SPLIT
    # ------------------------------------------------------------------

    print()
    print("Creating chronological 70/15/15 split...")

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
        f"Train:      {len(train_index):,} "
        f"| fraud={int(y[train_index].sum()):,}"
    )

    print(
        f"Validation: {len(validation_index):,} "
        f"| fraud={int(y[validation_index].sum()):,}"
    )

    print(
        f"Test:       {len(test_index):,} "
        f"| fraud={int(y[test_index].sum()):,}"
    )

    # ------------------------------------------------------------------
    # LOAD MINILM
    # ------------------------------------------------------------------

    print()
    print("Loading pretrained MiniLM encoder...")
    print(ENCODER_NAME)

    encoder = SentenceTransformer(
        ENCODER_NAME
    )

    # Make sure the model is frozen.
    encoder.eval()

    print(
        "MiniLM loaded successfully."
    )

    # ------------------------------------------------------------------
    # CACHE PATHS
    # ------------------------------------------------------------------

    cache_dir.mkdir(
        parents=True,
        exist_ok=True,
    )

    train_embedding_path = (
        cache_dir / "train_embeddings.npy"
    )

    validation_embedding_path = (
        cache_dir / "validation_embeddings.npy"
    )

    test_embedding_path = (
        cache_dir / "test_embeddings.npy"
    )

    # ------------------------------------------------------------------
    # ENCODE TRAIN
    # ------------------------------------------------------------------

    encode_partition_to_disk(
        frame=frame,
        indices=train_index,
        encoder=encoder,
        output_path=train_embedding_path,
        batch_size=batch_size,
        partition_name="TRAIN",
    )

    gc.collect()

    # ------------------------------------------------------------------
    # ENCODE VALIDATION
    # ------------------------------------------------------------------

    encode_partition_to_disk(
        frame=frame,
        indices=validation_index,
        encoder=encoder,
        output_path=validation_embedding_path,
        batch_size=batch_size,
        partition_name="VALIDATION",
    )

    gc.collect()

    # ------------------------------------------------------------------
    # ENCODE TEST
    # ------------------------------------------------------------------

    encode_partition_to_disk(
        frame=frame,
        indices=test_index,
        encoder=encoder,
        output_path=test_embedding_path,
        batch_size=batch_size,
        partition_name="TEST",
    )

    gc.collect()

    # ------------------------------------------------------------------
    # FREE ORIGINAL DATAFRAME
    # ------------------------------------------------------------------

    print()
    print("MiniLM encoding finished.")
    print("Freeing original transaction dataframe...")

    del encoder
    del frame

    gc.collect()

    # ------------------------------------------------------------------
    # LOAD DISK-BACKED EMBEDDINGS
    # ------------------------------------------------------------------

    print()
    print("Opening disk-backed embeddings...")

    X_train = load_memmap(
        train_embedding_path
    )

    X_validation = load_memmap(
        validation_embedding_path
    )

    X_test = load_memmap(
        test_embedding_path
    )

    print(
        f"Train embeddings:      {X_train.shape}"
    )

    print(
        f"Validation embeddings: {X_validation.shape}"
    )

    print(
        f"Test embeddings:       {X_test.shape}"
    )

    # ------------------------------------------------------------------
    # LOGISTIC REGRESSION
    # ------------------------------------------------------------------

    y_train = y[train_index]
    y_validation = y[validation_index]
    y_test = y[test_index]

    print()
    print("=" * 70)
    print("Training MiniLM Logistic Regression fraud head")
    print("=" * 70)

    classifier = LogisticRegression(
        C=1.0,
        max_iter=1000,
        class_weight="balanced",
        random_state=SEED,
        solver="lbfgs",
    )

    classifier.fit(
        X_train,
        y_train,
    )

    print(
        "Fraud head training complete."
    )

    # ------------------------------------------------------------------
    # VALIDATION
    # ------------------------------------------------------------------

    print()
    print("Generating validation probabilities...")

    validation_probabilities = (
        classifier.predict_proba(
            X_validation
        )[:, 1]
    )

    validation_threshold = select_threshold(
        y_validation,
        validation_probabilities,
        metrics,
    )

    validation_report = evaluate_predictions(
        y_validation,
        validation_probabilities,
        validation_threshold,
        metrics,
    )

    validation_at_half = evaluate_predictions(
        y_validation,
        validation_probabilities,
        0.5,
        metrics,
    )

    print_report(
        "MiniLM Validation — selected threshold",
        validation_report,
    )

    print_report(
        "MiniLM Validation — threshold 0.5",
        validation_at_half,
    )

    print()
    print(
        f"Selected validation threshold: "
        f"{validation_threshold:.6f}"
    )

    # ------------------------------------------------------------------
    # TEST
    # ------------------------------------------------------------------

    print()
    print("=" * 70)
    print("FINAL UNTOUCHED TEST")
    print("=" * 70)

    print(
        "Generating test probabilities..."
    )

    test_probabilities = (
        classifier.predict_proba(
            X_test
        )[:, 1]
    )

    test_report = evaluate_predictions(
        y_test,
        test_probabilities,
        validation_threshold,
        metrics,
    )

    test_at_half = evaluate_predictions(
        y_test,
        test_probabilities,
        0.5,
        metrics,
    )

    print_report(
        "MiniLM FINAL TEST — validation threshold",
        test_report,
    )

    print_report(
        "MiniLM FINAL TEST — threshold 0.5",
        test_at_half,
    )

    # ------------------------------------------------------------------
    # SAVE ARTIFACT
    # ------------------------------------------------------------------

    model_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    artifact = {
        "artifact_type": (
            "ieee_cis_minilm_frozen_logistic_v1"
        ),

        "encoder_name": ENCODER_NAME,

        "embedding_dimension": 384,

        "encoder_frozen": True,

        "classifier": classifier,

        "threshold": float(
            validation_threshold
        ),

        "text_features": [
            "TransactionAmt",
            "ProductCD",
            "card4",
            "card6",
            "P_emaildomain",
            "R_emaildomain",
            "Transaction_hour",
            "Transaction_day",
            "Transaction_week",
            "TransactionAmt_log1p",
        ],

        "split": {
            "method": (
                "chronological_by_TransactionDT"
            ),
            "train": 0.70,
            "validation": 0.15,
            "test": 0.15,
            "seed": SEED,
        },

        "embedding": {
            "dimension": 384,
            "batch_size": batch_size,
            "normalize_embeddings": True,
            "dtype": "float32",
        },

        "cache": {
            "train": str(
                train_embedding_path
            ),
            "validation": str(
                validation_embedding_path
            ),
            "test": str(
                test_embedding_path
            ),
        },

        "metrics": {
            "validation": validation_report,
            "validation_at_0_5": validation_at_half,
            "test": test_report,
            "test_at_0_5": test_at_half,
        },
    }

    joblib.dump(
        artifact,
        model_path,
        compress=3,
    )

    print()
    print("=" * 70)
    print("COMPLETE")
    print("=" * 70)

    print()
    print("Saved MiniLM encoder artifact:")
    print(model_path)

    print()
    print("Embedding cache:")
    print(cache_dir)

    print()
    print(
        "IMPORTANT: The test threshold was selected "
        "from validation only."
    )

    print(
        "The untouched test set was evaluated once."
    )


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Train the memory-optimized "
            "Fraud.ai IEEE-CIS MiniLM encoder."
        )
    )

    parser.add_argument(
        "--data-dir",
        type=Path,
        default=DEFAULT_DATA_DIR,
    )

    parser.add_argument(
        "--model-path",
        type=Path,
        default=DEFAULT_MODEL_PATH,
    )

    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=DEFAULT_CACHE_DIR,
    )

    parser.add_argument(
        "--batch-size",
        type=int,
        default=BATCH_SIZE,
        choices=[16, 32, 64, 128],
    )

    args = parser.parse_args()

    train(
        data_dir=args.data_dir,
        model_path=args.model_path,
        cache_dir=args.cache_dir,
        batch_size=args.batch_size,
    )


if __name__ == "__main__":
    main()