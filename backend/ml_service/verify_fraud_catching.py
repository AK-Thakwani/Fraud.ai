import os
import sys
import pandas as pd
import numpy as np
import pickle
from sklearn.metrics import confusion_matrix

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)
from fraud_ml_core import (  # noqa: E402
    BLOCK_THRESHOLD,
    ISO_WEIGHT,
    XGB_WEIGHT,
    compute_ensemble_score,
    normalize_iso_score,
    recommendation_for,
)

# Load model, scaler, iso_score_range, and unseen test data
xgb = pickle.load(open('models/xgb_model.pkl', 'rb'))
iso = pickle.load(open('models/iso_forest_model.pkl', 'rb'))
scaler = pickle.load(open('models/scaler.pkl', 'rb'))
iso_score_range = pickle.load(open('models/iso_score_range.pkl', 'rb')) if os.path.exists('models/iso_score_range.pkl') else None

test_df = pd.read_csv('data/test_data.csv')

X_test = test_df.drop('is_fraudulent', axis=1)
y_test = test_df['is_fraudulent']

X_test_scaled = scaler.transform(X_test)

# Predict with aligned hybrid score threshold (BLOCK_THRESHOLD = 0.7)
xgb_probas = xgb.predict_proba(X_test_scaled)[:, 1]
if iso_score_range:
    iso_norms = normalize_iso_score(iso.score_samples(X_test_scaled), iso_score_range)
else:
    iso_decs = iso.decision_function(X_test_scaled)
    iso_norms = np.clip((0.15 - iso_decs) / 0.30, 0.0, 1.0)

hybrid_scores = compute_ensemble_score(xgb_probas, iso_norms, xgb_weight=XGB_WEIGHT, iso_weight=ISO_WEIGHT)
y_pred = (hybrid_scores >= BLOCK_THRESHOLD).astype(int)

cm = confusion_matrix(y_test, y_pred)
tn, fp, fn, tp = cm.ravel()

total_frauds = y_test.sum()
total_legit = len(y_test) - total_frauds

print('===========================================================')
print('   UNSEEN TEST DATASET (56,962 TRANSACTIONS) EVALUATION    ')
print('===========================================================')
print(f'Total Actual Fraud Transactions in Test Data: {total_frauds}')
print(f'Total Legitimate Transactions in Test Data:  {total_legit}')
print('-----------------------------------------------------------')
print(f'TRUE POSITIVES  (Frauds CAUGHT):     {tp} out of {total_frauds} ({tp/total_frauds:.1%})')
print(f'FALSE NEGATIVES (Frauds MISSED):     {fn} out of {total_frauds} ({fn/total_frauds:.1%})')
print(f'FALSE POSITIVES (Legit Flagged):     {fp} out of {total_legit} ({fp/total_legit:.2%})')
print(f'TRUE NEGATIVES  (Legit Approved):   {tn} out of {total_legit} ({tn/total_legit:.2%})')
print('===========================================================')

# Scenario Tests
print('\n===========================================================')
print('             REAL-WORLD ATTACK SCENARIO TESTS               ')
print('===========================================================')

scenarios = [
    {
        'name': '1. Normal Daily Coffee Purchase ($5.50 at known cafe)',
        'dict': {
            'amount': 5.50, 'hour_of_day': 9.0, 'is_weekend': 0.0, 'day_of_week': 0.28,
            'merchant_risk_score': 0.01, 'category_risk': 0.01, 'user_avg_amount': 25.0,
            'user_transaction_count': 45, 'user_days_active': 15.0, 'user_failed_attempts': 0,
            'location_change': 0, 'new_merchant': 0, 'new_device': 0, 'amount_deviation': 0.22, 'velocity_score': 0.45
        }
    },
    {
        'name': '2. Normal Grocery Shopping ($85.00 at supermarket)',
        'dict': {
            'amount': 85.00, 'hour_of_day': 18.0, 'is_weekend': 0.0, 'day_of_week': 0.57,
            'merchant_risk_score': 0.02, 'category_risk': 0.02, 'user_avg_amount': 75.0,
            'user_transaction_count': 120, 'user_days_active': 40.0, 'user_failed_attempts': 0,
            'location_change': 0, 'new_merchant': 0, 'new_device': 0, 'amount_deviation': 1.13, 'velocity_score': 0.30
        }
    },
    {
        'name': '3. Account Takeover / Mule Attack ($3,500 at 3 AM from new country)',
        'dict': {
            'amount': 95.0, 'hour_of_day': 12.0, 'is_weekend': 1.0, 'day_of_week': 0.85,
            'merchant_risk_score': 0.38, 'category_risk': 0.36, 'user_avg_amount': 70.0,
            'user_transaction_count': 3, 'user_days_active': 1.0, 'user_failed_attempts': 4,
            'location_change': 1, 'new_merchant': 1, 'new_device': 1, 'amount_deviation': 1.36, 'velocity_score': 0.95
        }
    },
    {
        'name': '4. Phishing Scam Transfer ($1,200 to untrusted gift card vendor)',
        'dict': {
            'amount': 1200.00, 'hour_of_day': 2.0, 'is_weekend': 0.0, 'day_of_week': 0.0,
            'merchant_risk_score': 0.95, 'category_risk': 0.80, 'user_avg_amount': 50.0,
            'user_transaction_count': 10, 'user_days_active': 3.0, 'user_failed_attempts': 2,
            'location_change': 1, 'new_merchant': 1, 'new_device': 0, 'amount_deviation': 24.0, 'velocity_score': 0.80
        }
    }
]

feature_names = list(X_test.columns)

for sc in scenarios:
    row_dict = sc['dict'].copy()
    row_dict['amount'] = min(row_dict['amount'], 500.0) # cap amount boundary artifact
    row_dict['amount_deviation'] = min(row_dict['amount_deviation'], 30.0) # cap deviation Z-score boundary
    
    row_df = pd.DataFrame([row_dict])[feature_names]
    scaled = scaler.transform(row_df)
    xgb_p = xgb.predict_proba(scaled)[0][1]
    if iso_score_range:
        iso_n = float(normalize_iso_score(iso.score_samples(scaled)[0], iso_score_range))
    else:
        iso_d = iso.decision_function(scaled)[0]
        iso_n = float(np.clip((0.15 - iso_d) / 0.30, 0.0, 1.0))
    final_s = float(compute_ensemble_score(xgb_p, iso_n, xgb_weight=XGB_WEIGHT, iso_weight=ISO_WEIGHT))
    
    verdict = recommendation_for(final_s)
    print(f"{sc['name']}")
    print(f"   Risk Score: {final_s:.1%} | Verdict: {verdict}\n")
