import pandas as pd
import numpy as np
import re
import os
import joblib
from sklearn.model_selection import train_test_split
from sklearn.feature_extraction.text import TfidfVectorizer
import xgboost as xgb
from sklearn.metrics import classification_report, accuracy_score

def clean_text(text):
    # Basic text cleaning: lower case, remove non-alphanumeric chars (keep some punctuation for context)
    text = str(text).lower()
    text = re.sub(r'[^a-zA-Z0-9\s!?.,]', '', text)
    return text

def train():
    print("NLP Message Scanner Training Pipeline")
    print("=" * 60)
    
    data_path = 'data/spam.csv'
    if not os.path.exists(data_path):
        print(f"Error: Dataset not found at {data_path}")
        return

    # SMS Spam collection often uses latin-1 encoding
    print("1. Loading dataset...")
    df = pd.read_csv(data_path, encoding='latin-1')
    
    # Keep only the relevant columns and rename them
    df = df[['v1', 'v2']]
    df.columns = ['label', 'message']
    
    print(f"   Loaded {len(df)} messages.")
    print(f"   Distribution:\n{df['label'].value_counts()}")
    
    print("\n2. Preprocessing text...")
    df['clean_message'] = df['message'].apply(clean_text)
    df['target'] = df['label'].map({'ham': 0, 'spam': 1})
    
    # Split data
    X_train, X_test, y_train, y_test = train_test_split(
        df['clean_message'], df['target'], test_size=0.2, random_state=42, stratify=df['target']
    )
    
    print("\n3. Vectorizing with TF-IDF...")
    # Use max_features to prevent memory issues with XGBoost on sparse data
    vectorizer = TfidfVectorizer(max_features=3000, stop_words='english')
    X_train_tfidf = vectorizer.fit_transform(X_train)
    X_test_tfidf = vectorizer.transform(X_test)
    
    print(f"   TF-IDF Matrix shape: {X_train_tfidf.shape}")
    
    print("\n4. Training XGBoost Classifier...")
    model = xgb.XGBClassifier(
        n_estimators=200,
        max_depth=5,
        learning_rate=0.1,
        objective='binary:logistic',
        random_state=42,
        eval_metric='logloss',
        use_label_encoder=False
    )
    
    model.fit(X_train_tfidf, y_train)
    
    print("\n5. Evaluating Model...")
    y_pred = model.predict(X_test_tfidf)
    print("\nClassification Report:")
    print(classification_report(y_test, y_pred, target_names=['Ham (Safe)', 'Spam (Fraud)']))
    print(f"Accuracy: {accuracy_score(y_test, y_pred):.4f}")
    
    print("\n6. Saving Models...")
    if not os.path.exists('models'):
        os.makedirs('models')
        
    joblib.dump(vectorizer, 'models/tfidf_vectorizer.joblib')
    joblib.dump(model, 'models/message_model.joblib')
    
    print("   Vectorizer saved -> models/tfidf_vectorizer.joblib")
    print("   Model saved -> models/message_model.joblib")
    print("\nTraining Complete! Ready for API integration.")

if __name__ == "__main__":
    train()
