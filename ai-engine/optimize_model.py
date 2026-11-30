import pandas as pd
import numpy as np
import xgboost as xgb
import optuna
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, roc_auc_score
import joblib
import os
import logging
import warnings

# Suppress warnings
warnings.filterwarnings('ignore')

# Setup logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

def optimize_model():
    # Paths
    data_path = os.path.join('..', 'backend', 'ml_service', 'data', 'training_data.csv')
    model_dir = 'models'
    
    if not os.path.exists(model_dir):
        os.makedirs(model_dir)

    # 1. Load Data
    logger.info(f"Loading Dataset for Optimization...")
    try:
        df = pd.read_csv(data_path)
    except FileNotFoundError:
        logger.error(f"Data file not found at {data_path}. Ensure it exists.")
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
    
    pos_count = y_train.sum()
    neg_count = len(y_train) - pos_count
    scale_weight = neg_count / pos_count if pos_count > 0 else 1

    # 3. Optuna Objective Function
    def objective(trial):
        param = {
            'n_estimators': trial.suggest_int('n_estimators', 50, 300),
            'max_depth': trial.suggest_int('max_depth', 3, 10),
            'learning_rate': trial.suggest_float('learning_rate', 0.01, 0.3, log=True),
            'subsample': trial.suggest_float('subsample', 0.5, 1.0),
            'colsample_bytree': trial.suggest_float('colsample_bytree', 0.5, 1.0),
            'gamma': trial.suggest_float('gamma', 0, 5),
            'reg_alpha': trial.suggest_float('reg_alpha', 0, 5),
            'reg_lambda': trial.suggest_float('reg_lambda', 0, 5),
            'scale_pos_weight': scale_weight,
            'eval_metric': 'logloss',
            'random_state': 42
        }
        
        # Train model
        model = xgb.XGBClassifier(**param)
        model.fit(X_train, y_train)
        
        # Evaluate on test set
        y_prob = model.predict_proba(X_test)[:, 1]
        auc = roc_auc_score(y_test, y_prob)
        return auc

    # 4. Run Optuna Study
    logger.info("Starting Optuna Hyperparameter Optimization (50 Trials)...")
    optuna.logging.set_verbosity(optuna.logging.WARNING) # Suppress spam
    study = optuna.create_study(direction='maximize')
    study.optimize(objective, n_trials=50, show_progress_bar=True)

    # 5. Best Parameters
    print("\n" + "="*50)
    print("OPTIMIZATION COMPLETE")
    print("="*50)
    print(f"Best ROC-AUC Score: {study.best_value:.4f}")
    print("Best Parameters:")
    for key, value in study.best_params.items():
        print(f"  {key}: {value}")
    
    # 6. Train Final Best Model
    logger.info("Training Final Model with Best Parameters...")
    best_params = study.best_params
    best_params['scale_pos_weight'] = scale_weight
    best_params['eval_metric'] = 'logloss'
    best_params['random_state'] = 42

    final_model = xgb.XGBClassifier(**best_params)
    final_model.fit(X_train, y_train)
    
    y_pred = final_model.predict(X_test)
    report = classification_report(y_test, y_pred)
    print("\nFINAL MODEL PERFORMANCE")
    print(report)

    # 7. Save Model
    optimized_model_path = os.path.join(model_dir, 'optimized_fraud_model.joblib')
    joblib.dump(final_model, optimized_model_path)
    joblib.dump(features, os.path.join(model_dir, 'feature_names.joblib'))
    
    logger.info(f"Optimized Model Saved to {optimized_model_path}")

if __name__ == "__main__":
    optimize_model()
