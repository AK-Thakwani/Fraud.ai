from pathlib import Path
import hashlib
import sys
import tempfile
import unittest

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fraud_ml_core import FEATURE_NAMES
from model_artifacts import (
    METADATA_FILENAME,
    MODEL_FILENAME,
    export_native_fraud_model,
    load_native_fraud_model,
)


class ModelArtifactTests(unittest.TestCase):
    def test_native_export_preserves_probabilities_and_records_artifact_hash(self):
        frame = pd.DataFrame(
            np.arange(60, dtype=float).reshape(4, len(FEATURE_NAMES)),
            columns=FEATURE_NAMES,
        )
        labels = np.array([0, 1, 0, 1])
        model = xgb.XGBClassifier(
            n_estimators=2,
            max_depth=1,
            objective="binary:logistic",
            eval_metric="logloss",
            n_jobs=1,
        )
        model.fit(frame, labels)

        with tempfile.TemporaryDirectory() as model_dir:
            joblib.dump(model, Path(model_dir) / "fraud_model.joblib")
            metadata = export_native_fraud_model(model_dir)
            restored = load_native_fraud_model(model_dir)

            self.assertEqual(metadata["feature_names"], list(FEATURE_NAMES))
            self.assertEqual(metadata["class_labels"], [0, 1])
            self.assertEqual(len(metadata["sha256"]), 64)
            self.assertEqual(
                metadata["sha256"],
                hashlib.sha256((Path(model_dir) / MODEL_FILENAME).read_bytes()).hexdigest(),
            )
            np.testing.assert_array_equal(
                model.predict_proba(frame),
                restored.predict_proba(frame),
            )
            self.assertTrue((Path(model_dir) / MODEL_FILENAME).is_file())
            self.assertTrue((Path(model_dir) / METADATA_FILENAME).is_file())

    def test_native_export_rejects_modified_model_file(self):
        frame = pd.DataFrame(
            np.arange(60, dtype=float).reshape(4, len(FEATURE_NAMES)),
            columns=FEATURE_NAMES,
        )
        model = xgb.XGBClassifier(
            n_estimators=2,
            max_depth=1,
            objective="binary:logistic",
            eval_metric="logloss",
            n_jobs=1,
        )
        model.fit(frame, np.array([0, 1, 0, 1]))

        with tempfile.TemporaryDirectory() as model_dir:
            joblib.dump(model, Path(model_dir) / "fraud_model.joblib")
            export_native_fraud_model(model_dir)
            model_path = Path(model_dir) / MODEL_FILENAME
            model_path.write_bytes(model_path.read_bytes() + b"tampered")
            with self.assertRaisesRegex(ValueError, "hash"):
                load_native_fraud_model(model_dir)


if __name__ == "__main__":
    unittest.main()
