import os
import sys
import joblib
import xgboost as xgb
import pandas as pd
import numpy as np
import re
import time
from urllib.parse import urlparse
from datetime import datetime
from flask import Flask, request, jsonify, g
from flask_cors import CORS

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)
from fraud_ml_core import (  # noqa: E402
    BLOCK_THRESHOLD,
    REVIEW_THRESHOLD,
    compute_ensemble_score,
    extract_transaction_features,
    normalize_iso_score as core_normalize_iso_score,
    recommendation_for,
)

# 1. Feature Extraction (Must match train_model.py)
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
                      'qr\\.net|1url\\.com|tweez\\.me|v\\.gd|tr\\.im|link\\.zip\\.net|tiny\\.one|rebrand\\.ly|bl.ink|'
                      'shrtco\\.de|s\\.id|rb\\.gy|v\\.ht|zapier\\.com',
                      url)
    return 1 if match else 0

def extract_url_features(url):
    features_list = ['@','?','-','=','.','#','%','+','$','!','*',',','//']
    features = {
        'url_len': len(url),
    }
    for a in features_list:
        features[a] = url.count(a)
    
    features['abnormal_url'] = abnormal_url(url)
    features['https'] = 1 if url.startswith('https') else 0
    features['digits'] = digit_count(url)
    features['letters'] = letter_count(url)
    features['Shortining_Service'] = shortening_service(url)
    features['having_ip_address'] = having_ip_address(url)
    
    return features

# Global stats for dashboard
REQUEST_LATENCIES = []
TOTAL_PROCESSED = 0

app = Flask(__name__)
_allowed_origins = [
    origin.strip()
    for origin in os.environ.get(
        "CORS_ORIGINS",
        "http://127.0.0.1:5000,http://localhost:5000,http://localhost:3000",
    ).split(",")
    if origin.strip()
]
CORS(app, origins=_allowed_origins)


@app.before_request
def start_timer():
    expected_key = os.environ.get("INTERNAL_API_KEY")
    if expected_key and request.path != "/health":
        if request.headers.get("X-Internal-API-Key") != expected_key:
            return jsonify({"error": "Unauthorized internal service request"}), 401
    g.start_time = time.time()

@app.after_request
def log_latency(response):
    if hasattr(g, 'start_time'):
        latency = (time.time() - g.start_time) * 1000 # in ms
        REQUEST_LATENCIES.append(latency)
        if len(REQUEST_LATENCIES) > 100:
            REQUEST_LATENCIES.pop(0)
    return response

# Global model variables
MODEL = None
URL_MODEL = None
FEATURE_NAMES = None
MESSAGE_MODEL = None
TFIDF_VECTORIZER = None
ISO_FOREST = None
ISO_SCORE_RANGE = None
EVAL_METRICS = None

# Held-out SMS split: precision 0.961 and recall 0.832, versus recall 0.785 at 0.50.
MESSAGE_SPAM_THRESHOLD = 0.35

KNOWN_BRAND_DOMAINS = {
    "paypal.com", "apple.com", "icloud.com", "microsoft.com", "live.com",
    "google.com", "gmail.com", "amazon.com", "netflix.com", "instagram.com",
    "facebook.com", "whatsapp.com", "chase.com", "wellsfargo.com", "ebay.com",
    "outlook.com",
}
BRAND_TOKENS = (
    "paypal", "apple", "icloud", "microsoft", "google", "amazon", "netflix",
    "instagram", "facebook", "whatsapp", "chase", "wellsfargo", "ebay",
)
SUSPICIOUS_HOST_WORDS = ("login", "verify", "gift", "free", "secure", "update", "account", "bonus", "winner")

# Ensemble weights (documented architecture: XGBoost 70% + Isolation Forest 30%)

# FIX (shared threshold): both /score and simulate_score() now agree with
# the Node.js fraudService.js threshold (fraudProbability > 0.7 => is_fraud).
# Previously this file used 0.8 for BLOCK while Node flagged fraud at 0.7,
# so transactions scoring 0.7-0.8 were marked "fraud" + alerted in the DB
# while this service still called them "REVIEW" — a silent disagreement
# between the two systems. Centralizing it here avoids that drift.
def trained_setting(name):
    """Read a setting produced by train.py; never invent a model policy at runtime."""
    return EVAL_METRICS.get(name) if EVAL_METRICS else None

def load_models():
    global MODEL, URL_MODEL, FEATURE_NAMES
    model_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models')
    
    # 1. Load Fraud Model
    try:
        standard_path = os.path.join(model_dir, 'fraud_model.joblib')

        if os.path.exists(standard_path):
            MODEL = joblib.load(standard_path)
            print("PRODUCTION MODEL Loaded.")
            
        feature_names_path = os.path.join(model_dir, 'feature_names.joblib')
        if os.path.exists(feature_names_path):
            FEATURE_NAMES = joblib.load(feature_names_path)
    except Exception as e:
        print(f"Error loading fraud model: {e}")

    # 2. Load URL Phishing Model
    try:
        url_model_path = os.path.join(model_dir, 'url_phishing_model.joblib')
        if os.path.exists(url_model_path):
            URL_MODEL = joblib.load(url_model_path)
            print("URL PHISHING MODEL Loaded.")
    except Exception as e:
        print(f"Error loading URL model: {e}")

    # 3. Load Message Scanner Model & Vectorizer
    try:
        msg_model_path = os.path.join(model_dir, 'message_model.joblib')
        tfidf_path = os.path.join(model_dir, 'tfidf_vectorizer.joblib')
        
        if os.path.exists(msg_model_path) and os.path.exists(tfidf_path):
            global MESSAGE_MODEL, TFIDF_VECTORIZER
            MESSAGE_MODEL = joblib.load(msg_model_path)
            TFIDF_VECTORIZER = joblib.load(tfidf_path)
            print("MESSAGE SCANNER MODEL Loaded.")
    except Exception as e:
        print(f"Error loading Message model: {e}")

    # 4. Load Isolation Forest (anomaly detector — second half of the
    # documented dual-ensemble: XGBoost 70% + Isolation Forest 30%).
    # Loaded independently of MODEL/FEATURE_NAMES so that if this file is
    # missing, /score still works with XGBoost alone rather than crashing.
    try:
        global ISO_FOREST, ISO_SCORE_RANGE
        iso_path = os.path.join(model_dir, 'isolation_forest.joblib')
        iso_range_path = os.path.join(model_dir, 'iso_score_range.joblib')
        if os.path.exists(iso_path) and os.path.exists(iso_range_path):
            ISO_FOREST = joblib.load(iso_path)
            ISO_SCORE_RANGE = joblib.load(iso_range_path)
            print("ISOLATION FOREST (anomaly detector) Loaded.")
        else:
            print("⚠️ isolation_forest.joblib or iso_score_range.joblib not found — scoring will use XGBoost only.")
    except Exception as e:
        print(f"Error loading Isolation Forest: {e}")

    # 5. Load real evaluation metrics (produced by train.py's held-out
    # test-set evaluation). If missing, /metrics falls back to clearly
    # labeled simulated numbers instead of crashing.
    try:
        global EVAL_METRICS
        eval_metrics_path = os.path.join(model_dir, 'eval_metrics.joblib')
        if os.path.exists(eval_metrics_path):
            EVAL_METRICS = joblib.load(eval_metrics_path)
            print("EVAL METRICS (real, from last training run) Loaded.")
        else:
            print("⚠️ eval_metrics.joblib not found — /metrics will report simulated numbers.")
    except Exception as e:
        print(f"Error loading eval metrics: {e}")

    # FIX: guard against MODEL loading successfully while FEATURE_NAMES fails
    # to load (e.g. feature_names.joblib missing/corrupted). Without this,
    # `for fname in FEATURE_NAMES` in /score would crash with a TypeError
    # on every request instead of gracefully falling back to simulate_score().
    if MODEL and not FEATURE_NAMES:
        print("⚠️ WARNING: Model loaded but feature_names.joblib missing! Falling back to rule-based scoring.")
        MODEL = None

load_models()

FEATURE_LABELS = {
    'amount': 'Transaction Amount',
    'hour_of_day': 'Time of Day',
    'day_of_week': 'Day of Week',
    'is_weekend': 'Weekend Transaction',
    'merchant_risk_score': 'Merchant Risk History',
    'category_risk': 'Category Risk Level',
    'user_avg_amount': 'Typical Spend Amount',
    'user_transaction_count': 'Transaction Volume',
    'user_days_active': 'Account Age',
    'user_failed_attempts': 'Recent Failed Logins',
    'location_change': 'Location Change',
    'new_merchant': 'New Merchant',
    'new_device': 'New Device',
    'amount_deviation': 'Amount vs Usual Spend',
    'velocity_score': 'Transaction Speed'
}

def normalize_iso_score(raw_score):
    """Turn an Isolation Forest score into a 0-1 fraud likelihood."""
    if not ISO_SCORE_RANGE:
        raise RuntimeError("Isolation Forest score range is unavailable; retrain the model.")
    try:
        return core_normalize_iso_score(raw_score, ISO_SCORE_RANGE)
    except ValueError as exc:
        raise RuntimeError(str(exc)) from exc


def active_decision_thresholds():
    """Return aligned 0.5/0.7 thresholds unless dynamic thresholds are explicitly enabled."""
    if os.environ.get("USE_DYNAMIC_THRESHOLDS", "").lower() == "true":
        trained = trained_setting("dynamic_thresholds") or trained_setting("decision_thresholds")
        if trained:
            return {"review": float(trained["review"]), "block": float(trained["block"])}
    return {"review": REVIEW_THRESHOLD, "block": BLOCK_THRESHOLD}


def require_scoring_artifacts():
    if not MODEL or not FEATURE_NAMES or not EVAL_METRICS:
        return "Trained fraud-model artifacts are incomplete. Run train.py before scoring."
    weights = trained_setting("ensemble_weights")
    if not weights:
        return "Model metadata is missing. Run train.py before scoring."
    if weights.get("isolation_forest", 0) > 0 and (ISO_FOREST is None or not ISO_SCORE_RANGE):
        return "Isolation Forest artifacts are missing. Run train.py before scoring."
    return None


def transaction_features(data):
    return extract_transaction_features(data, day_of_week_scale="0_6", deviation_mode="ratio")


def clip_model_frame(frame):
    limits = trained_setting("feature_limits") or {}
    clipped = frame.copy()
    for name, bound in limits.items():
        if name in clipped.columns:
            clipped[name] = clipped[name].clip(float(bound["min"]), float(bound["max"]))
    return clipped


def apply_unlearned_adjustments(probabilities, raw_frame):
    """Add the signals the training file could not teach the model."""
    adjustments = trained_setting("serving_adjustments") or {}
    extra = np.zeros(len(raw_frame), dtype=float)
    notes = [[] for _ in range(len(raw_frame))]
    location_rule = adjustments.get("location_change")
    if location_rule:
        bump = float(location_rule["when_true"])
        for index, changed in enumerate(raw_frame["location_change"].to_numpy()):
            if changed >= 1:
                extra[index] += bump
                notes[index].append("The location does not match this account's usual location.")
    failed_rule = adjustments.get("user_failed_attempts")
    if failed_rule:
        per_event = float(failed_rule["per_event"])
        cap = float(failed_rule["cap"])
        for index, attempts in enumerate(raw_frame["user_failed_attempts"].to_numpy()):
            if attempts > 0:
                applied = min(float(attempts) * per_event, cap)
                extra[index] += applied
                notes[index].append(f"{int(attempts)} recent failed login attempt{'s' if attempts != 1 else ''}.")
    return np.clip(probabilities + extra, 0.0, 1.0), notes


def contribution_rows(model_frame):
    contributions = MODEL.get_booster().predict(
        xgb.DMatrix(model_frame, feature_names=list(model_frame.columns)),
        pred_contribs=True,
    )
    return contributions[:, :-1]


def reason_for(feature_name, value, impact):
    if impact <= 0.01:
        return None
    if feature_name == "amount":
        return f"The amount is ${value:.2f}."
    if feature_name == "amount_deviation" and value >= 2:
        return f"The amount is {value:.1f} times this account's usual spend."
    if feature_name == "new_device" and value >= 0.5:
        return "The device has not been used on this account before."
    if feature_name == "new_merchant" and value >= 0.5:
        return "This merchant is new for the account."
    if feature_name == "merchant_risk_score" and value >= 0.6:
        return f"The merchant risk history is high ({value:.2f})."
    if feature_name == "category_risk" and value >= 0.6:
        return f"The spending category has elevated risk ({value:.2f})."
    if feature_name == "velocity_score" and value >= 0.6:
        return "Transactions are arriving faster than usual."
    if feature_name == "hour_of_day" and (value <= 5 or value >= 23):
        return "The transaction is in an overnight hour."
    if feature_name == "user_days_active" and value <= 2:
        return "The account is very new."
    return None


def decision_for(probability, thresholds):
    rec = recommendation_for(probability, review=thresholds["review"], block=thresholds["block"])
    if rec == "BLOCK":
        return "BLOCK", "CRITICAL: High probability of fraud detected."
    if rec == "REVIEW":
        return "REVIEW", "CAUTION: Unusual activity pattern detected."
    return "APPROVE", "VERIFIED: Transaction matches typical behavior."


def score_transactions(records):
    weights = trained_setting("ensemble_weights")
    thresholds = active_decision_thresholds()
    raw = pd.DataFrame([transaction_features(record) for record in records], columns=FEATURE_NAMES)
    model_frame = clip_model_frame(raw)
    xgb_prob = MODEL.predict_proba(model_frame)[:, 1]
    use_iso = weights.get("isolation_forest", 0) > 0
    if use_iso:
        iso_prob = normalize_iso_score(ISO_FOREST.score_samples(model_frame))
    else:
        iso_prob = np.zeros(len(model_frame))
    blended = compute_ensemble_score(
        xgb_prob,
        iso_prob,
        xgb_weight=weights["xgboost"],
        iso_weight=weights.get("isolation_forest", 0),
    )
    final_prob, adjustment_notes = apply_unlearned_adjustments(blended, raw)
    # These rules can lift a case into review. They do not create a block on their own.
    block_at = float(thresholds["block"])
    final_prob = np.where(blended < block_at, np.minimum(final_prob, block_at - 1e-4), final_prob)
    contributions = contribution_rows(model_frame)

    results = []
    for index in range(len(records)):
        factors = []
        messages = list(adjustment_notes[index])
        for feature_index, feature_name in enumerate(FEATURE_NAMES):
            impact = float(contributions[index, feature_index])
            value = float(raw.iloc[index][feature_name])
            reason = reason_for(feature_name, value, impact)
            if reason:
                messages.append(reason)
            if abs(impact) > 0.01 or reason:
                factors.append({
                    "feature": FEATURE_LABELS.get(feature_name, feature_name),
                    "value": value,
                    "impact": impact,
                })
        factors.sort(key=lambda item: abs(item["impact"]), reverse=True)
        probability = float(final_prob[index])
        recommendation, summary = decision_for(probability, thresholds)
        if recommendation == "APPROVE" and messages:
            summary = "LOW RISK: The overall pattern is close to normal."
        explanation = summary if not messages else summary + " " + " ".join(messages[:3])
        results.append({
            "riskScore": probability,
            "isFraud": recommendation == "BLOCK",
            "recommendation": recommendation,
            "explanation": explanation,
            "model_version": trained_setting("model_version") or "xgboost+isolation_forest-v2",
            "ensemble_breakdown": {
                "xgboost_score": round(float(xgb_prob[index]), 4),
                "isolation_forest_score": round(float(iso_prob[index]), 4),
                "isolation_forest_active": bool(use_iso),
            },
            "riskFactors": factors[:6],
        })
    return results


@app.route('/score', methods=['POST'])
def score():
    """Predict fraud probability and the reasons behind it."""
    global TOTAL_PROCESSED
    TOTAL_PROCESSED += 1
    try:
        missing = require_scoring_artifacts()
        if missing:
            return jsonify({"error": missing}), 503
        if not request.json:
            return jsonify({"error": "JSON body is required."}), 400
        return jsonify(score_transactions([request.json])[0])
    except Exception as e:
        print(f"Error during scoring: {e}")
        return jsonify({"error": str(e)}), 500


@app.route('/score/batch', methods=['POST'])
def score_batch():
    """Score many transactions in one model call."""
    global TOTAL_PROCESSED
    try:
        missing = require_scoring_artifacts()
        if missing:
            return jsonify({"error": missing}), 503
        records = (request.json or {}).get("transactions") or []
        if not isinstance(records, list) or not records:
            return jsonify({"error": "transactions must be a non-empty list."}), 400
        TOTAL_PROCESSED += len(records)
        results = score_transactions(records)
        return jsonify({"count": len(results), "results": results})
    except Exception as e:
        print(f"Error during batch scoring: {e}")
        return jsonify({"error": str(e)}), 500

def hostname_of(url):
    raw = url if "://" in str(url) else f"http://{url}"
    host = (urlparse(raw).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def registered_domain(url):
    labels = hostname_of(url).split(".")
    if len(labels) < 2:
        return ""
    return ".".join(labels[-2:])


def impersonated_brand(url):
    host = hostname_of(url)
    labels = host.split(".")
    if len(labels) < 2:
        return None
    registered = ".".join(labels[-2:])
    if registered in KNOWN_BRAND_DOMAINS:
        return None
    prefix = host[: -len(registered)].strip(".")
    tokens = {
        part for part in re.split(r"[^a-z0-9]+", f"{prefix} {registered.split('.')[0]}") if part
    }
    for brand in BRAND_TOKENS:
        if brand in tokens:
            return brand
    return None


@app.route('/scan-url', methods=['POST'])
def scan_url():
    """Analyze URL risk using the trained XGBoost model"""
    try:
        data = request.json
        url = data.get('url', '')
        if not url:
            return jsonify({"error": "No URL provided"}), 400

        if not URL_MODEL:
            return jsonify({"error": "URL model is unavailable. Retrain the URL model before scanning."}), 503

        # 1. Normalize and Extract features
        def normalize_url(u):
            u = str(u).lower()
            # Strip scheme and www.
            u = re.sub(r'^https?://', '', u)
            u = u.replace('www.', '')
            return u
            
        url_normalized = normalize_url(url)
        features = extract_url_features(url_normalized)
        
        # 2. Prepare input vector (Must match train_model.py order)
        feature_order = ['url_len', '@', '?', '-', '=', '.', '#', '%', '+', '$', '!', '*', ',', 
                         'digits', 'letters', 'Shortining_Service', 'having_ip_address']
        
        feature_vector = [features.get(f, 0) for f in feature_order]
        X = pd.DataFrame([feature_vector], columns=feature_order)

        # 3. Predict
        probs = URL_MODEL.predict_proba(X)[0]
        prediction = int(np.argmax(probs))
        
        # Fraud risk is the learned probability of every non-benign class.
        risk_score = float(1.0 - probs[0])
            
        categories = {0: "benign", 1: "defacement", 2: "phishing", 3: "malware"}
        category = categories.get(prediction, "unknown")
        
        recommendation = {
            "benign": "SAFE",
            "defacement": "SUSPICIOUS",
            "phishing": "PHISHING",
            "malware": "MALWARE",
        }.get(category, "UNCERTAIN")

        # The model sees the URL with the scheme removed, so https has to be
        # read from the original address. A bare domain is not "insecure HTTP".
        report = []
        scheme = urlparse(url if "://" in url else "").scheme.lower()
        if scheme == "http":
            report.append("Insecure HTTP connection")
        if features['url_len'] > 100:
            report.append("Unusually long URL structure")
        if features['Shortining_Service'] == 1:
            report.append("Uses a URL shortening service")
        if features['having_ip_address'] == 1:
            report.append("URL contains raw IP address")

        if registered_domain(url) in KNOWN_BRAND_DOMAINS and features['having_ip_address'] == 0:
            category = "benign"
            recommendation = "SAFE"
            risk_score = min(risk_score, 0.35)
        brand = impersonated_brand(url)
        host = hostname_of(url)
        suspicious_words = [word for word in SUSPICIOUS_HOST_WORDS if word in host]
        if brand:
            report.insert(0, f"The hostname imitates {brand} but is not the real {brand} domain.")
            category = "phishing"
            recommendation = "PHISHING"
            risk_score = max(risk_score, 0.9)
        elif len(suspicious_words) >= 2 or (scheme == "http" and suspicious_words):
            report.append("The hostname uses wording common in scam pages: " + ", ".join(suspicious_words) + ".")
            if recommendation == "SAFE":
                category = "phishing"
                recommendation = "SUSPICIOUS"
                risk_score = max(risk_score, 0.65)

        return jsonify({
            "url": url,
            "riskScore": risk_score,
            "category": category,
            "recommendation": recommendation,
            "details": report,
            "probabilities": {categories[i]: float(probs[i]) for i in range(4)}
        })

    except Exception as e:
        print(f"❌ Error during URL scan: {e}")
        return jsonify({"error": str(e)}), 500

def clean_text(text):
    text = str(text).lower()
    text = re.sub(r'[^a-zA-Z0-9\s!?.,]', '', text)
    return text

@app.route('/scan-message', methods=['POST'])
def scan_message():
    """Analyze raw text messages for spam/phishing signatures"""
    try:
        data = request.json
        if not data or 'message' not in data:
            return jsonify({"error": "Missing 'message' field"}), 400
            
        message_text = data['message']
        
        if MESSAGE_MODEL is None or TFIDF_VECTORIZER is None:
            return jsonify({"error": "Message model is unavailable. Retrain the message model before scanning."}), 503

        # 1. Clean and Vectorize
        cleaned = clean_text(message_text)
        vectorized = TFIDF_VECTORIZER.transform([cleaned])
        
        # 2. Predict
        probs = MESSAGE_MODEL.predict_proba(vectorized)[0]
        spam_prob = float(probs[1]) # Probability of being class 1 (Spam)
        
        # 0.35 was selected on the held-out SMS split. It keeps precision at
        # 0.961 and raises recall from 0.785 to 0.832 versus argmax at 0.50.
        is_spam = spam_prob >= MESSAGE_SPAM_THRESHOLD
        category = "phishing" if is_spam else "benign"
        recommendation = "DANGEROUS" if is_spam else "SAFE"
            
        # 4. Generate basic report
        details = []
        if is_spam:
            details.append("Message contains patterns commonly found in scams or spam.")
            if "!" in cleaned or "urgent" in cleaned.lower():
                details.append("Uses artificial urgency or alarming punctuation.")
            if "click" in cleaned.lower() or "link" in cleaned.lower() or "http" in cleaned.lower():
                details.append("Directs user to interact with a link.")
        
        return jsonify({
            "message": message_text,
            "riskScore": spam_prob,
            "category": category,
            "recommendation": recommendation,
            "details": details
        })
        
    except Exception as e:
        print(f"Error in Message scan: {e}")
        return jsonify({"error": str(e), "recommendation": "UNCERTAIN"}), 500

@app.route('/metrics', methods=['GET'])
def metrics():
    """Return model performance metrics"""
    avg_latency = sum(REQUEST_LATENCIES) / len(REQUEST_LATENCIES) if REQUEST_LATENCIES else None
    
    # Simulate feature importance if not available from model
    if not EVAL_METRICS:
        return jsonify({"error": "Evaluation metadata is unavailable. Run train.py."}), 503
    feature_importance = EVAL_METRICS.get("feature_importance", {})
    
    return jsonify({
        "is_simulated": False,
        "model": {
            "name": "XGBoost Fraud Detector",
            "version": EVAL_METRICS.get("model_version", "unknown"),
            "features": len(FEATURE_NAMES) if FEATURE_NAMES else 0,
            "threshold": active_decision_thresholds()["block"],
            "active_models": []
        },
        "performance": {
            "accuracy": EVAL_METRICS.get("ensemble", {}).get("accuracy"),
            "precision": EVAL_METRICS.get("ensemble", {}).get("precision"),
            "recall": EVAL_METRICS.get("ensemble", {}).get("recall"),
            "f1_score": EVAL_METRICS.get("ensemble", {}).get("f1_score"),
            "auc_roc": EVAL_METRICS.get("ensemble_auc"),
            "latency": f"{avg_latency:.1f}ms" if avg_latency is not None else None,
            "avg_latency": avg_latency,
            "total_transactions": TOTAL_PROCESSED,
            "feature_importance": feature_importance
        },
        "capacity": {
            "max_concurrent_requests": None,
            "current_throughput": f"{(60000 / avg_latency):.0f} rpm" if avg_latency else None,
            "system_headroom": None,
            "active_nodes": 1
        },
        "training": {
            "last_trained": EVAL_METRICS.get("trained_at"),
            "samples": EVAL_METRICS.get("training_samples"),
            "method": "XGBoost + Isolation Forest"
        },
        "status": "operational"
    })

@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        "status": "ok",
        "fraud_model_loaded": MODEL is not None,
        "url_model_loaded": URL_MODEL is not None,
        "message_model_loaded": MESSAGE_MODEL is not None,
        "model_version": EVAL_METRICS.get("model_version") if EVAL_METRICS else None
    })

if __name__ == '__main__':
    # FIX: debug=True on host='0.0.0.0' exposes Flask's interactive
    # debugger to the network — if an unhandled exception is ever
    # triggered, that debugger allows arbitrary code execution. This is a
    # real security vulnerability for anything reachable outside
    # localhost. Always run with debug=False outside local dev.
    app.run(debug=False, host=os.environ.get('AI_ENGINE_HOST', '127.0.0.1'), port=5002)
