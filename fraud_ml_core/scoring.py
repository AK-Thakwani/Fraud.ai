"""Feature order, feature extraction, ensemble weights, and Isolation Forest score scaling."""

from datetime import datetime
import numpy as np

# Column order of backend/ml_service/data/training_data.csv, excluding the label.
FEATURE_NAMES = [
    "amount",
    "hour_of_day",
    "day_of_week",
    "is_weekend",
    "user_avg_amount",
    "user_transaction_count",
    "user_days_active",
    "user_failed_attempts",
    "merchant_risk_score",
    "category_risk",
    "location_change",
    "new_merchant",
    "new_device",
    "amount_deviation",
    "velocity_score",
]

# Product contract used by backend/ml_service, ai-engine, and fraudService.js.
REVIEW_THRESHOLD = 0.5
BLOCK_THRESHOLD = 0.7
XGB_WEIGHT = 0.7
ISO_WEIGHT = 0.3


def _optional_number(data, key):
    if key not in data or data.get(key) is None or data.get(key) == "":
        return None
    return data.get(key)


def extract_transaction_features(
    data,
    *,
    day_of_week_scale="0_6",
    cap_amount=None,
    cap_deviation=None,
    deviation_mode="ratio",
    default_merchant_risk=0.0,
    default_category_risk=0.0,
    default_user_tx_count=1,
    default_user_days_active=1,
):
    """Build the canonical 15-feature dict from a raw transaction payload."""
    created_at = data.get("created_at") or datetime.now().isoformat()
    try:
        dt = datetime.fromisoformat(str(created_at).replace("Z", "+00:00"))
    except ValueError:
        dt = datetime.now()

    hour_opt = _optional_number(data, "hour_of_day")
    day_opt = _optional_number(data, "day_of_week")
    weekend_opt = _optional_number(data, "is_weekend")

    hour = int(dt.hour if hour_opt is None else float(hour_opt)) % 24
    raw_day = float(dt.weekday() if day_opt is None else day_opt)
    if day_of_week_scale == "0_1":
        day = (raw_day / 7.0) if raw_day > 1.0 else raw_day
        weekend = float(1 if raw_day >= 5 else 0) if weekend_opt is None else float(1 if weekend_opt else 0)
    else:
        day = int(raw_day) % 7
        weekend = (1 if day >= 5 else 0) if weekend_opt is None else (1 if weekend_opt else 0)

    raw_amount = float(data.get("amount") or 0.0)
    amount = min(raw_amount, float(cap_amount)) if cap_amount is not None else raw_amount
    user_avg = float(data.get("user_avg_amount") or 0.0)

    if user_avg > 0:
        if deviation_mode == "abs_diff":
            deviation = abs(raw_amount - user_avg) / max(user_avg, 1.0)
        else:
            deviation = raw_amount / (user_avg + 1e-5)
    else:
        deviation = 1.0
    if cap_deviation is not None:
        deviation = min(deviation, float(cap_deviation))

    merchant_risk = float(
        default_merchant_risk
        if _optional_number(data, "merchant_risk_score") is None
        else data.get("merchant_risk_score")
    )
    category_risk = float(
        default_category_risk
        if _optional_number(data, "category_risk") is None
        else data.get("category_risk")
    )

    return {
        "amount": amount,
        "hour_of_day": hour,
        "day_of_week": day,
        "is_weekend": weekend,
        "user_avg_amount": user_avg,
        "user_transaction_count": int(
            default_user_tx_count
            if _optional_number(data, "user_transaction_count") is None
            else float(data.get("user_transaction_count"))
        ),
        "user_days_active": int(
            default_user_days_active
            if _optional_number(data, "user_days_active") is None
            else float(data.get("user_days_active"))
        ),
        "user_failed_attempts": int(data.get("user_failed_attempts") or 0),
        "merchant_risk_score": merchant_risk,
        "category_risk": category_risk,
        "location_change": 1 if data.get("location_change") else 0,
        "new_merchant": 1 if data.get("is_new_merchant") or data.get("new_merchant") else 0,
        "new_device": 1 if data.get("is_new_device") or data.get("new_device") else 0,
        "amount_deviation": deviation,
        "velocity_score": float(data.get("velocity_score") or 0.0),
    }


def iso_score_range_from_samples(raw_scores):
    """Min and max of IsolationForest.score_samples on the training matrix."""
    values = np.asarray(raw_scores, dtype=float)
    if values.size == 0:
        raise ValueError("Cannot build an Isolation Forest range from an empty score set.")
    return {"min": float(values.min()), "max": float(values.max())}


def normalize_iso_score(raw_score, score_range):
    """
    score_samples is higher for normal rows and lower for anomalies.
    Return a 0-1 fraud likelihood using the training min and max.
    """
    if not score_range:
        raise ValueError("Isolation Forest score range is missing.")
    lo = float(score_range["min"])
    hi = float(score_range["max"])
    if hi == lo:
        raise ValueError("Isolation Forest score range is invalid.")
    normalized = 1.0 - (np.asarray(raw_score, dtype=float) - lo) / (hi - lo)
    return np.clip(normalized, 0.0, 1.0)


def compute_ensemble_score(xgb_prob, iso_prob, xgb_weight=XGB_WEIGHT, iso_weight=ISO_WEIGHT):
    """Blend XGBoost and normalized Isolation Forest fraud probabilities into [0, 1]."""
    blended = (float(xgb_weight) * np.asarray(xgb_prob, dtype=float)) + (
        float(iso_weight) * np.asarray(iso_prob, dtype=float)
    )
    return np.clip(blended, 0.0, 1.0)


def recommendation_for(score, review=REVIEW_THRESHOLD, block=BLOCK_THRESHOLD):
    if score >= block:
        return "BLOCK"
    if score >= review:
        return "REVIEW"
    return "APPROVE"
