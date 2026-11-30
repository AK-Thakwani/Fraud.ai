"""
train_benchmark.py

Independent validation of the XGBoost + Isolation Forest ensemble approach
against a real, balanced, publicly-available benchmark dataset
(Credit Card Fraud Detection Dataset 2023 - Kaggle, mlg-ulb-style PCA features).

WHY THIS SCRIPT EXISTS (separate from train.py):
- train.py trains the PRODUCTION model on our own interpretable behavioral
  features (amount, hour_of_day, merchant_risk_score, etc.) — this is what
  api.py actually loads and serves via SHAP explanations to end users.
- This script does NOT replace that. It answers a different question:
  "does our XGBoost + Isolation Forest ensemble architecture generalize to
  a real, independently-labeled, balanced dataset, or does it only work on
  our own engineered features?" That's a legitimate, citable validation
  result for a research report / FYP defense — it is not a production model.

Dataset: 568,630 real European cardholder transactions (2023), perfectly
balanced (50% fraud / 50% non-fraud), features V1-V28 are already
PCA-anonymized (no raw account/location/balance data -> minimal leakage
risk). Source: Kaggle, nelgiriyewithana/credit-card-fraud-detection-dataset-2023.
"""

import pandas as pd
import numpy as np
import xgboost as xgb
from sklearn.ensemble import IsolationForest
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, roc_auc_score
import joblib
import os
import logging

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


def train_benchmark():
    data_path = os.path.join('data', 'creditcard_2023.csv')
    model_dir = 'models_benchmark'  # separate folder — never touches the production models/ dir

    if not os.path.exists(model_dir):
        os.makedirs(model_dir)

    # 1. Load Data
    logger.info(f"Loading benchmark dataset from {data_path}...")
    try:
        df = pd.read_csv(data_path)
    except FileNotFoundError:
        logger.error(f"Benchmark data file not found at {data_path}")
        return

    logger.info(f"Loaded {len(df)} rows. Class balance:\n{df['Class'].value_counts(normalize=True)}")

    # 2. Feature Selection
    # 'id' is a row identifier only — dropping it to avoid any leakage risk
    # (a monotonically increasing id could otherwise let the model "cheat"
    # by learning row order rather than genuine fraud signal).
    features = [c for c in df.columns if c not in ('id', 'Class')]
    target = 'Class'

    X = df[features]
    y = df[target]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    logger.info(f"Training set size: {len(X_train)}")
    logger.info(f"Test set size: {len(X_test)}")

    # 3. Train XGBoost
    # NOTE: this dataset is balanced (50/50), so unlike train.py we do NOT
    # need scale_pos_weight to compensate for class imbalance.
    logger.info("Training XGBoost Classifier (benchmark)...")
    xgb_model = xgb.XGBClassifier(
        n_estimators=100,
        max_depth=6,
        learning_rate=0.1,
        eval_metric='logloss',
        random_state=42
    )
    xgb_model.fit(X_train, y_train)

    # 4. Train Isolation Forest (same anomaly-detection role as train.py:
    # fit only on the "normal" class, then evaluate how well it separates
    # anomalies from normal transactions in the held-out test set)
    logger.info("Training Isolation Forest (benchmark)...")
    X_train_normal = X_train[y_train == 0]

    iso_forest = IsolationForest(
        n_estimators=100,
        contamination=0.5,  # dataset is exactly 50/50, so this matches the true rate
        random_state=42,
        n_jobs=-1
    )
    iso_forest.fit(X_train_normal)

    # 5. Evaluate
    logger.info("Evaluating models...")

    xgb_pred = xgb_model.predict(X_test)
    xgb_prob = xgb_model.predict_proba(X_test)[:, 1]

    print("\n" + "=" * 60)
    print("BENCHMARK RESULTS — Credit Card Fraud Detection Dataset 2023")
    print("(real, balanced, independently-labeled — NOT our production data)")
    print("=" * 60)
    print("\n--- XGBoost (standalone) ---")
    print(classification_report(y_test, xgb_pred))
    xgb_auc = roc_auc_score(y_test, xgb_prob)
    print(f"XGBoost ROC-AUC: {xgb_auc:.4f}")

    iso_raw_scores = iso_forest.score_samples(X_test)
    iso_prob = 1 - (iso_raw_scores - iso_raw_scores.min()) / (iso_raw_scores.max() - iso_raw_scores.min() + 1e-9)
    iso_pred = (iso_forest.predict(X_test) == -1).astype(int)

    print("\n--- Isolation Forest (standalone) ---")
    print(classification_report(y_test, iso_pred))
    iso_auc = roc_auc_score(y_test, iso_prob)
    print(f"Isolation Forest ROC-AUC: {iso_auc:.4f}")

    XGB_WEIGHT, ISO_WEIGHT = 0.7, 0.3
    ensemble_prob = (XGB_WEIGHT * xgb_prob) + (ISO_WEIGHT * iso_prob)
    ensemble_pred = (ensemble_prob > 0.5).astype(int)

    print("\n--- Ensemble (XGBoost 70% + Isolation Forest 30%) ---")
    print(classification_report(y_test, ensemble_pred))
    ensemble_auc = roc_auc_score(y_test, ensemble_prob)
    print(f"Ensemble ROC-AUC: {ensemble_auc:.4f}")
    print("=" * 60)

    # 6. Feature importance (will show as V1, V2, ... — these are
    # anonymized and have no real-world meaning, unlike the production
    # model's interpretable feature importances)
    importance = xgb_model.feature_importances_
    feat_imp = pd.Series(importance, index=features).sort_values(ascending=False)
    print("\nTop contributing (anonymized) features:")
    print(feat_imp.head(5))

    # 7. Save benchmark artifacts (kept fully separate from production models/)
    joblib.dump(xgb_model, os.path.join(model_dir, 'benchmark_xgb_model.joblib'))
    joblib.dump(iso_forest, os.path.join(model_dir, 'benchmark_isolation_forest.joblib'))

    benchmark_metrics = {
        "dataset": "Credit Card Fraud Detection Dataset 2023 (Kaggle)",
        "dataset_type": "real, balanced, PCA-anonymized",
        "rows": int(len(df)),
        "class_balance": "50% / 50%",
        "xgboost_auc": float(xgb_auc),
        "isolation_forest_auc": float(iso_auc),
        "ensemble_auc": float(ensemble_auc),
        "ensemble_weights": {"xgboost": XGB_WEIGHT, "isolation_forest": ISO_WEIGHT},
        "test_set_size": int(len(X_test)),
        "purpose": "Independent generalization check — NOT the production model"
    }
    joblib.dump(benchmark_metrics, os.path.join(model_dir, 'benchmark_metrics.joblib'))

    logger.info("✅ Benchmark validation complete. Results saved to models_benchmark/")
    logger.info("   (Production models/ directory untouched.)")


if __name__ == "__main__":
    train_benchmark()