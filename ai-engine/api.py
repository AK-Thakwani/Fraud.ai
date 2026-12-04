import os
import sys
import joblib
import xgboost as xgb
import pandas as pd
import numpy as np
import re
import time
import hmac
import logging
from urllib.parse import urlparse
from flask import Flask, request, jsonify, g
from flask_cors import CORS

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)
from fraud_ml_core import (  # noqa: E402
    BLOCK_THRESHOLD,
    FEATURE_NAMES as CORE_FEATURE_NAMES,
    REVIEW_THRESHOLD,
    compute_ensemble_score,
    extract_transaction_features,
    normalize_iso_score as core_normalize_iso_score,
    recommendation_for,
)
from request_validation import (
    MAX_BATCH_SIZE,
    RequestValidationError,
    is_known_brand_domain,
    validate_bind_config,
    validate_message,
    validate_transaction_record,
    validate_url,
)
from model_artifacts import (
    MODEL_FILENAME,
    URL_FEATURE_NAMES,
    load_native_fraud_model,
    load_native_xgboost_model,
)

logger = logging.getLogger(__name__)


AI_ENGINE_HOST = os.environ.get("AI_ENGINE_HOST", "127.0.0.1")
try:
    validate_bind_config(AI_ENGINE_HOST, os.environ.get("INTERNAL_API_KEY"))
except ValueError as exc:
    raise RuntimeError(str(exc)) from exc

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
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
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
    production_without_key = (
        not expected_key
        and (os.environ.get("APP_ENV") or os.environ.get("NODE_ENV") or "development").lower() == "production"
    )
    if request.path != "/health" and (expected_key or production_without_key):
        supplied_key = request.headers.get("X-Internal-API-Key", "")
        if not expected_key or not hmac.compare_digest(supplied_key, expected_key):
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


@app.errorhandler(413)
def request_too_large(_error):
    return jsonify({"error": "Request body exceeds the 1 MiB limit."}), 413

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
URL_FEATURE_ORDER = [
    *URL_FEATURE_NAMES,
]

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
        native_path = os.path.join(model_dir, MODEL_FILENAME)

        if os.path.exists(native_path):
            MODEL = load_native_fraud_model(model_dir)
            print("NATIVE PRODUCTION MODEL Loaded.")
        elif os.path.exists(standard_path):
            logger.warning(
                "Loading legacy fraud_model.joblib; export it with "
                "python export_fraud_model.py to use the native artifact."
            )
            MODEL = joblib.load(standard_path)
            print("LEGACY PRODUCTION MODEL Loaded.")
            
        feature_names_path = os.path.join(model_dir, 'feature_names.joblib')
        if os.path.exists(feature_names_path):
            FEATURE_NAMES = joblib.load(feature_names_path)
    except Exception as e:
        print(f"Error loading fraud model: {e}")

    # 2. Load URL Phishing Model
    try:
        url_model_path = os.path.join(model_dir, 'url_phishing_model.joblib')
        native_url_model_path = os.path.join(model_dir, 'url_phishing_model.json')
        if os.path.exists(native_url_model_path):
            URL_MODEL = load_native_xgboost_model(
                model_dir,
                "url_phishing_model",
                expected_feature_names=URL_FEATURE_ORDER,
                expected_class_labels=(0, 1, 2, 3),
            )
            print("NATIVE URL PHISHING MODEL Loaded.")
        elif os.path.exists(url_model_path):
            logger.warning("Loading legacy url_phishing_model.joblib; use the native JSON artifact.")
            URL_MODEL = joblib.load(url_model_path)
            print("LEGACY URL PHISHING MODEL Loaded.")
    except Exception as e:
        print(f"Error loading URL model: {e}")

    # 3. Load Message Scanner Model & Vectorizer
    try:
        msg_model_path = os.path.join(model_dir, 'message_model.joblib')
        tfidf_path = os.path.join(model_dir, 'tfidf_vectorizer.joblib')
        
        native_msg_model_path = os.path.join(model_dir, 'message_model.json')
        if os.path.exists(tfidf_path):
            global MESSAGE_MODEL, TFIDF_VECTORIZER
            TFIDF_VECTORIZER = joblib.load(tfidf_path)
            if os.path.exists(native_msg_model_path):
                MESSAGE_MODEL = load_native_xgboost_model(
                    model_dir,
                    "message_model",
                    expected_feature_count=len(TFIDF_VECTORIZER.vocabulary_),
                )
                print("NATIVE MESSAGE SCANNER MODEL Loaded.")
            elif os.path.exists(msg_model_path):
                logger.warning("Loading legacy message_model.joblib; use the native JSON artifact.")
                MESSAGE_MODEL = joblib.load(msg_model_path)
                print("LEGACY MESSAGE SCANNER MODEL Loaded.")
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
        trained = trained_setting("dynamic_thresholds")
        if not isinstance(trained, dict):
            raise RuntimeError("Dynamic thresholds are enabled but trained thresholds are missing.")
        try:
            thresholds = {
                "review": float(trained["review"]),
                "block": float(trained["block"]),
            }
        except (KeyError, TypeError, ValueError) as exc:
            raise RuntimeError("Trained decision thresholds are invalid.") from exc
        if (
            not all(np.isfinite(value) and 0 <= value <= 1 for value in thresholds.values())
            or thresholds["review"] >= thresholds["block"]
        ):
            raise RuntimeError("Trained thresholds must satisfy 0 <= review < block <= 1.")
        return thresholds
    return {"review": REVIEW_THRESHOLD, "block": BLOCK_THRESHOLD}


def validate_serving_metadata():
    limits = trained_setting("feature_limits") or {}
    if not isinstance(limits, dict):
        return "Feature-limit metadata is invalid."
    for name, bound in limits.items():
        if name not in FEATURE_NAMES or not isinstance(bound, dict):
            return "Feature-limit metadata does not match the serving feature contract."
        try:
            minimum = float(bound["min"])
            maximum = float(bound["max"])
        except (KeyError, TypeError, ValueError):
            return f"Feature-limit metadata for {name} is invalid."
        if not np.isfinite(minimum) or not np.isfinite(maximum) or maximum < minimum:
            return f"Feature-limit metadata for {name} is invalid."

    adjustments = trained_setting("serving_adjustments") or {}
    if not isinstance(adjustments, dict):
        return "Serving-adjustment metadata is invalid."
    for name, rule in adjustments.items():
        if not isinstance(rule, dict):
            return f"Serving-adjustment metadata for {name} is invalid."
        try:
            if name == "location_change":
                values = [float(rule["when_true"])]
            elif name == "user_failed_attempts":
                values = [float(rule["per_event"]), float(rule["cap"])]
            else:
                return f"Unsupported serving adjustment: {name}."
        except (KeyError, TypeError, ValueError):
            return f"Serving-adjustment metadata for {name} is invalid."
        if not all(np.isfinite(value) and 0 <= value <= 1 for value in values):
            return f"Serving-adjustment metadata for {name} is invalid."
    return None


def require_scoring_artifacts():
    if MODEL is None or FEATURE_NAMES is None or not isinstance(EVAL_METRICS, dict):
        return "Trained fraud-model artifacts are incomplete. Run train.py before scoring."
    if list(FEATURE_NAMES) != list(CORE_FEATURE_NAMES):
        return "Fraud-model feature metadata does not match the serving feature contract."
    if list(getattr(MODEL, "classes_", [])) != [0, 1]:
        return "Fraud model must expose class labels [0, 1]."
    model_features = getattr(MODEL, "n_features_in_", len(FEATURE_NAMES))
    if model_features != len(FEATURE_NAMES):
        return "Fraud model feature count does not match the serving feature contract."
    if not callable(getattr(MODEL, "get_booster", None)) or not callable(
        getattr(MODEL, "predict_proba", None)
    ):
        return "Fraud model artifact does not support the expected XGBoost scoring interface."
    weights = trained_setting("ensemble_weights")
    if not isinstance(weights, dict):
        return "Model metadata is missing. Run train.py before scoring."
    try:
        xgb_weight = float(weights["xgboost"])
        iso_weight = float(weights.get("isolation_forest", 0))
    except (KeyError, TypeError, ValueError, AttributeError):
        return "Model ensemble weights are invalid. Run train.py before scoring."
    if (
        not np.isfinite(xgb_weight)
        or not np.isfinite(iso_weight)
        or xgb_weight < 0
        or iso_weight < 0
        or not np.isclose(xgb_weight + iso_weight, 1.0)
    ):
        return "Model ensemble weights must be non-negative and sum to 1."
    if iso_weight > 0 and (
        ISO_FOREST is None
        or not callable(getattr(ISO_FOREST, "score_samples", None))
        or not ISO_SCORE_RANGE
    ):
        return "Isolation Forest artifacts are missing. Run train.py before scoring."
    if iso_weight > 0 and getattr(ISO_FOREST, "n_features_in_", len(FEATURE_NAMES)) != len(FEATURE_NAMES):
        return "Isolation Forest feature count does not match the serving feature contract."
    if iso_weight > 0 and getattr(ISO_FOREST, "feature_names_in_", FEATURE_NAMES) is not None:
        if list(ISO_FOREST.feature_names_in_) != list(FEATURE_NAMES):
            return "Isolation Forest feature order does not match the serving feature contract."
    if iso_weight > 0:
        try:
            score_min = float(ISO_SCORE_RANGE["min"])
            score_max = float(ISO_SCORE_RANGE["max"])
        except (KeyError, TypeError, ValueError):
            return "Isolation Forest score-range metadata is invalid."
        if not np.isfinite(score_min) or not np.isfinite(score_max) or score_max <= score_min:
            return "Isolation Forest score-range metadata is invalid."
    try:
        active_decision_thresholds()
    except RuntimeError as exc:
        return str(exc)
    return validate_serving_metadata()


def url_model_ready():
    feature_names = getattr(URL_MODEL, "feature_names_in_", None)
    return (
        URL_MODEL is not None
        and callable(getattr(URL_MODEL, "predict_proba", None))
        and list(getattr(URL_MODEL, "classes_", [])) == [0, 1, 2, 3]
        and getattr(URL_MODEL, "n_features_in_", len(URL_FEATURE_ORDER)) == len(URL_FEATURE_ORDER)
        and (feature_names is None or list(feature_names) == URL_FEATURE_ORDER)
    )


def message_model_ready():
    return (
        MESSAGE_MODEL is not None
        and callable(getattr(MESSAGE_MODEL, "predict_proba", None))
        and TFIDF_VECTORIZER is not None
        and callable(getattr(TFIDF_VECTORIZER, "transform", None))
        and list(getattr(MESSAGE_MODEL, "classes_", [])) == [0, 1]
        and getattr(MESSAGE_MODEL, "n_features_in_", len(getattr(TFIDF_VECTORIZER, "vocabulary_", {})))
        == len(getattr(TFIDF_VECTORIZER, "vocabulary_", {}))
    )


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
    adjustment_deltas = final_prob - blended
    contributions = contribution_rows(model_frame)

    results = []
    for index in range(len(records)):
        factors = []
        messages = list(adjustment_notes[index])
        for feature_index, feature_name in enumerate(FEATURE_NAMES):
            impact = float(contributions[index, feature_index])
            value = float(model_frame.iloc[index][feature_name])
            reason = reason_for(feature_name, value, impact)
            if reason:
                messages.append(reason)
            if abs(impact) > 0.01 or reason:
                factors.append({
                    "feature": FEATURE_LABELS.get(feature_name, feature_name),
                    "value": value,
                    "impact": impact,
                    "impactUnit": "log_odds",
                    "source": "xgboost_tree_shap",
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
            "riskFactorSemantics": {
                "source": "xgboost_tree_shap",
                "scope": "xgboost_component_only",
                "impactUnit": "log_odds",
                "note": "These contributions explain the XGBoost component, not the full ensemble risk score.",
            },
            "servingAdjustments": {
                "probabilityDelta": float(adjustment_deltas[index]),
                "notes": adjustment_notes[index],
            },
        })
    return results


@app.route('/score', methods=['POST'])
def score():
    """Predict fraud probability and the reasons behind it."""
    global TOTAL_PROCESSED
    try:
        if not request.is_json:
            return jsonify({"error": "Content-Type must be application/json."}), 400
        record = request.get_json(silent=True)
        validate_transaction_record(record)
        missing = require_scoring_artifacts()
        if missing:
            return jsonify({"error": missing}), 503
        result = score_transactions([record])[0]
        TOTAL_PROCESSED += 1
        return jsonify(result)
    except RequestValidationError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        logger.exception("Error during transaction scoring")
        return jsonify({"error": "Transaction scoring failed."}), 500


@app.route('/score/batch', methods=['POST'])
def score_batch():
    """Score many transactions in one model call."""
    global TOTAL_PROCESSED
    try:
        if not request.is_json:
            return jsonify({"error": "Content-Type must be application/json."}), 400
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise RequestValidationError("Request body must be a JSON object.")
        records = body.get("transactions")
        if not isinstance(records, list) or not records:
            raise RequestValidationError("transactions must be a non-empty list.")
        if len(records) > MAX_BATCH_SIZE:
            raise RequestValidationError(
                f"transactions must contain at most {MAX_BATCH_SIZE} records."
            )
        for record in records:
            validate_transaction_record(record)
        missing = require_scoring_artifacts()
        if missing:
            return jsonify({"error": missing}), 503
        results = score_transactions(records)
        TOTAL_PROCESSED += len(records)
        return jsonify({"count": len(results), "results": results})
    except RequestValidationError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        logger.exception("Error during batch transaction scoring")
        return jsonify({"error": "Batch transaction scoring failed."}), 500

def hostname_of(url):
    raw = url if "://" in str(url) else f"http://{url}"
    host = (urlparse(raw).hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    try:
        return host.encode("idna").decode("ascii").rstrip(".")
    except UnicodeError:
        return ""


def impersonated_brand(url):
    host = hostname_of(url)
    if not host:
        return None
    if is_known_brand_domain(host, KNOWN_BRAND_DOMAINS):
        return None
    tokens = {part for part in re.split(r"[^a-z0-9]+", host) if part}
    for brand in BRAND_TOKENS:
        if brand in tokens:
            return brand
    return None


@app.route('/scan-url', methods=['POST'])
def scan_url():
    """Analyze URL risk using the trained XGBoost model"""
    try:
        if not request.is_json:
            return jsonify({"error": "Content-Type must be application/json."}), 400
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise RequestValidationError("Request body must be a JSON object.")
        url = validate_url(data.get("url"))

        if not url_model_ready():
            return jsonify({"error": "URL model is unavailable. Retrain the URL model before scanning."}), 503

        # 1. Normalize and Extract features
        def normalize_url(u):
            u = str(u).lower()
            # Strip scheme and www.
            u = re.sub(r'^https?://', '', u)
            u = re.sub(r'^www\.', '', u)
            return u
            
        url_normalized = normalize_url(url)
        features = extract_url_features(url_normalized)
        
        # 2. Prepare input vector (Must match train_model.py order)
        feature_vector = [features.get(f, 0) for f in URL_FEATURE_ORDER]
        X = pd.DataFrame([feature_vector], columns=URL_FEATURE_ORDER)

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
            "probabilities": {
                categories[int(label)]: float(probs[i])
                for i, label in enumerate(URL_MODEL.classes_)
            }
        })

    except RequestValidationError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        logger.exception("Error during URL scan")
        return jsonify({"error": "URL scanning failed."}), 500

def clean_text(text):
    text = str(text).lower()
    text = re.sub(r'[^a-zA-Z0-9\s!?.,]', '', text)
    return text

@app.route('/scan-message', methods=['POST'])
def scan_message():
    """Analyze raw text messages for spam/phishing signatures"""
    try:
        if not request.is_json:
            return jsonify({"error": "Content-Type must be application/json."}), 400
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or "message" not in data:
            raise RequestValidationError("Request body must include a message field.")
        message_text = validate_message(data["message"])
        
        if not message_model_ready():
            return jsonify({"error": "Message model is unavailable. Retrain the message model before scanning."}), 503

        # 1. Clean and Vectorize
        cleaned = clean_text(message_text)
        vectorized = TFIDF_VECTORIZER.transform([cleaned])
        
        # 2. Predict
        probs = MESSAGE_MODEL.predict_proba(vectorized)[0]
        spam_index = list(MESSAGE_MODEL.classes_).index(1)
        spam_prob = float(probs[spam_index])
        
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
        
    except RequestValidationError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        logger.exception("Error during message scan")
        return jsonify({"error": "Message scanning failed.", "recommendation": "UNCERTAIN"}), 500

@app.route('/metrics', methods=['GET'])
def metrics():
    """Return model performance metrics"""
    missing = require_scoring_artifacts()
    if missing:
        return jsonify({"error": missing}), 503
    avg_latency = sum(REQUEST_LATENCIES) / len(REQUEST_LATENCIES) if REQUEST_LATENCIES else None
    ensemble_weights = trained_setting("ensemble_weights")
    active_models = ["XGBoost"]
    if float(ensemble_weights.get("isolation_forest", 0)) > 0:
        active_models.append("Isolation Forest")
    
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
            "active_models": active_models,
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
    fraud_ready = require_scoring_artifacts() is None
    capabilities = {
        "transaction_scoring": fraud_ready,
        "url_scanning": url_model_ready(),
        "message_scanning": message_model_ready(),
    }
    all_ready = all(capabilities.values())
    return jsonify({
        "status": "ok" if all_ready else ("not_ready" if not fraud_ready else "degraded"),
        "ready": fraud_ready,
        "capabilities": capabilities,
        "fraud_model_loaded": fraud_ready,
        "url_model_loaded": capabilities["url_scanning"],
        "message_model_loaded": capabilities["message_scanning"],
        "model_version": EVAL_METRICS.get("model_version") if EVAL_METRICS else None,
    }), (200 if fraud_ready else 503)

if __name__ == '__main__':
    # FIX: debug=True on host='0.0.0.0' exposes Flask's interactive
    # debugger to the network — if an unhandled exception is ever
    # triggered, that debugger allows arbitrary code execution. This is a
    # real security vulnerability for anything reachable outside
    # localhost. Always run with debug=False outside local dev.
    app.run(debug=False, host=AI_ENGINE_HOST, port=5002)
