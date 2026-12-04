"""Input validation shared by the AI-engine HTTP endpoints."""

from datetime import datetime
import math
import ipaddress
import os
import re
from urllib.parse import urlparse


MAX_URL_LENGTH = 2048
MAX_MESSAGE_LENGTH = 10000
MAX_BATCH_SIZE = 100

NUMERIC_FIELDS = {
    "amount": (0, 1_000_000_000),
    "user_avg_amount": (0, 1_000_000_000),
    "user_transaction_count": (0, 1_000_000_000),
    "user_days_active": (0, 1_000_000_000),
    "user_failed_attempts": (0, 1_000_000),
    "merchant_risk_score": (0, 1),
    "category_risk": (0, 1),
    "velocity_score": (0, 1),
    "hour_of_day": (0, 23),
    "day_of_week": (0, 6),
}
BOOLEAN_FIELDS = (
    "is_weekend",
    "location_change",
    "is_new_merchant",
    "new_merchant",
    "is_new_device",
    "new_device",
)


class RequestValidationError(ValueError):
    """Raised when an endpoint receives a structurally invalid request."""


def is_loopback_host(host):
    normalized = str(host).strip().lower().strip("[]")
    if normalized == "localhost":
        return True
    try:
        return ipaddress.ip_address(normalized).is_loopback
    except ValueError:
        return False


def validate_bind_config(host, api_key):
    environment = (
        os.environ.get("APP_ENV")
        or os.environ.get("NODE_ENV")
        or "development"
    ).lower()
    if not api_key and (environment == "production" or not is_loopback_host(host)):
        raise ValueError("INTERNAL_API_KEY is required in production and for non-loopback AI engine binds.")


def validate_transaction_record(record):
    if not isinstance(record, dict):
        raise RequestValidationError("Each transaction must be a JSON object.")
    if "amount" not in record or record["amount"] is None or record["amount"] == "":
        raise RequestValidationError("amount is required.")

    for field, (minimum, maximum) in NUMERIC_FIELDS.items():
        if field not in record or record[field] is None or record[field] == "":
            continue
        value = record[field]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise RequestValidationError(f"{field} must be a number.")
        if (isinstance(value, float) and not math.isfinite(value)) or value < minimum or value > maximum:
            raise RequestValidationError(
                f"{field} must be between {minimum} and {maximum}."
            )
        if field in {
            "user_transaction_count",
            "user_days_active",
            "user_failed_attempts",
            "hour_of_day",
            "day_of_week",
        } and not float(value).is_integer():
            raise RequestValidationError(f"{field} must be a whole number.")

    for field in BOOLEAN_FIELDS:
        if field not in record or record[field] is None:
            continue
        value = record[field]
        if value not in (True, False, 0, 1) or isinstance(value, str):
            raise RequestValidationError(f"{field} must be a boolean.")

    if "created_at" in record and record["created_at"] is not None:
        if not isinstance(record["created_at"], str):
            raise RequestValidationError("created_at must be an ISO-8601 string.")
        try:
            datetime.fromisoformat(record["created_at"].replace("Z", "+00:00"))
        except ValueError as exc:
            raise RequestValidationError("created_at must be a valid ISO-8601 timestamp.") from exc

    return record


def validate_url(value):
    if not isinstance(value, str):
        raise RequestValidationError("url must be a string.")
    value = value.strip()
    if not value:
        raise RequestValidationError("url must not be empty.")
    if len(value) > MAX_URL_LENGTH:
        raise RequestValidationError(f"url must be at most {MAX_URL_LENGTH} characters.")
    if re.search(r"[\s\x00-\x1f\x7f]", value):
        raise RequestValidationError("url must not contain whitespace or control characters.")

    try:
        parsed = urlparse(value if "://" in value else f"http://{value}")
        hostname = parsed.hostname
    except ValueError as exc:
        raise RequestValidationError("url must contain a valid HTTP or HTTPS hostname.") from exc
    if parsed.scheme.lower() not in ("http", "https") or not hostname:
        raise RequestValidationError("url must contain a valid HTTP or HTTPS hostname.")
    try:
        parsed.port
    except ValueError as exc:
        raise RequestValidationError("url contains an invalid port.") from exc
    return value


def validate_message(value):
    if not isinstance(value, str):
        raise RequestValidationError("message must be a string.")
    value = value.strip()
    if not value:
        raise RequestValidationError("message must not be empty.")
    if len(value) > MAX_MESSAGE_LENGTH:
        raise RequestValidationError(
            f"message must be at most {MAX_MESSAGE_LENGTH} characters."
        )
    return value


def is_known_brand_domain(hostname, known_domains):
    """Only trust an exact known domain or a true subdomain of one."""
    host = hostname.lower().rstrip(".")
    return any(host == domain or host.endswith(f".{domain}") for domain in known_domains)
