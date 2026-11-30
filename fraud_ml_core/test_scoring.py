"""Unit tests for the shared fraud_ml_core library."""

import unittest
import numpy as np

from fraud_ml_core import (
    BLOCK_THRESHOLD,
    FEATURE_NAMES,
    ISO_WEIGHT,
    REVIEW_THRESHOLD,
    XGB_WEIGHT,
    compute_ensemble_score,
    extract_transaction_features,
    iso_score_range_from_samples,
    normalize_iso_score,
    recommendation_for,
)


class FraudMlCoreTests(unittest.TestCase):
    def test_contract_constants(self):
        self.assertEqual(len(FEATURE_NAMES), 15)
        self.assertEqual(REVIEW_THRESHOLD, 0.5)
        self.assertEqual(BLOCK_THRESHOLD, 0.7)
        self.assertAlmostEqual(XGB_WEIGHT + ISO_WEIGHT, 1.0)

    def test_recommendation_boundaries(self):
        self.assertEqual(recommendation_for(0.49), "APPROVE")
        self.assertEqual(recommendation_for(0.50), "REVIEW")
        self.assertEqual(recommendation_for(0.699), "REVIEW")
        self.assertEqual(recommendation_for(0.70), "BLOCK")

    def test_iso_normalization(self):
        score_range = iso_score_range_from_samples([-0.8, -0.4, -0.2])
        self.assertEqual(score_range, {"min": -0.8, "max": -0.2})
        # Lowest score_samples (most anomalous) maps to 1.0; highest maps to 0.0
        self.assertAlmostEqual(float(normalize_iso_score(-0.8, score_range)), 1.0)
        self.assertAlmostEqual(float(normalize_iso_score(-0.2, score_range)), 0.0)
        self.assertAlmostEqual(float(normalize_iso_score(-1.5, score_range)), 1.0)
        self.assertAlmostEqual(float(normalize_iso_score(0.5, score_range)), 0.0)

    def test_compute_ensemble_score_clamped(self):
        self.assertAlmostEqual(float(compute_ensemble_score(0.8, 0.5)), 0.71)
        self.assertEqual(float(compute_ensemble_score(1.5, 1.5)), 1.0)
        self.assertEqual(float(compute_ensemble_score(-0.2, 0.0)), 0.0)

    def test_extract_transaction_features_scales(self):
        payload = {
            "amount": 1200,
            "user_avg_amount": 100,
            "day_of_week": 6,
            "hour_of_day": 2,
            "is_new_merchant": True,
            "is_new_device": True,
        }
        f_06 = extract_transaction_features(payload, day_of_week_scale="0_6")
        self.assertEqual(f_06["day_of_week"], 6)
        self.assertEqual(f_06["is_weekend"], 1)
        self.assertEqual(f_06["amount"], 1200.0)
        self.assertEqual(f_06["new_merchant"], 1)
        self.assertEqual(f_06["new_device"], 1)

        f_01 = extract_transaction_features(
            payload, day_of_week_scale="0_1", cap_amount=500.0, cap_deviation=30.0, deviation_mode="abs_diff"
        )
        self.assertAlmostEqual(f_01["day_of_week"], 6.0 / 7.0)
        self.assertEqual(f_01["amount"], 500.0)
        self.assertAlmostEqual(f_01["amount_deviation"], 11.0)


if __name__ == "__main__":
    unittest.main()
