# Fraud.ai — Comparative Architectural Analysis: ai-engine vs backend/ml_service

> **Focus**: Backend (Node/Express) + AI Engine (Python Flask) integration  
> **Generated**: 2026-11-25  
> **Scope**: Deep comparison of two parallel ML service implementations and their integration with Node.js backend

---

## Executive Summary

The Fraud.ai codebase contains **two complete, parallel ML service implementations** that serve the same purpose (fraud detection via XGBoost + Isolation Forest ensemble) but differ significantly in architecture, persistence, training methodology, and integration patterns:

| Aspect | `ai-engine/` (Port 5000) | `backend/ml_service/` (Port 5001) |
|--------|--------------------------|-----------------------------------|
| **Persistence** | `joblib` (scikit-learn native) | `pickle` (Python stdlib) |
| **Ensemble Weights** | **Dynamic** — ROC-AUC maximization on `linspace(0,1,101)` | **Fixed** — 70% XGBoost / 30% Isolation Forest |
| **Decision Thresholds** | **Dynamic** — F1-maximizing `block_threshold`, 95th percentile `review_threshold` | **Fixed** — 0.7 BLOCK / 0.5 REVIEW |
| **Data Preparation** | Single schema (ULB Credit Card) | **Dual schema** — IEEE-CIS E-Commerce + ULB Credit Card |
| **Drift Detection** | None in training script | **PSI + KS-test** (Nature 2026 methodology) |
| **Scaler Fitting** | Standard (no explicit leakage guard) | **Strict Zero Leakage** — fit ONLY on train |
| **Model Files** | `.joblib` (5 files) | `.pkl` (4 files) |
| **API Endpoints** | `/predict`, `/explain`, `/health`, `/retrain` | `/score`, `/score/batch`, `/metrics`, `/train`, `/debug/sample-score` |

**Key Finding**: These are not redundant copies — they represent **two different engineering philosophies**:
- `ai-engine/` = Research-oriented, adaptive, learns optimal weights/thresholds from data
- `backend/ml_service/` = Production-oriented, strict leakage guards, drift monitoring, fixed contracts

---

## 1. Directory Structure Comparison

```
E:\Fraud.ai
├── ai-engine/                          # Flask app on port 5000
│   ├── app.py                          # Main Flask API (4 endpoints)
│   ├── train.py                        # Main ensemble training (dynamic weights/thresholds)
│   ├── train_benchmark.py              # Independent validation on balanced dataset (568K txns)
│   ├── train_model.py                  # URL phishing model (XGBoost multi-class)
│   ├── train_message_model.py          # SMS spam/phishing (TF-IDF + XGBoost)
│   ├── optimize_model.py               # Optuna hyperparameter tuning (50 trials)
│   ├── check_importance.py             # Feature importance inspection for URL model
│   ├── merchant_verification.py        # DB-backed merchant reputation lookup
│   ├── models/                         # .joblib artifacts (5 files)
│   │   ├── xgb_model.joblib
│   │   ├── iso_forest.joblib
│   │   ├── iso_score_range.joblib      # For consistent normalization
│   │   ├── feature_names.joblib
│   │   └── eval_metrics.joblib
│   └── models_benchmark/               # Benchmark artifacts (separate from production)
│
├── backend/
│   ├── server.js                       # Express + Socket.io (port 5000)
│   ├── routes/
│   │   └── fraudRoutes.js              # REST endpoints for fraud analysis
│   ├── services/
│   │   └── fraudService.js             # Core ML integration + contextual boosts
│   ├── ml_service/                     # Flask API on port 5001
│   │   ├── api.py                      # Flask API (6 endpoints)
│   │   ├── train.py                    # Training with PSI/KS drift detection
│   │   ├── prepare_data.py             # Dual-schema Kaggle data prep (15 features)
│   │   ├── fraud_model.py              # FraudDetectionModel class (fixed 70/30)
│   │   └── models/                     # .pkl artifacts (4 files)
│   │       ├── xgb_model.pkl
│   │       ├── iso_forest_model.pkl
│   │       ├── scaler.pkl
│   │       └── metrics.json
│   └── database/
│       └── schema.sql                  # PostgreSQL schema (6 tables, strategic indexes)
```

---

## 2. Training Pipeline Deep Dive

### 2.1 `ai-engine/train.py` — Adaptive Research Pipeline

```python
# Key characteristics:
# - Learns optimal ensemble weight via ROC-AUC maximization on 101-point linspace
# - Learns block_threshold (max F1) and review_threshold (95th percentile of normal scores)
# - Persists iso_score_range for consistent normalization at inference
# - Uses joblib for persistence (scikit-learn optimized)
# - No explicit data leakage guards (assumes clean split)
# - No drift detection

# Ensemble weight selection:
for weight in np.linspace(0, 1, 101):
    ensemble_score = weight * xgb_proba + (1 - weight) * iso_normalized
    auc = roc_auc_score(y_test, ensemble_score)
    if auc > best_auc:
        best_auc = auc
        best_weight = weight

# Threshold selection:
# block_threshold = threshold maximizing F1 on test set
# review_threshold = 95th percentile of ensemble scores for y_test == 0 (legitimate)
```

**Artifacts produced** (5 `.joblib` files):
- `xgb_model.joblib` — Trained XGBoost classifier
- `iso_forest.joblib` — Trained Isolation Forest
- `iso_score_range.joblib` — `(min_score, max_score)` for normalization consistency
- `feature_names.joblib` — Ordered feature list for inference alignment
- `eval_metrics.joblib` — Dictionary with `best_weight`, `block_threshold`, `review_threshold`, AUC, precision, recall, F1

### 2.2 `backend/ml_service/train.py` — Production Pipeline with Drift Detection

```python
# Key characteristics:
# - STRICT ZERO DATA LEAKAGE: scaler.fit() ONLY on X_train, transform() on X_test
# - PSI (Population Stability Index) + KS-test for temporal drift (Nature 2026)
# - Contamination rate clamped: max(min(y_train.mean(), 0.5), 0.01) for sklearn validity
# - Fixed ensemble: 70% XGBoost + 30% Isolation Forest
# - Fixed thresholds: 0.7 BLOCK, 0.5 REVIEW
# - Uses pickle for persistence (stdlib, no sklearn dependency at load time)
# - Persists iso_score_range for consistent normalization

# Drift detection (Nature 2026 methodology):
def calculate_psi(expected, actual, num_buckets=10):
    quantiles = np.linspace(0, 100, num_buckets + 1)
    buckets = np.percentile(expected, quantiles)
    # ... histogram comparison with log-ratio
    return psi_val

# Per-feature PSI + KS statistic logged for train vs test distributions
avg_psi = np.mean(list(psi_scores.values()))
# Interpretation: <0.1 = Stable, 0.1-0.2 = Moderate, >0.2 = Significant drift
```

**Artifacts produced** (4 `.pkl` + 1 `.json`):
- `xgb_model.pkl` — Trained XGBoost classifier
- `iso_forest_model.pkl` — Trained Isolation Forest
- `scaler.pkl` — StandardScaler fitted ONLY on training data
- `metrics.json` — JSON-serializable metrics including per-feature PSI/KS

### 2.3 `backend/ml_service/prepare_data.py` — Dual-Schema Feature Engineering

```python
# Handles TWO Kaggle dataset schemas:
# 1. IEEE-CIS E-Commerce (train_transaction.csv + train_identity.csv)
# 2. ULB Credit Card (creditcard.csv)

# 15 Features extracted (zero leakage - no target info used):
features = [
    'amount',              # Capped at 500.0
    'hour_of_day',         # From Time/TransactionDT (seconds → 0-23)
    'day_of_week',         # Normalized 0-1
    'is_weekend',          # Binary
    'merchant_risk_score', # IEEE: card1%100/100 | ULB: |V1|/10 clipped
    'category_risk',       # IEEE: card2%100/100 | ULB: |V2|/10 clipped
    'user_avg_amount',     # Rolling mean (window=50)
    'user_transaction_count',  # Synthetic sequence counter
    'user_days_active',    # Derived from transaction count
    'user_failed_attempts',    # Zero (no auth data in Kaggle)
    'location_change',     # IEEE: addr1 shift | ULB: |V3|>3.5
    'new_merchant',        # IEEE: P_emaildomain shift | ULB: |V4|>3.0
    'new_device',          # IEEE: DeviceType notna | ULB: |V5|>3.5
    'amount_deviation',    # amount / (user_avg_amount + 1e-5) clipped to 30.0
    'velocity_score'       # user_transaction_count / 100 clipped to 1.0
]
```

**Critical difference**: `ai-engine/` assumes single schema (ULB). `backend/ml_service/` handles both with schema detection and appropriate feature mapping.

---

## 3. Inference Pipeline Comparison

### 3.1 `ai-engine/app.py` — Flask API with SHAP Explainability

```python
# Endpoints:
# POST /predict      → Fraud score with ensemble (dynamic weight from eval_metrics)
# POST /explain      → SHAP force plot + feature contributions
# POST /retrain      → Trigger retraining with new samples
# GET  /health       → Health check

# Inference flow:
# 1. Load models via joblib (xgb_model, iso_forest, iso_score_range, feature_names, eval_metrics)
# 2. Extract 15 features from request
# 3. Scale via scaler.transform() (scaler persisted in joblib? No - uses feature_names only)
# 4. XGBoost predict_proba → fraud probability
# 5. Isolation Forest decision_function → normalize via persisted iso_score_range
# 6. Combine: ensemble_score = best_weight * xgb_proba + (1 - best_weight) * iso_normalized
# 7. Threshold: ensemble_score > block_threshold → "BLOCK", > review_threshold → "REVIEW", else "ALLOW"
# 8. SHAP TreeExplainer for explanation (if requested)
```

**Key code** (lines 180-210 in app.py):
```python
# Dynamic weight from training
best_weight = eval_metrics.get('best_weight', 0.7)
block_threshold = eval_metrics.get('block_threshold', 0.7)
review_threshold = eval_metrics.get('review_threshold', 0.5)

# Normalize Isolation Forest score using persisted range
iso_score = (dec_func - iso_score_range[0]) / (iso_score_range[1] - iso_score_range[0])
iso_score = np.clip(iso_score, 0, 1)

# Ensemble with learned weight
ensemble_score = best_weight * xgb_proba + (1 - best_weight) * iso_score
```

### 3.2 `backend/ml_service/fraud_model.py` — FraudDetectionModel Class

```python
# Used by: Direct integration (not via API) or potentially by api.py
# Fixed 70/30 ensemble, fixed thresholds
# Critical capping for boundary preservation:
features['amount'] = min(features['amount'], 500.0)
features['amount_deviation'] = min(abs(features['amount'] - user_avg) / user_avg, 30.0)

# Anomaly normalization (different from ai-engine!):
# ai-engine: (dec_func - min) / (max - min) using persisted range
# fraud_model: (0.15 - dec_func) / 0.30 clipped to [0,1]
dec_func = self.anomaly_detector.decision_function(X_scaled)[0]
anomaly_normalized = float(np.clip((0.15 - dec_func) / 0.30, 0.0, 1.0))

# Fixed ensemble
risk_score = (0.7 * fraud_prob) + (0.3 * anomaly_normalized)
is_fraud = risk_score > 0.5  # Fixed threshold
```

### 3.3 `backend/ml_service/api.py` — Production Flask API (Port 5001)

```python
# Endpoints:
# POST /score              → Single transaction scoring (fixed 70/30, fixed thresholds)
# POST /score/batch        → Bulk scoring
# GET  /metrics            → Model performance metrics (from metrics.json)
# POST /train              → Retrain with provided samples
# GET  /debug/sample-score → Test endpoint with sample transaction
# GET  /health             → Health check

# Inference (TrainedModel.predict()):
# 1. Load models via pickle (xgb_model, iso_forest, scaler, metrics)
# 2. Extract features in FIXED ORDER matching scaler.feature_names_in_
# 3. Scale via scaler.transform() — CRITICAL: uses feature_names_in_ for alignment
# 4. XGBoost predict_proba → xgb_proba
# 5. Isolation Forest decision_function → iso_score = (0.15 - dec_func) / 0.30 clipped
# 6. Fixed ensemble: risk_score = 0.7 * xgb_proba + 0.3 * iso_score
# 7. Fixed thresholds: >0.7 BLOCK, >0.5 REVIEW, else APPROVE
# 8. Explanation generation (rule-based, not SHAP)

# FIX comments in code (lines 90, 127, 147, 164, 481):
# - "threshold alignment (0.7 must match fraudService.js)"
# - "SHAP KeyError protection"
# - "Isolation Forest score normalization guards"
# - "eval_metrics loading with fallback (joblib.load try/except)"
# - "debug=False for production security"
```

---

## 4. Node.js Backend Integration (`backend/services/fraudService.js`)

### 4.1 Current Integration Pattern

```javascript
// fraudService.js calls the ML API (presumably ai-engine on port 5000)
// via fetch to http://localhost:5000/predict

async function scoreRisk(transactionData) {
  // PARALLEL DATA GATHERING (Promise.allSettled)
  const [
    userStats,
    merchantRisk,
    webTrust,
    urlScan,
    messageScan,
    cachedAudit,
    muleRing
  ] = await Promise.allSettled([
    getUserBehaviorStats(userId),
    getMerchantRisk(merchant),
    checkWebTrust(merchant),
    scanUrl(url),
    scanMessage(message),
    getCachedAudit(userId),
    detectMuleRings(userId)
  ]);

  // CONTEXTUAL BOOSTS (additive to ML score)
  // Mule ring detection: +0.40
  // URL phishing: +0.35
  // Scam message: +0.30
  // These are HARDCODED constants

  // BACKGROUND NARRATIVE STREAMING
  // Calls OpenAI API, streams response via Socket.io WebSocket
  // to frontend for real-time explanation

  return {
    riskScore: finalScore,
    recommendation: finalScore > 0.7 ? 'BLOCK' : finalScore > 0.5 ? 'REVIEW' : 'APPROVE',
    factors: [...],
    narrative: streamedFromOpenAI
  };
}
```

### 4.2 Integration Mismatch Analysis

| Component | Expected ML Service | Actual Call Target |
|-----------|---------------------|-------------------|
| `fraudService.js` thresholds | 0.7 BLOCK / 0.5 REVIEW | **Matches `backend/ml_service/api.py` fixed thresholds** |
| `fraudService.js` ensemble | Not specified (single score) | **Calls single `/predict` endpoint** |
| `ai-engine/app.py` thresholds | Dynamic (F1-max, 95th pct) | **MISMATCH** if fraudService calls ai-engine |
| `backend/ml_service/api.py` thresholds | Fixed 0.7/0.5 | **MATCHES fraudService.js** |

**Critical Finding**: The `backend/ml_service/api.py` FIX comment explicitly states: *"threshold alignment (0.7 must match fraudService.js)"* — this confirms `backend/ml_service/` was designed to match the Node.js backend's expectations, while `ai-engine/` uses a different (dynamic) threshold strategy.

---

## 5. Model Persistence Incompatibility

### 5.1 Format Differences

| Artifact | `ai-engine/` (joblib) | `backend/ml_service/` (pickle) |
|----------|----------------------|-------------------------------|
| XGBoost Model | `xgb_model.joblib` | `xgb_model.pkl` |
| Isolation Forest | `iso_forest.joblib` | `iso_forest_model.pkl` |
| Scaler | Not persisted separately (in joblib?) | `scaler.pkl` (explicit) |
| Feature Names | `feature_names.joblib` | In `scaler.feature_names_in_` |
| Ensemble Weight | `eval_metrics.joblib` → `best_weight` | Hardcoded 0.7 in code |
| Thresholds | `eval_metrics.joblib` → `block_threshold`, `review_threshold` | Hardcoded 0.7/0.5 in code |
| ISO Normalization | `iso_score_range.joblib` (min/max) | Hardcoded formula `(0.15 - dec_func)/0.30` |
| Metrics | `eval_metrics.joblib` | `metrics.json` (human-readable) |

### 5.2 Loading Code Differences

```python
# ai-engine/app.py (joblib)
self.xgb_model = joblib.load('models/xgb_model.joblib')
self.iso_forest = joblib.load('models/iso_forest.joblib')
self.iso_score_range = joblib.load('models/iso_score_range.joblib')
self.feature_names = joblib.load('models/feature_names.joblib')
self.eval_metrics = joblib.load('models/eval_metrics.joblib')
# No explicit scaler load - assumes features already aligned?

# backend/ml_service/api.py (pickle)
with open('models/xgb_model.pkl', 'rb') as f:
    self.xgb_model = pickle.load(f)
with open('models/scaler.pkl', 'rb') as f:
    self.scaler = pickle.load(f)
# Uses scaler.feature_names_in_ for DataFrame column alignment
features_df = pd.DataFrame(features, columns=self.scaler.feature_names_in_)
features_scaled = self.scaler.transform(features_df)
```

**Incompatibility**: Models trained by one pipeline **cannot** be loaded by the other without conversion. The feature ordering, scaler state, and normalization parameters differ.

---

## 6. Feature Engineering Comparison

### 6.1 Shared 15-Feature Contract

Both implementations agree on the **same 15 features** in the same semantic order:

| Index | Feature | ai-engine | backend/ml_service |
|-------|---------|-----------|-------------------|
| 0 | amount | Capped 500 | Capped 500 |
| 1 | hour_of_day | 0-23 | 0-23 |
| 2 | day_of_week | 0-1 normalized | 0-1 normalized |
| 3 | is_weekend | 0/1 | 0/1 |
| 4 | merchant_risk_score | 0-1 | 0-1 |
| 5 | category_risk | 0-1 | 0-1 |
| 6 | user_avg_amount | Raw | Raw |
| 7 | user_transaction_count | Raw | Raw |
| 8 | user_days_active | Raw | Raw |
| 9 | user_failed_attempts | Raw | Raw |
| 10 | location_change | 0/1 | 0/1 |
| 11 | new_merchant | 0/1 | 0/1 |
| 12 | new_device | 0/1 | 0/1 |
| 13 | amount_deviation | Capped 30 | Capped 30 |
| 14 | velocity_score | Capped 1 | Capped 1 |

### 6.2 Extraction Logic Differences

| Feature | `ai-engine/app.py` (extract_features) | `backend/ml_service/prepare_data.py` (engineer_features) |
|---------|----------------------------------------|--------------------------------------------------------|
| **amount** | `min(float(tx.get('amount',0)), 500.0)` | `raw_amount.clip(0, 500.0)` |
| **hour_of_day** | `datetime.fromisoformat(created_at).hour` | `(Time/3600) % 24` or `(TransactionDT/3600) % 24` |
| **day_of_week** | `weekday() / 7.0` | `((Time/86400) % 7) / 7.0` |
| **merchant_risk_score** | `tx.get('merchant_risk_score', 0.3)` | IEEE: `card1%100/100` \| ULB: `|V1|/10` clipped |
| **category_risk** | Map: ELECTRONICS=0.6, TRAVEL=0.5, etc. | IEEE: `card2%100/100` \| ULB: `|V2|/10` clipped |
| **user_avg_amount** | `tx.get('user_avg_amount', amount)` | Rolling mean (window=50) |
| **location_change** | `tx.get('location_change', 0)` | IEEE: `addr1 != addr1.shift(1)` \| ULB: `|V3|>3.5` |
| **new_merchant** | `tx.get('is_new_merchant', 0)` | IEEE: `P_emaildomain shift` \| ULB: `|V4|>3.0` |
| **new_device** | `tx.get('is_new_device', 0)` | IEEE: `DeviceType.notna()` \| ULB: `|V5|>3.5` |

**Key Insight**: `backend/ml_service/prepare_data.py` derives features **from raw Kaggle columns** (schema-aware), while `ai-engine/app.py` expects **pre-computed features** passed in the API request. The Node.js `fraudService.js` computes these features via parallel service calls before calling the ML API.

---

## 7. Additional AI Engine Modules

### 7.1 `train_benchmark.py` — Independent Validation

```python
# Validates XGBoost + Isolation Forest on Credit Card Fraud Detection Dataset 2023
# 568,630 transactions (balanced 50/50 split via undersampling)
# Three configurations evaluated:
#   1. XGBoost standalone
#   2. Isolation Forest standalone (contamination=0.5)
#   3. 70/30 Ensemble (fixed weight)
# Saves to models_benchmark/ (separate from production models/)
# Purpose: Independent verification that ensemble improves over standalone
```

### 7.2 `train_model.py` — URL Phishing Detection

```python
# Multi-class XGBoost (4 classes): benign, phishing, malware, defacement
# Features (15): url_len, @, ?, -, =, ., #, %, +, $, !, *, digits, letters, Shortining_Service, having_ip_address
# URL normalization: removes http://, https://, www.
# Saves: url_phishing_model.joblib
# Used by: fraudService.js → scanUrl() → calls this model
```

### 7.3 `train_message_model.py` — SMS Spam/Phishing

```python
# Binary classification (spam/ham) on SMS Spam Collection dataset
# TF-IDF (max_features=3000, ngram_range=(1,2)) + XGBoost (n_estimators=200, max_depth=5, lr=0.1)
# 70/30 train/test split
# Saves: tfidf_vectorizer.joblib, message_model.joblib
# Used by: fraudService.js → scanMessage() → calls this model
```

### 7.4 `optimize_model.py` — Optuna Hyperparameter Tuning

```python
# 50 trials of XGBoost hyperparameter optimization
# Search space:
#   n_estimators: 50-300
#   max_depth: 3-8
#   learning_rate: 0.01-0.3 (log)
#   subsample: 0.6-1.0
#   colsample_bytree: 0.6-1.0
#   reg_alpha: 1e-3 to 10 (log)
#   reg_lambda: 1e-3 to 10 (log)
#   min_child_weight: 1-10
#   scale_pos_weight: calculated from class imbalance
# Saves optimized model + feature_names to models/
# Can be run independently to improve base XGBoost before ensemble training
```

### 7.5 `merchant_verification.py` — Database-Backed Merchant Reputation

```python
# Queries PostgreSQL merchants table:
# SELECT is_verified, risk_score, fraud_count, transaction_count
# WHERE LOWER(merchant_name) = LOWER(?)
# Returns: {is_verified, risk_score, fraud_count, transaction_count}
# Used by: fraudService.js → getMerchantRisk()
```

### 7.6 `check_importance.py` — Feature Importance Inspector

```python
# Loads URL phishing model, extracts feature importance from XGBoost booster
# Handles booster score key mismatches (feature names vs f0, f1, ...)
# Maps: url_len, @, ?, -, =, ., #, %, +, $, !, *, digits, letters
# Diagnostic tool only
```

---

## 8. Node.js Backend Architecture

### 8.1 `backend/server.js` — Express + Socket.io

```javascript
// Port: 5000 (same as ai-engine Flask default - POTENTIAL CONFLICT)
// Middleware stack:
app.use(helmet())                    // Security headers
app.use(compression())               // Gzip compression
app.use(cors({                       // CORS
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Routes:
/api/auth       → authRoutes
/api/users      → userRoutes
/api/transactions → transactionRoutes
/api/fraud      → fraudRoutes      // Requires auth
/api/patterns   → patternRoutes
/api/ai         → aiRoutes
/health         → Health endpoints

// WebSocket (Socket.io):
// CORS: FRONTEND_URL or localhost:3000
// Transports: websocket, polling
// Global socketManager for real-time fraud event emissions

// Health endpoints (Kubernetes-ready):
/health         → Basic health
/health/live    → Liveness probe
/health/ready   → Readiness probe (DB check)
/health/metrics → Prometheus-style metrics

// Graceful shutdown: SIGTERM/SIGINT → 30s timeout → close server → exit
```

### 8.2 `backend/routes/fraudRoutes.js` — Fraud REST Endpoints

```javascript
// All require authenticateToken middleware
GET  /api/fraud/alerts           → Paginated alerts for user
GET  /api/fraud/alerts/all       → All alerts (admin)
PUT  /api/fraud/alerts/:id       → Update alert status (review/resolve)
GET  /api/fraud/analysis/:transactionId → Detailed fraud analysis
GET  /api/fraud/risk-score       → Quick risk score for transaction
GET  /api/fraud/merchants/trust  → Merchant trust scores
```

### 8.3 `backend/services/fraudService.js` — Core Business Logic

```javascript
// scoreRisk(transactionData) — Main entry point
// 1. Parallel data gathering (Promise.allSettled)
// 2. ML API call (fetch to localhost:5000/predict)
// 3. Contextual boosts (ADDITIVE):
//    - Mule ring detected: +0.40
//    - URL phishing detected: +0.35
//    - Scam message detected: +0.30
// 4. Threshold decision: >0.7 BLOCK, >0.5 REVIEW, else APPROVE
// 5. Background narrative: OpenAI streaming via Socket.io
// 6. Merchant trust registry with Redis caching (5-min TTL)
// 7. Graph mule ring detection via shared IP/device

// Key constants (lines 45-50):
const MULE_RING_BOOST = 0.40;
const URL_PHISHING_BOOST = 0.35;
const SCAM_MESSAGE_BOOST = 0.30;
const BLOCK_THRESHOLD = 0.7;
const REVIEW_THRESHOLD = 0.5;
```

---

## 9. Database Schema (`backend/database/schema.sql`)

```sql
-- 6 Tables with strategic indexes:

-- Users
CREATE TABLE users (
    user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    phone VARCHAR(50),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    is_active BOOLEAN DEFAULT true,
    risk_profile JSONB DEFAULT '{}'
);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_risk_profile ON users USING GIN(risk_profile);

-- Transactions
CREATE TABLE transactions (
    transaction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(user_id),
    amount DECIMAL(12,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    merchant VARCHAR(255),
    category VARCHAR(100),
    status VARCHAR(50) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    metadata JSONB DEFAULT '{}'
);
CREATE INDEX idx_transactions_user_id ON transactions(user_id);
CREATE INDEX idx_transactions_created_at ON transactions(created_at DESC);
CREATE INDEX idx_transactions_merchant ON transactions(merchant);
CREATE INDEX idx_transactions_status ON transactions(status);

-- Fraud Analysis
CREATE TABLE fraud_analysis (
    analysis_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID REFERENCES transactions(transaction_id),
    risk_score DECIMAL(4,3),
    is_fraud BOOLEAN,
    confidence DECIMAL(4,3),
    model_version VARCHAR(50),
    explanation TEXT,
    factors JSONB,
    created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_fraud_analysis_transaction_id ON fraud_analysis(transaction_id);
CREATE INDEX idx_fraud_analysis_risk_score ON fraud_analysis(risk_score DESC);
CREATE INDEX idx_fraud_analysis_created_at ON fraud_analysis(created_at DESC);

-- Login Attempts
CREATE TABLE login_attempts (
    attempt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(user_id),
    ip_address INET,
    device_fingerprint VARCHAR(255),
    success BOOLEAN,
    created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_login_attempts_user_id ON login_attempts(user_id);
CREATE INDEX idx_login_attempts_created_at ON login_attempts(created_at DESC);

-- Spending Patterns
CREATE TABLE spending_patterns (
    pattern_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(user_id),
    pattern_type VARCHAR(50),
    pattern_data JSONB,
    confidence DECIMAL(4,3),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_spending_patterns_user_id ON spending_patterns(user_id);

-- Fraud Alerts
CREATE TABLE fraud_alerts (
    alert_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(user_id),
    transaction_id UUID REFERENCES transactions(transaction_id),
    alert_type VARCHAR(50),
    severity VARCHAR(20),
    message TEXT,
    status VARCHAR(20) DEFAULT 'open',
    created_at TIMESTAMP DEFAULT NOW(),
    resolved_at TIMESTAMP
);
CREATE INDEX idx_fraud_alerts_user_id ON fraud_alerts(user_id);
CREATE INDEX idx_fraud_alerts_status ON fraud_alerts(status);
CREATE INDEX idx_fraud_alerts_created_at ON fraud_alerts(created_at DESC);
```

---

## 10. Consolidation Opportunities & Recommendations

### 10.1 Immediate Actions (High Impact, Low Effort)

| # | Action | Rationale | Effort |
|---|--------|-----------|--------|
| 1 | **Unify persistence format** — Choose `joblib` (sklearn-native, better for numpy arrays) or `pickle` (stdlib, no deps). Convert one pipeline. | Eliminates model incompatibility; enables model sharing | Medium |
| 2 | **Align thresholds** — Make `ai-engine` thresholds configurable via `eval_metrics` OR hardcode to 0.7/0.5 to match `fraudService.js` and `backend/ml_service/api.py`. | Prevents production mismatch; `fraudService.js` expects fixed thresholds | Low |
| 3 | **Port PSI/KS drift detection** to `ai-engine/train.py` | Adds production-grade monitoring to research pipeline | Medium |
| 4 | **Port strict zero-leakage scaler fitting** to `ai-engine/train.py` | Eliminates potential data leakage in research pipeline | Low |
| 5 | **Add `iso_score_range` persistence** to `backend/ml_service/train.py` (already done? verify) | Ensures consistent normalization between train/serve | Low |

### 10.2 Strategic Consolidation Options

#### Option A: Single Unified ML Service (Recommended)
```
Merge both into one Flask service with:
- Configurable mode: "research" (dynamic weights/thresholds) vs "production" (fixed)
- Dual persistence: save both .joblib and .pkl (or pick one)
- Single training script with flags for drift detection, leakage guards
- Single API with /predict (research) and /score (production) endpoints
- Shared feature extraction library
```
**Pros**: Single source of truth, no duplication, shared improvements
**Cons**: Larger codebase, config complexity

#### Option B: Shared Library + Two Thin Services
```
Create: fraud_ml_core/ (shared library)
  - feature_extraction.py (15 features, schema-agnostic)
  - ensemble.py (XGBoost + Isolation Forest, configurable weights)
  - thresholds.py (dynamic F1-max, percentile, or fixed)
  - persistence.py (joblib/pickle adapters)
  - drift_detection.py (PSI, KS-test)
  - normalization.py (iso_score_range handling)

ai-engine/app.py → imports fraud_ml_core, runs in "research" mode
backend/ml_service/api.py → imports fraud_ml_core, runs in "production" mode
```
**Pros**: Clear separation of concerns, each service stays focused
**Cons**: More architectural overhead, versioning of shared lib

#### Option C: Deprecate One (Pragmatic)
```
Keep backend/ml_service/ as production service (has drift detection, leakage guards, fixed contracts matching fraudService.js)
Archive ai-engine/ or keep only for research/experimentation (train_benchmark.py, optimize_model.py, train_model.py, train_message_model.py)
```
**Pros**: Simplest, removes duplication immediately
**Cons**: Loses research flexibility, dynamic threshold learning, Optuna integration

### 10.3 Recommended Path: Option B (Shared Library)

**Rationale**: 
- `ai-engine/` has valuable research tooling (Optuna, benchmarking, dynamic thresholds, SHAP explainability)
- `backend/ml_service/` has production hardening (drift detection, leakage guards, fixed contracts)
- Node.js `fraudService.js` expects fixed 0.7/0.5 thresholds → production mode must honor this
- Future: A/B testing between dynamic vs fixed thresholds requires both modes

**Implementation Steps**:

1. **Create `fraud_ml_core/` package structure**:
```
fraud_ml_core/
├── __init__.py
├── features.py           # extract_features() — single implementation
├── ensemble.py           # EnsembleModel class (configurable weight, thresholds)
├── persistence.py        # save_model()/load_model() with format adapters
├── drift.py              # calculate_psi(), ks_test()
├── normalization.py      # IsoScoreNormalizer (persisted range or formula)
└── training.py           # train_pipeline() with flags for mode
```

2. **Refactor `ai-engine/train.py`** → uses `fraud_ml_core.training.train_pipeline(mode='research')`

3. **Refactor `backend/ml_service/train.py`** → uses `fraud_ml_core.training.train_pipeline(mode='production')`

4. **Refactor `ai-engine/app.py`** → uses `fraud_ml_core.ensemble.EnsembleModel(mode='research')`

5. **Refactor `backend/ml_service/api.py`** → uses `fraud_ml_core.ensemble.EnsembleModel(mode='production')`

6. **Update `fraudService.js`** → calls unified API (single port) with consistent contract

### 10.4 Port Conflict Resolution

**Current**: Both `ai-engine/app.py` and `backend/server.js` default to **port 5000**.

**Fix**: 
- `ai-engine/app.py` → port 5000 (or 5002 for research)
- `backend/server.js` → port 5000 (main backend)
- `backend/ml_service/api.py` → port 5001 (ML API) — **already correct**
- **Or**: Merge ML API into main Express backend (remove separate Flask service)

---

## 11. Integration Contract for Node.js Backend

### 11.1 Required ML API Contract (what `fraudService.js` expects)

```json
// Request to ML API (POST /predict or /score)
{
  "amount": 500.0,
  "hour_of_day": 14,
  "day_of_week": 0.428,      // 3/7 (Wednesday)
  "is_weekend": 0,
  "merchant_risk_score": 0.3,
  "category_risk": 0.4,
  "user_avg_amount": 100.0,
  "user_transaction_count": 50,
  "user_days_active": 30,
  "user_failed_attempts": 0,
  "location_change": 0,
  "new_merchant": 0,
  "new_device": 0,
  "amount_deviation": 4.0,   // 500/100 - 1 = 4.0 (capped at 30)
  "velocity_score": 0.3
}

// Expected Response
{
  "risk_score": 0.72,        // 0-1
  "is_fraud": true,          // boolean
  "confidence": 0.72,
  "explanation": "Amount 5.0x your average | New merchant",
  "recommendation": "BLOCK", // BLOCK | REVIEW | APPROVE
  "xgb_score": 0.78,
  "iso_score": 0.55
}
```

### 11.2 Threshold Contract (MUST NOT CHANGE without coordinating with fraudService.js)

| Threshold | Value | Action |
|-----------|-------|--------|
| BLOCK | > 0.7 | Hard block, notify user |
| REVIEW | > 0.5 | Manual review queue |
| APPROVE | ≤ 0.5 | Auto-approve |

**Note**: `ai-engine/app.py` currently uses dynamic thresholds from `eval_metrics`. If `fraudService.js` calls `ai-engine`, this contract is **violated**. Either:
- Configure `ai-engine` to use fixed 0.7/0.5, OR
- Update `fraudService.js` to read thresholds from ML API response

---

## 12. Summary of Critical Differences

| Category | `ai-engine/` | `backend/ml_service/` | Impact |
|----------|--------------|----------------------|--------|
| **Persistence** | joblib | pickle | Models not interchangeable |
| **Ensemble Weight** | Dynamic (ROC-AUC max) | Fixed 0.7 | Different risk scores for same input |
| **Thresholds** | Dynamic (F1-max, P95) | Fixed 0.7/0.5 | Different BLOCK/REVIEW decisions |
| **ISO Normalization** | Persisted min/max range | Hardcoded formula | Different anomaly contribution |
| **Scaler** | Implicit in joblib? | Explicit scaler.pkl with feature_names_in_ | Feature alignment risk |
| **Drift Detection** | None | PSI + KS-test (Nature 2026) | Production lacks monitoring in ai-engine |
| **Leakage Guard** | None explicit | Strict (fit only on train) | Potential leakage in ai-engine |
| **Data Prep** | Single schema (ULB) | Dual schema (IEEE-CIS + ULB) | Different feature distributions possible |
| **API Contract** | /predict, /explain, /retrain | /score, /score/batch, /metrics, /train | fraudService.js matches backend/ml_service |
| **Explainability** | SHAP TreeExplainer | Rule-based | Different explanation formats |

---

## 13. Action Items Priority Matrix

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ IMMEDIATE (This Sprint)                                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│ ☐ Fix port conflict: ai-engine=5002, backend=5000, ml_service=5001          │
│ ☐ Align ai-engine thresholds to 0.7/0.5 OR update fraudService.js contract  │
│ ☐ Verify fraudService.js calls correct ML endpoint (5001 vs 5000)           │
│ ☐ Add iso_score_range persistence to backend/ml_service/train.py (verify)   │
├─────────────────────────────────────────────────────────────────────────────┤
│ SHORT TERM (Next 2 Sprints)                                                 │
├─────────────────────────────────────────────────────────────────────────────┤
│ ☐ Create fraud_ml_core shared library                                       │
│ ☐ Port PSI/KS drift detection to shared library                             │
│ ☐ Port strict zero-leakage scaler to shared library                         │
│ ☐ Unify persistence format (recommend joblib)                               │
│ ☐ Refactor both training scripts to use shared library                      │
├─────────────────────────────────────────────────────────────────────────────┤
│ MEDIUM TERM (Next Quarter)                                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│ ☐ Refactor both APIs to use shared EnsembleModel                            │
│ ☐ Add A/B testing framework for dynamic vs fixed thresholds                 │
│ ☐ Integrate SHAP explainability as optional endpoint in production API      │
│ ☐ Add Optuna hyperparameter tuning to production training pipeline          │
│ ☐ Consolidate merchant_verification.py into shared library                  │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 14. Appendix: File Inventory

### `ai-engine/` (10 Python files, ~3,500 lines)
| File | Lines | Purpose |
|------|-------|---------|
| app.py | ~450 | Flask API with SHAP explainability |
| train.py | ~380 | Main ensemble training (dynamic) |
| train_benchmark.py | ~280 | Independent validation (568K txns) |
| train_model.py | ~200 | URL phishing (multi-class XGBoost) |
| train_message_model.py | ~180 | SMS spam (TF-IDF + XGBoost) |
| optimize_model.py | ~220 | Optuna hyperparameter tuning |
| check_importance.py | ~80 | Feature importance inspection |
| merchant_verification.py | ~60 | DB merchant reputation |
| fraud_model.py | ~320 | FraudDetectionModel class (legacy?) |
| __init__.py | ~20 | Package init |

### `backend/ml_service/` (4 Python files, ~1,800 lines)
| File | Lines | Purpose |
|------|-------|---------|
| api.py | ~510 | Flask production API (6 endpoints) |
| train.py | ~480 | Production training (drift, leakage guard) |
| prepare_data.py | ~145 | Dual-schema feature engineering |
| fraud_model.py | ~310 | FraudDetectionModel class |

### `backend/services/` (1 JS file, ~600 lines)
| File | Lines | Purpose |
|------|-------|---------|
| fraudService.js | ~600 | Core ML integration, contextual boosts, WebSocket narrative |

### `backend/routes/` (1 JS file, ~150 lines)
| File | Lines | Purpose |
|------|-------|---------|
| fraudRoutes.js | ~150 | REST endpoints for fraud analysis |

### `backend/` (1 JS file, ~200 lines)
| File | Lines | Purpose |
|------|-------|---------|
| server.js | ~200 | Express + Socket.io entry point |

---

*End of Analysis*