import pandas as pd
import numpy as np
import re
from urllib.parse import urlparse
import xgboost as xgb
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, accuracy_score
import joblib
import os

# 1. Feature Extraction Functions

def having_ip_address(url):
    match = re.search(
        '(([01]?\\d\\d?|2[0-4]\\d|25[0-5])\\.([01]?\\d\\d?|2[0-4]\\d|25[0-5])\\.([01]?\\d\\d?|2[0-4]\\d|25[0-5])\\.'
        '([01]?\\d\\d?|2[0-4]\\d|25[0-5])\\/)|'
        '(([01]?\\d\\d?|2[0-4]\\d|25[0-5])\\.([01]?\\d\\d?|2[0-4]\\d|25[0-5])\\.([01]?\\d\\d?|2[0-4]\\d|25[0-5])\\.'
        '([01]?\\d\\d?|2[0-4]\\d|25[0-5])\\/)|'
        '((0x[0-9a-fA-F]{1,2})\\.(0x[0-9a-fA-F]{1,2})\\.(0x[0-9a-fA-F]{1,2})\\.(0x[0-9a-fA-F]{1,2})\\/)'
        '(?:[a-fA-F0-9]{1,4}:){7}[a-fA-F0-9]{1,4}|'
        '([0-9]+(?:\\.[0-9]+){3}:[0-9]+)|'
        '((?:(?:\\d|[01]?\\d\\d|2[0-4]\\d|25[0-5])\\.){3}(?:25[0-5]|2[0-4]\\d|[01]?\\d\\d|\\d)(?:\\/\\d{1,2})?)', url)
    return 1 if match else 0

def abnormal_url(url):
    try:
        hostname = urlparse(url).hostname
        hostname = str(hostname)
        return 1 if hostname in url else 0
    except:
        return 0

def httpSecure(url):
    try:
        htp = urlparse(url).scheme
        return 1 if htp == 'https' else 0
    except:
        return 0

def digit_count(url):
    return sum(c.isnumeric() for c in url)

def letter_count(url):
    return sum(c.isalpha() for c in url)

def shortening_service(url):
    match = re.search('bit\\.ly|goo\\.gl|shorte\\.st|go2l\\.ink|x\\.co|ow\\.ly|t\\.co|tinyurl|tr\\.im|is\\.gd|cli\\.gs|'
                      'yfrog\\.com|migre\\.me|ff\\.im|tiny\\.cc|url4\\.eu|twit\\.ac|su\\.pr|twurl\\.nl|snipurl\\.com|'
                      'short\\.to|BudURL\\.com|ping\\.fm|post\\.ly|Just\\.as|bkite\\.com|snip\\.li|figre\\.ca|qy\\.fi|'
                      'url\\.ie|lru\\.press|iz\\.va|v\\.gd|po\\.st|bc\\.vc|twitthis\\.com|u\\.to|j\\.mp|buzurl\\.com|'
                      'cutt\\.us|u\\.bb|yourls\\.org|x\\.co|prettylinkpro\\.com|scrnch\\.me|filoops\\.info|vzturl\\.com|'
                      'qr\\.net|1url\\.com|tweez\\.me|v\\.gd|tr\\.im|link\\.zip\\.net',
                      url)
    return 1 if match else 0

# 2. Main Training Logic

def normalize_url(url):
    url = str(url).lower()
    # Strip everything before the domain
    url = re.sub(r'^https?://', '', url)
    url = url.replace('www.', '')
    return url

def train():
    print("Loading dataset...")
    data_path = 'data/malicious_phish.csv'
    if not os.path.exists(data_path):
        print(f"Error: Dataset not found at {data_path}")
        return

    data = pd.read_csv(data_path)
    
    print("Normalizing URLs (Biased features removed)...")
    data['url'] = data['url'].apply(normalize_url)
    
    print("Extracting features...")
    data['url_len'] = data['url'].apply(lambda x: len(str(x)))
    features_list = ['@','?','-','=','.','#','%','+','$','!','*',','] # Removed '//'
    for a in features_list:
        data[a] = data['url'].apply(lambda i: i.count(a))
        
    data['digits'] = data['url'].apply(lambda i: digit_count(i))
    data['letters'] = data['url'].apply(lambda i: letter_count(i))
    data['Shortining_Service'] = data['url'].apply(lambda i: shortening_service(i))
    data['having_ip_address'] = data['url'].apply(lambda i: having_ip_address(i))
    
    rem = {"benign": 0, "defacement": 1, "phishing": 2, "malware": 3}
    data['target'] = data['type'].map(rem)
    
    # Select features (Removed abnormal_url and https)
    X = data[['url_len', '@', '?', '-', '=', '.', '#', '%', '+', '$', '!', '*', ',', 
              'digits', 'letters', 'Shortining_Service', 'having_ip_address']]
    y = data['target']
    
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    
    print("Training XGBoost model...")
    model = xgb.XGBClassifier(
        n_estimators=100,
        max_depth=6,
        learning_rate=0.1,
        objective='multi:softprob',
        num_class=4,
        random_state=42,
        use_label_encoder=False,
        eval_metric='mlogloss'
    )
    model.fit(X_train, y_train)
    
    y_pred = model.predict(X_test)
    print("\nClassification Report:")
    print(classification_report(y_test, y_pred, target_names=list(rem.keys())))
    
    if not os.path.exists('models'): os.makedirs('models')
    joblib.dump(model, 'models/url_phishing_model.joblib')
    print("Model saved to models/url_phishing_model.joblib")

if __name__ == "__main__":
    train()
