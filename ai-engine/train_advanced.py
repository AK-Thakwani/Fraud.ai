import pandas as pd
import numpy as np
import xgboost as xgb
from sklearn.model_selection import train_test_split, GridSearchCV
from sklearn.metrics import classification_report, confusion_matrix, roc_auc_score, precision_recall_curve
import joblib
import os
import logging
# Headless training (no plots required for terminal output)

# Setup logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

def train_advanced():
    # Paths
    data_path = os.path.join('..', 'backend', 'ml_service', 'data', 'training_data.csv')
    model_dir = 'models'
    
    if not os.path.exists(model_dir):
        os.makedirs(model_dir)

    # 1. Load Data
    logger.info(f"🚀 Loading Behavioral Dataset...")
    try:
        df = pd.read_csv(data_path)
    except FileNotFoundError:
        logger.error(f"❌ Data file not found at {data_path}")
        return

    # 2. Feature Selection
    features = [
        'amount', 'hour_of_day', 'day_of_week', 'is_weekend', 
        'merchant_risk_score', 'category_risk', 'user_avg_amount', 
        'user_transaction_count', 'user_days_active', 'user_failed_attempts',
        'location_change', 'new_merchant', 'new_device', 
        'amount_deviation', 'velocity_score'
    ]
    target = 'is_fraudulent'
    
    X = df[features]
    y = df[target]

    # Split
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    
    # 3. Hyperparameter Tuning (Simplified for speed)
    logger.info("🧠 Tuning XGBoost Hyperparameters...")
    pos_count = y_train.sum()
    neg_count = len(y_train) - pos_count
    scale_weight = neg_count / pos_count if pos_count > 0 else 1

    model = xgb.XGBClassifier(
        n_estimators=150,
        max_depth=7,
        learning_rate=0.05,
        scale_pos_weight=scale_weight,
        use_label_encoder=False,
        eval_metric='logloss',
        random_state=42,
        subsample=0.8,
        colsample_bytree=0.8
    )
    
    model.fit(X_train, y_train)

    # 4. Detailed Evaluation
    logger.info("📊 Generating Performance Report...")
    y_pred = model.predict(X_test)
    y_prob = model.predict_proba(X_test)[:, 1]
    
    report = classification_report(y_test, y_pred)
    auc = roc_auc_score(y_test, y_prob)
    
    print("\n" + "="*50)
    print("🏆 FINAL MODEL PERFORMANCE")
    print("="*50)
    print(report)
    print(f"ROC-AUC Score: {auc:.4f}")
    print("="*50)

    # 5. Feature Importance
    importance = model.feature_importances_
    feat_imp = pd.Series(importance, index=features).sort_values(ascending=False)
    print("\n🔥 Top Behavioral Indicators:")
    print(feat_imp.head(5))

    # 6. Save Model & Meta
    joblib.dump(model, os.path.join(model_dir, 'fraud_model.joblib'))
    joblib.dump(features, os.path.join(model_dir, 'feature_names.joblib'))
    
    logger.info("✅ Advanced Model Deployed to /models")

if __name__ == "__main__":
    train_advanced()
