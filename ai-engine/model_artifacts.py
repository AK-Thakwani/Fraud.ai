"""Export and load portable fraud-model artifacts."""

import hashlib
import json
import os
import platform
import sys
import tempfile
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from scipy.sparse import csr_matrix

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
from fraud_ml_core import FEATURE_NAMES


MODEL_FILENAME = "fraud_model.json"
METADATA_FILENAME = "fraud_model.metadata.json"
LEGACY_MODEL_FILENAME = "fraud_model.joblib"
URL_FEATURE_NAMES = (
    "url_len", "@", "?", "-", "=", ".", "#", "%", "+", "$", "!", "*", ",",
    "digits", "letters", "Shortining_Service", "having_ip_address",
)


def _sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as artifact:
        for chunk in iter(lambda: artifact.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_native_fraud_model(model_dir):
    return load_native_xgboost_model(
        model_dir,
        "fraud_model",
        expected_feature_names=FEATURE_NAMES,
    )


def load_native_xgboost_model(
    model_dir,
    model_stem,
    expected_feature_names=None,
    expected_feature_count=None,
    expected_class_labels=(0, 1),
):
    model_path = Path(model_dir) / f"{model_stem}.json"
    metadata_path = Path(model_dir) / f"{model_stem}.metadata.json"
    if not model_path.is_file() or not metadata_path.is_file():
        raise FileNotFoundError(f"Native {model_stem} model or its metadata is missing.")

    with metadata_path.open(encoding="utf-8") as metadata_file:
        metadata = json.load(metadata_file)
    if metadata.get("sha256") != _sha256(model_path):
        raise ValueError(f"Native {model_stem} model hash does not match its metadata.")
    if metadata.get("class_labels") != list(expected_class_labels):
        raise ValueError(f"Native {model_stem} class metadata is incompatible.")
    expected_count = (
        len(expected_feature_names)
        if expected_feature_names is not None
        else expected_feature_count
    )
    if metadata.get("n_features") != expected_count:
        raise ValueError(f"Native {model_stem} feature count metadata is incompatible.")
    if expected_feature_names is not None:
        if metadata.get("feature_names") != list(expected_feature_names):
            raise ValueError(f"Native {model_stem} feature metadata is incompatible.")

    model = xgb.XGBClassifier()
    model.load_model(model_path)
    if list(model.classes_) != list(expected_class_labels):
        raise ValueError(f"Native {model_stem} model classes are incompatible.")
    if expected_feature_names is not None:
        if model.n_features_in_ != len(expected_feature_names):
            raise ValueError(f"Native {model_stem} model feature count is incompatible.")
        if list(getattr(model, "feature_names_in_", [])) != list(expected_feature_names):
            raise ValueError(f"Native {model_stem} model feature order is incompatible.")
    elif model.n_features_in_ != expected_feature_count:
        raise ValueError(f"Native {model_stem} model feature count is incompatible.")
    return model


def export_native_fraud_model(model_dir):
    return export_native_xgboost_model(
        model_dir,
        "fraud_model",
        expected_feature_names=FEATURE_NAMES,
    )


def export_native_xgboost_model(
    model_dir,
    model_stem,
    expected_feature_names=None,
    expected_class_labels=(0, 1),
):
    model_dir = Path(model_dir)
    source_path = model_dir / f"{model_stem}.joblib"
    model = joblib.load(source_path)
    model_feature_names = list(getattr(model, "feature_names_in_", [])) or None
    feature_count = getattr(model, "n_features_in_", None)
    if (
        not isinstance(model, xgb.XGBClassifier)
        or list(model.classes_) != list(expected_class_labels)
    ):
        raise ValueError(f"Legacy {model_stem} model does not match the classifier contract.")
    if not isinstance(feature_count, int) or feature_count < 1:
        raise ValueError(f"Legacy {model_stem} model has invalid feature metadata.")
    if expected_feature_names is not None:
        if model_feature_names != list(expected_feature_names):
            raise ValueError(f"Legacy {model_stem} model feature order is incompatible.")
        if feature_count != len(expected_feature_names):
            raise ValueError(f"Legacy {model_stem} model feature count is incompatible.")

    model_path = model_dir / f"{model_stem}.json"
    metadata_path = model_dir / f"{model_stem}.metadata.json"
    descriptor, temporary_model = tempfile.mkstemp(
        prefix=f".{model_stem}.", suffix=".json", dir=model_dir
    )
    os.close(descriptor)
    try:
        model.save_model(temporary_model)
        restored = xgb.XGBClassifier()
        restored.load_model(temporary_model)

        if model_feature_names:
            validation_frame = pd.DataFrame(
                np.zeros((1, feature_count)), columns=model_feature_names
            )
        else:
            validation_frame = csr_matrix((1, feature_count), dtype=np.float32)
        if not np.allclose(
            model.predict_proba(validation_frame),
            restored.predict_proba(validation_frame),
            rtol=0,
            atol=0,
        ):
            raise ValueError(f"Native export changed {model_stem} model predictions.")

        metadata = {
            "sha256": _sha256(temporary_model),
            "source_sha256": _sha256(source_path),
            "source_training_runtime": "unknown; legacy artifact contains no provenance",
            "n_features": feature_count,
            "feature_names": model_feature_names,
            "class_labels": [int(label) for label in restored.classes_],
            "exported_with": {
                "python": platform.python_version(),
                "xgboost": xgb.__version__,
            },
        }
        os.replace(temporary_model, model_path)
        temporary_metadata = metadata_path.with_suffix(metadata_path.suffix + ".tmp")
        try:
            with temporary_metadata.open("w", encoding="utf-8", newline="\n") as output:
                json.dump(metadata, output, indent=2, sort_keys=True)
                output.write("\n")
            os.replace(temporary_metadata, metadata_path)
        finally:
            if temporary_metadata.exists():
                temporary_metadata.unlink()
    finally:
        if os.path.exists(temporary_model):
            os.unlink(temporary_model)

    return metadata
