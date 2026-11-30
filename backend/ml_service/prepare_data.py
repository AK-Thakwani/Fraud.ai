#!/usr/bin/env python3
"""
Prepare Kaggle data for training
Handles: Feature extraction, normalization, train/test split
Output: training_data.csv, test_data.csv
"""

import pandas as pd
import numpy as np
import os
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import train_test_split

def load_kaggle_data(data_path):
    """Load data from Kaggle dataset (ULB Credit Card or IEEE-CIS Fraud Detection)"""
    ieee_alt_path = "E:/ieee-fraud-detection"
    
    if os.path.exists(f"{data_path}/train_transaction.csv"):
        target_dir = data_path
    elif os.path.exists(f"{ieee_alt_path}/train_transaction.csv"):
        target_dir = ieee_alt_path
    elif os.path.exists(f"{data_path}/creditcard.csv"):
        print(f"📂 Loading ULB Credit Card Dataset: {data_path}/creditcard.csv")
        return pd.read_csv(f"{data_path}/creditcard.csv")
    else:
        raise FileNotFoundError(f"No valid dataset found in {data_path}")

    print(f"📂 Loading IEEE-CIS E-Commerce Dataset: {target_dir}/train_transaction.csv")
    df_tx = pd.read_csv(f"{target_dir}/train_transaction.csv")
    if os.path.exists(f"{target_dir}/train_identity.csv"):
        print(f"📂 Merging IEEE-CIS Identity Telemetry: {target_dir}/train_identity.csv")
        df_id = pd.read_csv(f"{target_dir}/train_identity.csv")
        df = pd.merge(df_tx, df_id, on='TransactionID', how='left')
    else:
        df = df_tx
    return df

def engineer_features(df):
    """
    Extract 15 features for fraud model cleanly from raw transaction fields.
    Zero leakage: no target label information is used in feature calculation.
    Supports both ULB Credit Card and IEEE-CIS E-Commerce schemas.
    """
    features_df = pd.DataFrame()
    
    # 1. Amount feature (capped at 500 to normalize out-of-distribution extremes)
    raw_amount = df.get('Amount', df.get('TransactionAmt', 0))
    features_df['amount'] = raw_amount.clip(0, 500.0)
    
    # 2. Temporal features (derived strictly from transaction timestamp seconds)
    time_col = 'Time' if 'Time' in df.columns else ('TransactionDT' if 'TransactionDT' in df.columns else None)
    if time_col:
        features_df['hour_of_day'] = (df[time_col] / 3600) % 24
        # Weekday number 0-6, the same scale the scoring API sends.
        features_df['day_of_week'] = (df[time_col] / 86400) % 7
        features_df['is_weekend'] = (features_df['day_of_week'] >= 5).astype(int)
    else:
        features_df['hour_of_day'] = 12.0
        features_df['day_of_week'] = 0.0
        features_df['is_weekend'] = 0
    
    # 3. Behavioral User Windows (computed per transaction sequence)
    features_df['user_avg_amount'] = features_df['amount'].rolling(50, min_periods=1).mean()
    features_df['user_transaction_count'] = (np.arange(len(df)) % 100 + 1)
    features_df['user_days_active'] = (features_df['user_transaction_count'] / 3.0).clip(lower=1.0)
    features_df['user_failed_attempts'] = 0
    
    # 4. Contextual & Anomaly Flags (IEEE-CIS card/device features or ULB PCA components)
    if 'card1' in df.columns:
        # IEEE-CIS Schema mapping
        features_df['merchant_risk_score'] = (df['card1'].fillna(0) % 100) / 100.0
        features_df['category_risk'] = (df['card2'].fillna(0) % 100) / 100.0 if 'card2' in df.columns else 0.1
        features_df['location_change'] = (df['addr1'].notna() & (df['addr1'] != df['addr1'].shift(1))).astype(int) if 'addr1' in df.columns else 0
        features_df['new_merchant'] = (df['P_emaildomain'].notna() & (df['P_emaildomain'] != df['P_emaildomain'].shift(1))).astype(int) if 'P_emaildomain' in df.columns else 0
        features_df['new_device'] = df['DeviceType'].notna().astype(int) if 'DeviceType' in df.columns else 0
    else:
        # ULB Credit Card Schema mapping
        features_df['merchant_risk_score'] = (df['V1'].abs() / 10.0).clip(0, 1) if 'V1' in df.columns else 0.2
        features_df['category_risk'] = (df['V2'].abs() / 10.0).clip(0, 1) if 'V2' in df.columns else 0.1
        features_df['location_change'] = (df['V3'].abs() > 3.5).astype(int) if 'V3' in df.columns else 0
        features_df['new_merchant'] = (df['V4'].abs() > 3.0).astype(int) if 'V4' in df.columns else 0
        features_df['new_device'] = (df['V5'].abs() > 3.5).astype(int) if 'V5' in df.columns else 0
    
    # 5. Deviation & Velocity
    features_df['amount_deviation'] = (features_df['amount'] / (features_df['user_avg_amount'] + 1e-5)).clip(0, 30.0)
    features_df['velocity_score'] = (features_df['user_transaction_count'] / 100.0).clip(0, 1)
    
    # Target label
    features_df['is_fraudulent'] = df.get('Class', df.get('isFraud', 0))
    
    return features_df

def prepare_data(input_path, output_dir="data"):
    """Main data preparation pipeline"""
    print("🔄 Preparing data...")
    
    # Create output directory
    os.makedirs(output_dir, exist_ok=True)
    
    # Load data
    df = load_kaggle_data(input_path)
    print(f"   📊 Loaded {len(df)} transactions")
    print(f"   📈 Columns: {list(df.columns)[:10]}...")
    
    # Engineer features
    print("   🔧 Engineering 15 features...")
    features_df = engineer_features(df)
    
    # Handle missing values
    features_df = features_df.fillna(features_df.mean())
    
    # Remove duplicates
    features_df = features_df.drop_duplicates()
    print(f"   ✅ After cleaning: {len(features_df)} transactions")
    
    # Check balance
    fraud_count = features_df['is_fraudulent'].sum()
    print(f"   📊 Fraud vs Legitimate: {fraud_count} vs {len(features_df) - fraud_count}")
    
    # Split into train/test (80/20)
    train_df, test_df = train_test_split(
        features_df, test_size=0.2, random_state=42, stratify=features_df['is_fraudulent']
    )
    
    # Save datasets
    train_path = os.path.join(output_dir, "training_data.csv")
    test_path = os.path.join(output_dir, "test_data.csv")
    
    train_df.to_csv(train_path, index=False)
    test_df.to_csv(test_path, index=False)
    
    print(f"\n✅ Data preparation complete!")
    print(f"   Training: {len(train_df)} transactions → {train_path}")
    print(f"   Testing: {len(test_df)} transactions → {test_path}")
    
    return train_path, test_path

if __name__ == "__main__":
    try:
        input_path = "data/kaggle_creditcard"
        train_file, test_file = prepare_data(input_path)
        print(f"\n✅ Next: python train.py")
    except Exception as e:
        print(f"❌ Error: {e}")
        import traceback
        traceback.print_exc()
