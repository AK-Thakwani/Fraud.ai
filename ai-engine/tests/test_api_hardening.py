from pathlib import Path
import os
import sys
import unittest
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import api
from fraud_ml_core import FEATURE_NAMES


class FakeBooster:
    def predict(self, _matrix, pred_contribs=False):
        self.pred_contribs = pred_contribs
        return np.array([[0.5] * len(FEATURE_NAMES) + [0.2]])


class FakeFraudModel:
    classes_ = np.array([0, 1])

    def predict_proba(self, _frame):
        return np.array([[0.8, 0.2]])

    def get_booster(self):
        return FakeBooster()


class FakeIsolationForest:
    def score_samples(self, _frame):
        return np.array([0.0])


class FakeUrlModel:
    classes_ = np.array([0, 1, 2, 3])

    def predict_proba(self, _frame):
        return np.array([[0.1, 0.2, 0.6, 0.1]])


class WrongOrderUrlModel(FakeUrlModel):
    feature_names_in_ = np.array(["@", "url_len"])


class ApiHardeningTests(unittest.TestCase):
    def test_scoring_factors_are_explicitly_xgboost_log_odds_and_use_clipped_values(self):
        metrics = {
            "ensemble_weights": {"xgboost": 0.8, "isolation_forest": 0.2},
            "feature_limits": {"amount": {"min": 0, "max": 100}},
            "serving_adjustments": {
                "location_change": {"when_true": 0.12},
                "user_failed_attempts": {"per_event": 0.01, "cap": 0.05},
            },
            "model_version": "test-version",
        }
        with patch.multiple(
            api,
            MODEL=FakeFraudModel(),
            FEATURE_NAMES=FEATURE_NAMES,
            ISO_FOREST=FakeIsolationForest(),
            ISO_SCORE_RANGE={"min": 0.0, "max": 1.0},
            EVAL_METRICS=metrics,
        ), patch.dict(os.environ, {"USE_DYNAMIC_THRESHOLDS": ""}):
            result = api.score_transactions([{
                "amount": 1000,
                "user_avg_amount": 200,
                "location_change": True,
            }])[0]

        amount_factor = next(factor for factor in result["riskFactors"] if factor["feature"] == "Transaction Amount")
        self.assertEqual(amount_factor["value"], 100)
        self.assertEqual(amount_factor["impactUnit"], "log_odds")
        self.assertEqual(amount_factor["source"], "xgboost_tree_shap")
        self.assertEqual(result["riskFactorSemantics"]["scope"], "xgboost_component_only")
        self.assertAlmostEqual(result["servingAdjustments"]["probabilityDelta"], 0.12)

    def test_known_brand_host_does_not_override_model_phishing_prediction(self):
        client = api.app.test_client()
        with patch.object(api, "URL_MODEL", FakeUrlModel()):
            response = client.post("/scan-url", json={"url": "https://paypal.com"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["category"], "phishing")
        self.assertEqual(response.json["recommendation"], "PHISHING")
        self.assertEqual(response.json["riskScore"], 0.9)

    def test_url_model_with_incompatible_feature_order_is_not_ready(self):
        with patch.object(api, "URL_MODEL", WrongOrderUrlModel()):
            self.assertFalse(api.url_model_ready())

    def test_dynamic_thresholds_fail_closed_when_training_metadata_is_missing(self):
        with patch.multiple(
            api,
            MODEL=FakeFraudModel(),
            FEATURE_NAMES=FEATURE_NAMES,
            EVAL_METRICS={
                "ensemble_weights": {"xgboost": 1.0, "isolation_forest": 0.0},
                "decision_thresholds": {"review": 0.5, "block": 0.7},
            },
            ISO_FOREST=None,
        ), patch.dict(os.environ, {"USE_DYNAMIC_THRESHOLDS": "true"}):
            self.assertIn(
                "Dynamic thresholds are enabled",
                api.require_scoring_artifacts(),
            )

    def test_invalid_payloads_are_client_errors(self):
        client = api.app.test_client()
        response = client.post("/score", json=["not", "an", "object"])
        self.assertEqual(response.status_code, 400)
        self.assertEqual(client.post("/scan-url", json={"url": 42}).status_code, 400)
        self.assertEqual(client.post("/scan-message", json={"message": None}).status_code, 400)
        self.assertEqual(
            client.post("/score/batch", json={"transactions": [{}] * 101}).status_code,
            400,
        )

    def test_internal_key_is_required_when_configured_but_health_is_public(self):
        client = api.app.test_client()
        with patch.dict(os.environ, {"INTERNAL_API_KEY": "test-secret"}):
            self.assertEqual(client.post("/score", json={}).status_code, 401)
            self.assertIn(client.get("/health").status_code, (200, 503))

    def test_health_is_not_ready_when_transaction_model_is_missing(self):
        client = api.app.test_client()
        with patch.multiple(
            api,
            MODEL=None,
            FEATURE_NAMES=None,
            EVAL_METRICS=None,
            URL_MODEL=None,
            MESSAGE_MODEL=None,
            TFIDF_VECTORIZER=None,
        ):
            response = client.get("/health")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json["status"], "not_ready")
        self.assertFalse(response.json["ready"])


if __name__ == "__main__":
    unittest.main()
