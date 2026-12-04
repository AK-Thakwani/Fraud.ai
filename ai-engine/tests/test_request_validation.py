from pathlib import Path
import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from request_validation import (
    MAX_MESSAGE_LENGTH,
    MAX_URL_LENGTH,
    RequestValidationError,
    is_known_brand_domain,
    validate_bind_config,
    validate_message,
    validate_transaction_record,
    validate_url,
)


class RequestValidationTests(unittest.TestCase):
    def test_accepts_valid_transaction_and_rejects_non_object(self):
        record = {"amount": 125.5, "merchant_risk_score": 0.4, "is_new_device": True}
        self.assertIs(validate_transaction_record(record), record)
        with self.assertRaises(RequestValidationError):
            validate_transaction_record(["not", "an", "object"])
        with self.assertRaises(RequestValidationError):
            validate_transaction_record({})

    def test_rejects_non_finite_out_of_range_and_truthy_string_values(self):
        invalid_records = (
            {"amount": float("nan")},
            {"amount": 10**400},
            {"merchant_risk_score": 1.1},
            {"amount": -1},
            {"location_change": "false"},
            {"hour_of_day": 24},
        )
        for record in invalid_records:
            with self.subTest(record=record), self.assertRaises(RequestValidationError):
                validate_transaction_record(record)

    def test_validates_url_format_and_length(self):
        self.assertEqual(validate_url("https://example.com/login"), "https://example.com/login")
        for value in ("", "javascript:alert(1)", "https://bad host/", "https://example.com:bad"):
            with self.subTest(value=value), self.assertRaises(RequestValidationError):
                validate_url(value)
        with self.assertRaises(RequestValidationError):
            validate_url("https://example.com/" + ("a" * MAX_URL_LENGTH))

    def test_brand_allowlist_requires_host_boundary(self):
        domains = {"paypal.com"}
        self.assertTrue(is_known_brand_domain("paypal.com", domains))
        self.assertTrue(is_known_brand_domain("login.paypal.com", domains))
        self.assertFalse(is_known_brand_domain("paypal.com.attacker.test", domains))
        self.assertFalse(is_known_brand_domain("notpaypal.com", domains))

    def test_external_bind_requires_authentication(self):
        validate_bind_config("127.0.0.1", None)
        validate_bind_config("::1", None)
        validate_bind_config("localhost", None)
        validate_bind_config("0.0.0.0", "shared-secret")
        for host in ("0.0.0.0", "192.0.2.10"):
            with self.subTest(host=host), self.assertRaises(ValueError):
                validate_bind_config(host, None)

    def test_production_requires_key_even_on_loopback(self):
        with patch.dict(os.environ, {"NODE_ENV": "production"}):
            with self.assertRaises(ValueError):
                validate_bind_config("127.0.0.1", None)
            validate_bind_config("127.0.0.1", "configured-secret")

    def test_validates_message_type_and_size(self):
        self.assertEqual(validate_message("  Please call me  "), "Please call me")
        with self.assertRaises(RequestValidationError):
            validate_message(None)
        with self.assertRaises(RequestValidationError):
            validate_message("x" * (MAX_MESSAGE_LENGTH + 1))

if __name__ == "__main__":
    unittest.main()
