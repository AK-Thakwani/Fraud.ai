# AI Engine

`api.py` serves three independently loaded capabilities on port `5002`:

| Endpoint | Serving artifacts |
| --- | --- |
| `/score`, `/score/batch` | XGBoost fraud classifier plus Isolation Forest when the trained metadata assigns it non-zero weight |
| `/scan-url` | Four-class URL XGBoost classifier plus conservative hostname heuristics |
| `/scan-message` | TF-IDF vectorizer plus binary XGBoost message classifier |

The IEEE, MiniLM, benchmark, and older Random Forest artifacts in `models/` and
`models_benchmark/` are research or compatibility artifacts. `api.py` does not
load them for serving. The legacy `models/fraud_detection_model.py` prototype
is also not part of the serving pipeline.

## Service boundary

The service binds to loopback by default. If `AI_ENGINE_HOST` is set to a
non-loopback address, `INTERNAL_API_KEY` is required at startup; send that same
key in `X-Internal-API-Key` from trusted service callers. `/health` is
intentionally unauthenticated for probes. CORS is not an authentication
mechanism. Keep the service behind a private network/reverse proxy and enforce
distributed rate limits there. In production, use a WSGI server rather than
Flask's development server, and set `AI_ENGINE_HOST` to the actual bind
address so the external-bind authentication guard is applied.

Requests are limited to 1 MiB, batches to 100 transaction records, URLs to
2,048 characters, and messages to 10,000 characters. Invalid JSON shapes,
non-finite numbers, invalid ranges, and invalid categorical flags are rejected
with HTTP 400.

`/health` reports each serving capability separately. Transaction scoring is
not ready (HTTP 503) when required fraud artifacts or metadata are missing or
incompatible; URL and message capability failures are reported as degraded.
Only load trusted model artifacts: Joblib files are executable serialization
formats and must not be accepted from user-controlled sources.
The checked-in scikit-learn artifacts were serialized with scikit-learn 1.8.0,
so that runtime is pinned in `requirements.txt`. Serving XGBoost classifiers
are exported as native JSON models with hashes, feature/class contracts, and
exporter-version metadata. Recreate them from the trusted legacy artifacts with
`python export_xgboost_models.py`; training-runtime provenance was not present
in the original pickles and is recorded as unknown. The API verifies each
artifact hash and model contract before loading. Legacy classifier pickles are
retained only as migration fallbacks when their native model is absent. The
TF-IDF vectorizer and Isolation Forest remain trusted Joblib artifacts and
require the pinned scikit-learn runtime.

## Explanation contract

Transaction `riskFactors` use native XGBoost TreeSHAP (`pred_contribs=True`).
Their `impact` is in log-odds and explains only the XGBoost component, not the
Isolation Forest blend or serving-time adjustments. `value` is the clipped
feature value passed to the model. The response includes `riskFactorSemantics`,
the ensemble breakdown, and any serving adjustments separately. Do not present
these component impacts as percentage-point changes in the final ensemble risk
score.

## Thresholds and training

Shared `fraud_ml_core` thresholds (review `0.5`, block `0.7`) are the default.
`USE_DYNAMIC_THRESHOLDS=true` opts into validated thresholds saved in the
training metadata and must only be enabled after review against the consuming
backend's policy. Training data is not bundled in this checkout; model
retraining requires the source datasets used by the relevant training script.

Run the lightweight validation and API contract tests from the repository root
with `python -m unittest discover -s ai-engine/tests -v`. The API tests use
stub models for deterministic coverage; they do not prove model quality or
replace evaluation against held-out data.

The Node backend's transaction scoring client targets `backend/ml_service` on
port `5001`; do not assume `/score` on this service is currently the backend's
production transaction-scoring path. URL and message scans are separate
capabilities.
