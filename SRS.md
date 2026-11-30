# Software Requirements Specification: Fraud Detection ML Service

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the requirements for the consolidated Fraud Detection Machine Learning service. It encompasses the unified requirements for the fraud detection system that integrates the best practices from both the `ai-engine/` and `backend/ml_service/` implementations, providing a single source of truth for development, testing, and deployment.

### 1.2 Scope
This document specifies the requirements for the fraud detection pipeline including:
- Real-time transaction scoring
- Model training and retraining
- Data preparation and feature engineering
- Model persistence and versioning
- API endpoints for integration
- Monitoring and metrics

### 1.3 Definitions and Abbreviations
- **XGBoost**: Extreme Gradient Boosting classifier for fraud probability
- **Isolation Forest**: Anomaly detection model for unusual transaction patterns
- **PSI**: Population Stability Index for temporal drift detection
- **KS-test**: Kolmogorov-Smirnov test for distribution comparison
- **TrainedModel**: Wrapper class managing model lifecycle
- **FraudDetectionModel**: Core model class with extract/predict/train methods

### 1.4 References
- ARCHITECTURAL_ANALYSIS.md - Comparative analysis of ai-engine/ vs backend/ml_service/
- backend/ml_service/prepare_data.py - Data preparation pipeline
- backend/ml_service/train.py - Model training with zero leakage enforcement
- backend/ml_service/fraud_model.py - FraudDetectionModel class
- backend/ml_service/api.py - Flask production API
- ai-engine/train.py - Ensemble training with dynamic weights
- ai-engine/app.py - Flask API with SHAP explainability

## 2. Overall Description

### 2.1 Product Perspective
The Fraud Detection ML Service consists of:
- **Backend ML Service** (`backend/ml_service/`): Python Flask application on port 5001 providing REST API endpoints for transaction scoring, model training, and metrics
- **AI Engine** (`ai-engine/`): Flask application on port 5000 with additional SHAP explainability and message-level fraud detection
- **Node.js Backend** (`backend/server.js`): Express + Socket.io server on port 5000 handling WebSocket narrative streaming and integration
- **Database** (PostgreSQL): Transaction data, merchant reputations, user behavior patterns

The consolidated system will unify the ML service layer while maintaining Node.js integration points.

### 2.2 Product Functions
The system must provide the following core functions:

#### 2.2.1 Transaction Scoring
- Score individual transactions for fraud risk (0.0 to 1.0)
- Return risk score, fraud classification, confidence score, and explanatory reasons
- Support batch scoring of multiple transactions
- Fixed inference latency requirement: < 50ms per transaction

#### 2.2.2 Model Training
- Train XGBoost classifier with class weight balancing (scale_pos_weight)
- Train Isolation Forest anomaly detector (contamination parameter configurable)
- Enforce strict zero data leakage: scaler fit ONLY on training data
- Evaluate models on unseen test set with PSI/KS drift detection
- Persist models: xgb_model.pkl, iso_forest_model.pkl, scaler.pkl, metrics.json, feature_names.pkl

#### 2.2.3 Data Preparation
- Support dual-schema Kaggle datasets (IEEE-CIS E-Commerce and ULB Credit Card)
- Engineer 15 features from raw transaction data:
  1. amount (capped at 500.0)
  2. hour_of_day (0-23, from Time/TransactionDT)
  3. day_of_week (0-6, from Time/TransactionDT)
  4. is_weekend (boolean)
  5. merchant_risk_score (schema-dependent)
  6. category_risk (schema-dependent)
  7. user_avg_amount (rolling window average)
  8. user_transaction_count (per-sequence counter)
  9. user_days_active (derived from transaction count)
  10. user_failed_attempts (failure count)
  11. location_change (address change detection)
  12. new_merchant (first-time detection)
  13. new_device (novel device detection)
  14. amount_deviation (deviation from user average)
  15. velocity_score (transaction rate)
- Handle missing values and remove duplicates
- Train/test split (80/20, stratified by fraud label)

#### 2.2.4 API Contract
REST endpoints must expose:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check endpoint |
| `/score` | POST | Single transaction fraud scoring |
| `/score/batch` | POST | Batch transaction scoring |
| `/metrics` | GET | Model performance metrics |
| `/train` | POST | Trigger model retraining with sample data |
| `/debug/sample-score` | GET | Sample transaction scoring for testing |

### 2.3 User Requirements
- **Fraud Analyst**: Needs real-time risk scores with explanations for transaction review decisions
- **ML Engineer**: Requires training pipeline with proper validation, drift detection, and model persistence
- **DevOps**: Needs health checks, model versioning, and reliable API endpoints
- **System Integrator**: Requires consistent API contract between Node.js backend and Python ML service

### 2.4 External Interface Requirements

#### 2.4.1 API Interface
- JSON request/response bodies for all endpoints
- POST `/score`: Accepts transaction data dict, returns `{riskScore, isFraud, confidence, explanation, recommendation}`
- POST `/score/batch`: Accepts array of transaction dicts, returns array of results
- GET `/metrics`: Returns model performance statistics
- GET `/health`: Simple health status

#### 2.4.2 Port Configuration
- **Primary ML Service**: Port 5001 (backend/ml_service)
- **AI Engine**: Port 5002 (avoiding conflict with Node.js)
- **Node.js Backend**: Port 5000
- All ports must be configurable via environment variables

#### 2.4.3 Model Persistence
- Formats: pickle for XGBoost/Isolation Forest/scaler, JSON for metrics
- Location: `models/` directory relative to service root
- Atomic writes with fallback on corruption
- Support model version tracking

### 2.5 Other Requirements

#### 2.5.1 Data Leakage Prevention
- Scaler must be fitted ONLY on training data (X_train)
- Train/test split must occur before any normalization
- PSI/KS drift detection must run between train and test distributions
- Zero tolerance for fitting scaler on test data

#### 2.5.2 Performance Requirements
- Single transaction inference: < 50ms latency
- Batch inference: throughput > 100 transactions/sec
- Model training completion: < 30 minutes on standard hardware
- Memory footprint: < 2GB RAM during inference

#### 2.5.3 Security Requirements
- Input validation on all API endpoints
- Rate limiting on scoring endpoints
- No exposure of model internals via API
- Secure model file permissions (read-only for production)

#### 2.5.4 Reliability Requirements
- 99.9% API availability
- Graceful degradation on model unavailability
- Fallback default risk score (0.5) on errors
- Atomic model retraining (no partial updates)

#### 2.5.5 Configuration Requirements
- Environment variables for:
  - Model paths (`MODEL_PATH`, `SCALER_PATH`, `ANOMALY_DETECTOR_PATH`)
  - Port numbers (`ML_SERVICE_PORT`, `AI_ENGINE_PORT`)
  - Thresholds (`FRAUD_THRESHOLD`, `REVIEW_THRESHOLD`, `BLOCK_THRESHOLD`)
  - Ensemble weights (`XGB_WEIGHT`, `ISO_WEIGHT`)
  - Drift detection thresholds (`PSI_THRESHOLD`, `KS_THRESHOLD`)

## 3. Specific Requirements

### 3.1 Functional Requirements (FR)

#### FR-001: Single Transaction Scoring
```
The system shall accept a transaction data object via POST /score and return:
- riskScore: float (0.0 to 1.0)
- isFraud: boolean (riskScore > threshold)
- confidence: float (0.0 to 1.0, fraud probability)
- explanation: string (human-readable risk factors)
- recommendation: string ('APPROVE'/'REVIEW'/'BLOCK')
- xgb_score: float (XGBoost probability)
- iso_score: float (Isolation Forest anomaly score)
```

#### FR-002: Batch Transaction Scoring
```
The system shall accept an array of transaction objects via POST /score/batch and return
an array of scoring results with the same schema as FR-001.
```

#### FR-003: Model Training Pipeline
```
The system shall accept labeled training data via POST /train and:
1. Split data into train/test (80/20, stratified)
2. Fit StandardScaler ONLY on training features
3. Train XGBoost with scale_pos_weight = legit_count/fraud_count
4. Train Isolation Forest with configurable contamination
5. Evaluate on unseen test set
6. Calculate PSI and KS-test for each feature
7. Persist all model artifacts (xgb_model.pkl, iso_forest_model.pkl, scaler.pkl, metrics.json, feature_names.pkl)
8. Return training metrics including AUC, precision, recall, f1
```

#### FR-004: Data Preparation
```
The system shall support dual-schema data preparation:
- IEEE-CIS E-Commerce: features from TransactionAmt, card1-DeviceType, identity fields
- ULB Credit Card: features from Amount, V1-V28 PCA components
- Engineer 15 features as specified in prepare_data.py engineer_features()
- Support both schema detection and feature mapping
- Output: training_data.csv, test_data.csv
```

#### FR-005: Health Check
```
GET /health shall return JSON: {"status": "healthy", "service": "fraud-detection-ml", "timestamp": iso8601}
```

#### FR-006: Model Metrics
```
GET /metrics shall return JSON with:
- model name, version, feature count, estimator count, status
- Algorithm list with weights and purposes
- Performance: accuracy, auc, precision, recall, f1, throughput
- lastUpdated timestamp
```

#### FR-007: Debug Sample Scoring
```
GET /debug/sample-score shall return a sample transaction with prediction
using predefined test data with all 15 features populated.
```

#### FR-008: Threshold Configuration
```
System shall support configurable thresholds via environment variables:
- BLOCK_THRESHOLD: risk score above which transaction is blocked (default: 0.7)
- REVIEW_THRESHOLD: risk score above which transaction requires review (default: 0.5)
- These must be alignable between backend/ml_service and ai-engine implementations
```

#### FR-009: Ensemble Weight Configuration
```
System shall support configurable ensemble weights:
- XGB_WEIGHT: XGBoost contribution to final risk score (default: 0.7)
- ISO_WEIGHT: Isolation Forest contribution to final risk score (default: 0.3)
- XGB_WEIGHT + ISO_WEIGHT must equal 1.0
- Weights must be consistent across backend/ml_service and ai-engine
```

#### FR-010: Drift Detection
```
System shall perform temporal drift detection between training and test distributions:
- Population Stability Index (PSI) per feature, average PSI reported
- KS-test (Kolmogorov-Smirnov) per feature, maximum statistic reported
- Drift flag when average PSI > 0.1 or KS statistic > 0.05
- Protocol: Strict Chronological Zero-Leakage (Nature 2026 methodology)
```

### 3.2 Non-Functional Requirements (NFR)

#### NFR-001: Inference Latency
- Single transaction: ≤ 50ms p99 latency
- Batch (10 transactions): ≤ 200ms total latency
- Cold start (model load): ≤ 5 seconds

#### NFR-002: Throughput
- ≥ 1000 transactions/second sustained throughput
- Batch endpoint: ≥ 100 transactions per request

#### NFR-003: Model Accuracy
- XGBoost AUC on unseen test set: ≥ 0.85
- Isolation Forest AUC: ≥ 0.80 (baseline)
- Combined ensemble AUC: ≥ 0.88

#### NFR-004: Reliability
- 99.9% monthly uptime for API endpoints
- Automatic model fallback on load failure
- Error responses within 500ms for all valid requests

#### NFR-005: Memory Efficiency
- Inference memory footprint: ≤ 500MB RAM
- Training memory footprint: ≤ 2GB RAM
- Model files: ≤ 500MB total disk space

#### NFR-006: Scalability
- Support concurrent scoring requests (tested: 50 simultaneous)
- Horizontal scaling support via stateless API design
- Configurable worker processes

#### NFR-007: Portability
- Windows and Linux compatibility
- Python 3.8+ compatibility
- pip-installable dependencies
- Docker container support (implied)

#### NFR-008: Security
- Input validation: reject malformed JSON, limit field sizes
- Rate limiting: max 100 requests/minute per IP
- HTTPS production deployment
- No credential leakage in error messages
- Model files not served via HTTP

### 3.3 Interface Control Requirements (ICR)

#### ICR-001: Node.js Backend Integration
```
The Node.js Express server (backend/server.js, port 5000) shall:
- Forward transaction scoring requests to backend/ml_service (port 5001)
- Maintain WebSocket narrative streaming via socket.io
- Pass through contextual boosts from fraudService.js:
  * mule rings: +0.40 to risk score
  * URL phishing: +0.35 to risk score
  * scam messages: +0.30 to risk score
- Handle port configuration via environment variable ML_SERVICE_PORT
- Fallback to direct Python invocation if API unavailable
```

#### ICR-002: AI Engine Integration
```
The ai-engine Flask application (port 5002) shall:
- Maintain API compatibility with backend/ml_service
- Support dynamic ensemble weight learning via Optuna
- Provide SHAP explainability at /explain endpoint
- Use joblib for model persistence (different from pickle)
- Support retraining via /retrain endpoint
- Pass through same threshold configuration
```

#### ICR-003: API Request/Response Format
```
All endpoints shall use JSON for request/response bodies.
Request body schema for /score:
{
  "transactionId": "string",
  "userId": "string",
  "amount": "float",
  "merchant": "string",
  "category": "string",
  "created_at": "ISO8601 datetime",
  "user_avg_amount": "float",
  "user_transaction_count": "float",
  "user_days_active": "float",
  "user_failed_attempts": "float",
  "merchant_risk_score": "float (0-1)",
  "is_new_merchant": "boolean",
  "is_new_device": "boolean",
  "location_change": "boolean",
  "velocity_score": "float (0-1)"
}

Response body schema for /score:
{
  "transactionId": "string",
  "riskScore": "float (0-1)",
  "isFraud": "boolean",
  "confidence": "float (0-1)",
  "explanation": "string",
  "recommendation": "APPROVE|REVIEW|BLOCK",
  "processingTime": "float (ms)",
  "timestamp": "ISO8601 datetime",
  "xgbScore": "float (0-1)",
  "isoScore": "float (0-1)"
}
```

#### ICR-004: Error Response Format
```
Error responses shall follow:
{
  "error": "string description",
  "timestamp": "ISO8601 datetime",
  "path": "request endpoint",
  "statusCode": "HTTP status code"
}
```

#### ICR-005: Model Artifact Contract
```
Model artifacts stored in models/ directory:
- xgb_model.pkl: pickle-serialized XGBClassifier
- iso_forest_model.pkl: pickle-serialized IsolationForest
- scaler.pkl: pickle-serialized StandardScaler
- metrics.json: JSON with performance metrics
- feature_names.pkl: pickle-serialized list of 15 feature names
- All artifacts must be loadable via joblib or pickle
- Atomic write pattern: write to temp file, then rename
```

### 3.4 Other Requirements (OR)

#### OR-001: Dual Implementation Compatibility
```
The consolidated backend/ml_service implementation shall maintain API compatibility
with existing ai-engine endpoints where possible, or provide a migration path
including:
- Consistent threshold values (BLOCK_THRESHOLD=0.7, REVIEW_THRESHOLD=0.5)
- Consistent ensemble weights (XGB_WEIGHT=0.7, ISO_WEIGHT=0.3)
- Consistent feature set (15 features, same names and order)
- Port separation: ai-engine=5002, backend/ml_service=5001
```

#### OR-002: Port Conflict Resolution
```
No two services shall bind to the same port. Current allocation:
- Node.js backend: port 5000
- AI engine: port 5002 (changed from 5000 to avoid conflict)
- Backend ML service: port 5001 (changed from 5000 to avoid conflict)
- All ports configurable via environment variables
- Health checks must verify correct port binding at startup
```

#### OR-003: Threshold Alignment
```
Ensure consistent threshold values across implementations:
- BLOCK_THRESHOLD: 0.7 (transactions above this are blocked)
- REVIEW_THRESHOLD: 0.5 (transactions between 0.5-0.7 require review)
- These values must be identical in backend/ml_service/api.py and ai-engine/app.py
- Thresholds configurable via environment variables FRAUD_THRESHOLD and REVIEW_THRESHOLD
- Default values documented and tested
```

#### OR-004: Persistence Format Consistency
```
Resolve joblib vs pickle incompatibility:
- backend/ml_service uses pickle for: xgb_model.pkl, iso_forest_model.pkl, scaler.pkl
- ai-engine uses joblib for: same artifacts
- Consolidated implementation shall use ONE format consistently
- If pickle: ensure cross-library compatibility
- If joblib: ensure sklearn compatibility
- Migration script provided for existing model files
- Format documented in deployment guide
```

#### OR-005: ISO Score Range Persistence
```
Add iso_score_range persistence to training pipeline:
- Track min/max iso_score values from training data
- Persist range alongside model for normalization
- Use in inference: normalize iso_score to [0, 1] using training range
- Store in metrics.json: iso_score_min, iso_score_max
- Ensure consistency between training and inference pipelines
```

#### OR-006: Feature Name Persistence
```
Persist feature names alongside model:
- Save feature_names.pkl during training
- Load feature_names at inference time
- Ensure column order consistency between train and predict
- Protect against feature order drift
- Validate feature names match expected schema on model load
```

#### OR-007: Drift Detection Artifacts
```
Persist drift detection results:
- PSI scores per feature in metrics.json
- KS-test statistics per feature in metrics.json
- Average PSI and max KS statistic
- Drift flag status (stable/moderate/significant)
- Last drift check timestamp
- Enable periodic drift re-evaluation on model retraining
```

#### OR-008: Training Data Provenance
```
Track training data source and characteristics:
- Dataset type: IEEE-CIS or ULB Credit Card
- Number of transactions
- Fraud rate percentage
- Date range of data
- Feature schema version
- Store in metadata alongside model artifacts
- Enable reproducibility audits
```

#### OR-009: API Versioning
```
All API responses shall include version information:
- Model version (e.g., "1.0")
- API version (e.g., "v1")
- Feature schema version
- Document version changes between deployments
- Maintain backward compatibility where possible
```

#### OR-010: Documentation Requirements
```
Maintain the following documentation:
- SRS.md (this file)
- ARCHITECTURAL_ANALYSIS.md (comparison of implementations)
- Deployment guide with port/configuration instructions
- API specification with request/response schemas
- Training pipeline documentation
- Model version changelog
- Troubleshooting guide for common issues
```