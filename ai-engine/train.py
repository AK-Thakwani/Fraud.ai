import pandas as pd
import numpy as np
import xgboost as xgb
from sklearn.ensemble import IsolationForest
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    accuracy_score, average_precision_score, classification_report, f1_score,
    precision_recall_curve, precision_score, recall_score, roc_auc_score
)
import joblib
import os
import sys
import logging

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)
from fraud_ml_core import (  # noqa: E402
    BLOCK_THRESHOLD,
    FEATURE_NAMES as FEATURES,
    REVIEW_THRESHOLD,
    iso_score_range_from_samples,
    normalize_iso_score,
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# 1 means a larger value may only raise the fraud score.
# -1 means a larger value may only lower it.
# The training file encodes location_change and failed logins poorly, so the
# constraint stops the model from learning the backwards relationship.
MONOTONE = (1, 0, 0, 0, 1, 1, 0, 0, -1, 1, 1, 1, 1, 1, 1)


def align_serving_units(df):
    """Match the units the API sends. Older extracts stored weekday as a 0-1 fraction."""
    if float(df['day_of_week'].max()) <= 1.5:
        logger.info("Rescaling day_of_week from a 0-1 fraction to weekday numbers 0-6.")
        df = df.copy()
        df['day_of_week'] = (df['day_of_week'] * 6).round().clip(0, 6)
    return df


def choose_block_threshold(y_true, probabilities):
    precision, recall, thresholds = precision_recall_curve(y_true, probabilities)
    f1 = (2 * precision[:-1] * recall[:-1]) / (precision[:-1] + recall[:-1] + 1e-12)
    precise = np.where(precision[:-1] >= 0.20)[0]
    index = int(precise[np.argmax(f1[precise])]) if len(precise) else int(np.argmax(f1))
    return float(thresholds[index])


def train_model():
    data_path = os.path.join('..', 'backend', 'ml_service', 'data', 'training_data.csv')
    model_dir = 'models'
    os.makedirs(model_dir, exist_ok=True)

    logger.info(f"Loading data from {data_path}...")
    try:
        df = pd.read_csv(data_path)
    except FileNotFoundError:
        logger.error(f"Data file not found at {data_path}")
        return

    df = align_serving_units(df)
    missing = set(FEATURES + ['is_fraudulent']) - set(df.columns)
    if missing:
        raise ValueError(f"Training data is missing required columns: {sorted(missing)}")

    X = df[FEATURES].apply(pd.to_numeric, errors='raise')
    y = df['is_fraudulent'].astype(int)
    if y.nunique() != 2:
        raise ValueError("is_fraudulent must contain both fraud and non-fraud labels.")

    X_train, X_temp, y_train, y_temp = train_test_split(
        X, y, test_size=0.30, random_state=42, stratify=y
    )
    X_val, X_test, y_val, y_test = train_test_split(
        X_temp, y_temp, test_size=0.50, random_state=42, stratify=y_temp
    )
    logger.info(f"Split sizes: train={len(X_train)} validation={len(X_val)} test={len(X_test)}")

    pos_count = int(y_train.sum())
    scale_weight = (len(y_train) - pos_count) / pos_count if pos_count else 1.0

    xgb_model = xgb.XGBClassifier(
        n_estimators=200,
        max_depth=4,
        learning_rate=0.08,
        min_child_weight=5,
        subsample=0.8,
        colsample_bytree=0.8,
        scale_pos_weight=scale_weight,
        eval_metric='aucpr',
        early_stopping_rounds=25,
        monotone_constraints=MONOTONE,
        random_state=42,
        n_jobs=-1,
    )
    xgb_model.fit(X_train, y_train, eval_set=[(X_val, y_val)], verbose=False)

    iso_forest = IsolationForest(
        n_estimators=100,
        max_samples=256,
        contamination=max(min(float(y_train.mean()), 0.5), 0.01),
        random_state=42,
        n_jobs=-1,
    )
    iso_forest.fit(X_train[y_train == 0])
    iso_train_scores = iso_forest.score_samples(X_train)
    iso_score_range = iso_score_range_from_samples(iso_train_scores)

    def as_fraud_probability(raw_scores):
        return normalize_iso_score(raw_scores, iso_score_range)

    xgb_val = xgb_model.predict_proba(X_val)[:, 1]
    iso_val = as_fraud_probability(iso_forest.score_samples(X_val))
    weights = np.linspace(0.0, 1.0, 51)
    xgb_weight = float(max(
        weights,
        key=lambda weight: roc_auc_score(y_val, (weight * xgb_val) + ((1 - weight) * iso_val))
    ))
    iso_weight = float(1 - xgb_weight)
    val_prob = (xgb_weight * xgb_val) + (iso_weight * iso_val)

    block_threshold = choose_block_threshold(y_val, val_prob)
    review_threshold = float(min(np.quantile(val_prob[y_val.to_numpy() == 0], 0.85), block_threshold))
    if review_threshold >= block_threshold:
        review_threshold = float(block_threshold * 0.85)

    xgb_test = xgb_model.predict_proba(X_test)[:, 1]
    iso_test = as_fraud_probability(iso_forest.score_samples(X_test))
    test_prob = (xgb_weight * xgb_test) + (iso_weight * iso_test)
    test_pred = (test_prob >= block_threshold).astype(int)

    importances = {
        feature: float(importance)
        for feature, importance in zip(FEATURES, xgb_model.feature_importances_)
    }
    serving_adjustments = {}
    if X_train['user_failed_attempts'].nunique() < 2:
        serving_adjustments['user_failed_attempts'] = {"per_event": 0.08, "cap": 0.24}
    if importances.get('location_change', 0.0) < 0.02:
        serving_adjustments['location_change'] = {"when_true": 0.12}

    logger.info(
        "Validation XGBoost AUC %.4f | Isolation Forest AUC %.4f | blend %.2f/%.2f AUC %.4f",
        roc_auc_score(y_val, xgb_val),
        roc_auc_score(y_val, iso_val),
        xgb_weight,
        iso_weight,
        roc_auc_score(y_val, val_prob),
    )
    logger.info("\n--- Held-out test ---\n%s", classification_report(y_test, test_pred, zero_division=0))
    logger.info(
        "Test ROC-AUC %.4f | PR-AUC %.4f | block %.4f | review %.4f",
        roc_auc_score(y_test, test_prob),
        average_precision_score(y_test, test_prob),
        block_threshold,
        review_threshold,
    )

    feature_limits = {
        feature: {"min": float(X_train[feature].min()), "max": float(X_train[feature].max())}
        for feature in FEATURES
    }
    eval_metrics = {
        "model_version": "xgboost+isolation_forest-v2",
        "xgboost_auc": float(roc_auc_score(y_test, xgb_test)),
        "isolation_forest_auc": float(roc_auc_score(y_test, iso_test)),
        "ensemble_auc": float(roc_auc_score(y_test, test_prob)),
        "average_precision": float(average_precision_score(y_test, test_prob)),
        "ensemble_weights": {"xgboost": xgb_weight, "isolation_forest": iso_weight},
        "decision_thresholds": {"review": REVIEW_THRESHOLD, "block": BLOCK_THRESHOLD},
        "dynamic_thresholds": {"review": review_threshold, "block": block_threshold},
        "ensemble": {
            "accuracy": float(accuracy_score(y_test, test_pred)),
            "precision": float(precision_score(y_test, test_pred, zero_division=0)),
            "recall": float(recall_score(y_test, test_pred, zero_division=0)),
            "f1_score": float(f1_score(y_test, test_pred, zero_division=0)),
        },
        "feature_importance": importances,
        "feature_limits": feature_limits,
        "serving_adjustments": serving_adjustments,
        "monotone_constraints": list(MONOTONE),
        "best_iteration": int(getattr(xgb_model, "best_iteration", 0) or 0),
        "test_set_size": int(len(X_test)),
        "validation_set_size": int(len(X_val)),
        "training_samples": int(len(X_train)),
        "trained_at": pd.Timestamp.now().isoformat(),
    }

    joblib.dump(xgb_model, os.path.join(model_dir, 'fraud_model.joblib'))
    joblib.dump(iso_forest, os.path.join(model_dir, 'isolation_forest.joblib'))
    joblib.dump(iso_score_range, os.path.join(model_dir, 'iso_score_range.joblib'))
    joblib.dump(FEATURES, os.path.join(model_dir, 'feature_names.joblib'))
    joblib.dump(eval_metrics, os.path.join(model_dir, 'eval_metrics.joblib'))
    logger.info("Saved retrained fraud model. Adjustments: %s", serving_adjustments)


if __name__ == "__main__":
    train_model()
