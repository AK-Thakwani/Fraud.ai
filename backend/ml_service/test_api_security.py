import os
import unittest
from unittest.mock import patch

import api


class InternalApiSecurityTests(unittest.TestCase):
    def test_configured_key_is_compared_and_required_on_scoring_routes(self):
        client = api.app.test_client()
        with patch.dict(os.environ, {"INTERNAL_API_KEY": "expected-secret", "APP_ENV": "development"}):
            with patch("api.hmac.compare_digest", wraps=api.hmac.compare_digest) as compare:
                self.assertEqual(client.get("/metrics").status_code, 401)
                self.assertEqual(
                    client.get("/metrics", headers={"X-Internal-API-Key": "wrong"}).status_code,
                    401,
                )
                compare.assert_called_with("wrong", "expected-secret")

    def test_health_remains_public(self):
        client = api.app.test_client()
        with patch.dict(os.environ, {"INTERNAL_API_KEY": "expected-secret", "APP_ENV": "development"}):
            self.assertIn(client.get("/health").status_code, (200, 503))

    def test_production_requires_key_even_on_loopback(self):
        with self.assertRaises(ValueError):
            api.validate_bind_config("127.0.0.1", None, "production")
        api.validate_bind_config("127.0.0.1", "configured-secret", "production")


if __name__ == "__main__":
    unittest.main()
