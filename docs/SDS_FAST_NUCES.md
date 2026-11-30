# Software Design Specification
## Fraud.ai — Real-Time Financial Fraud, APP Scam & Mule-Ring Detection Platform

**Version:** 1.0  

| Field | Value |
|---|---|
| **Project Code** | FYP-FRAUD-AI-2026 |
| **Supervisor** | [Supervisor Name] |
| **Co-Supervisor** | N/A |
| **Project Team** | [Student Name – Student ID] |
| **Submission Date** | 29 November 2026 |

**FAST School of Computing**  
**National University of Computer and Emerging Sciences, Karachi Campus**

---

## Document Information

| Field | Value |
|---|---|
| **Customer** | Banking & FinTech Fraud Operations / FYP Evaluation Committee |
| **Project** | Fraud.ai |
| **Document** | Software Design Specification |
| **Document Version** | 1.0 |
| **Related SRS Version** | 1.0 ([SRS_FAST_NUCES.md](file:///e:/Fraud.ai/docs/SRS_FAST_NUCES.md)) |
| **Status** | Reviewed |
| **Author(s)** | Project Team |
| **Approver(s)** | [Supervisor Name] |
| **Issue Date** | 29/11/2026 |
| **Document Location** | `e:\Fraud.ai\docs\SDS_FAST_NUCES.md` |

## Document History

| Version | Name of Person | Date | Description of Change |
|---|---|---|---|
| 1.0 | Project Team | 29/11/2026 | Initial SDS covering unified `Fraud.ai` services, `fraud_ml_core`, APP cooling-off, and Mule Network models. |

## Document Sign-Off

| Version | Sign-off Authority | Signature | Sign-off Date |
|---|---|---|---|
| 1.0 | Supervisor | | |

## Definitions, Acronyms and Abbreviations

| Term | Description |
|---|---|
| **SDS** | Software Design Specification |
| **BFS** | Breadth-First Search (used in 2-hop mule ring clustering) |
| **DTO** | Data Transfer Object (JSON request/response payloads) |
| **Circuit Breaker** | Failover pattern switching NVIDIA NIM → Hugging Face → Local Ollama |
| **Core Library** | `fraud_ml_core` Python package shared by `ml_service` and `ai-engine` |

---

## 1. Introduction

### 1.1 Purpose of Document
This Software Design Specification (SDS) describes how **Fraud.ai** is architected and designed to satisfy the functional and non-functional requirements defined in **SRS v1.0**. It is intended for developers implementing modules, QA engineers writing tests, and reviewers evaluating architectural soundness.

### 1.2 Intended Audience
Supervisor, project team, FYP evaluation committee, and future maintainers.

### 1.3 Project Overview
**Fraud.ai** is a real-time financial crime defense platform combining tabular transaction fraud detection, Pakistan-specific money-mule network classification, 2-hop ring clustering, APP scam coercion cooling-off holds, URL/SMS phishing scanners, and LLM-assisted investigation (refer to SRS §2 for full context).

### 1.4 Scope of the Design
This SDS covers the full software design of the React web client, React Native mobile client, Node.js Express + Socket.IO gateway (`5000`), Python `ml_service` (`5001`), Python `ai-engine` (`5002`), shared `fraud_ml_core` library, and PostgreSQL/Redis data layer.

### 1.5 Document Conventions and References
- Diagrams use UML 2.x semantics rendered in Mermaid.
- Depends on: `docs/SRS_FAST_NUCES.md` (v1.0), `ARCHITECTURAL_ANALYSIS.md`, and IEEE Std 1016-2009.

---

## 2. Design Considerations

### 2.1 Assumptions and Dependencies
- Node.js v18+ and Python 3.12+ (`.venv`) run on the host or container network.
- `ml_service` (`5001`) and `ai-engine` (`5002`) resolve `fraud_ml_core` via `REPO_ROOT` on `sys.path`.
- Redis is optional in development; `cacheService` automatically switches to an in-memory `Map` after 3 failed connection attempts.

### 2.2 Design Constraints
- Port isolation: Express (`5000`), `ml_service` (`5001`), `ai-engine` (`5002`).
- Low-latency budget: `< 32 ms` for mule/URL/message inference and `~30 ms` median for transaction scoring.
- Strict zero-leakage training (`StandardScaler` and `iso_score_range` fitted only on `X_train`).

### 2.3 Design Goals and Principles

| Quality Goal | Priority | How the Design Supports It |
|---|---|---|
| **Security & Correctness** | 1 | JWT + bcrypt, rate limiters, `debug=False` in Flask, `fraud_ml_core` shared threshold contracts (`0.5`/`0.7`). |
| **Low Latency** | 2 | `Promise.allSettled` / `Promise.all` parallel data gathering in `fraudService.js`; in-process XGBoost inference without per-request SHAP in `ml_service`. |
| **Fault Tolerance** | 3 | `fallbackScore` when `ml_service` is down; deterministic mule rules when `/score-mule` is offline; 3-tier LLM circuit breaker; Redis memory fallback. |
| **Maintainability** | 4 | Modular MVC + Service layer in Express; shared `fraud_ml_core` package eliminating duplicated Python scoring rules. |

### 2.4 Risks and Volatile Areas

| Risk / Volatile Area | Impact | Design Mitigation |
|---|---|---|
| Concept drift & delayed fraud labels | H | PSI/KS drift tracking in `train.py`; Isolation Forest + `clusterMuleRing` unsupervised signals. |
| External LLM API downtime / rate limits | M | 3-tier circuit breaker (NVIDIA NIM → Hugging Face → local Ollama) + deterministic fallback SAR. |
| Redis / Python service unavailability | H | In-memory cache fallback + `mlService.fallbackScore` + rule fallback in `muleGraphService`. |
| Schema drift between research & production | M | `fraud_ml_core.extract_transaction_features` parameterizes `0_6` vs `0_1` weekday scaling. |

---

## 3. System Architecture

### 3.1 System Level Architecture

```mermaid
flowchart TB
    subgraph Clients
        Web["frontend/ (React SPA)"]
        Mobile["mobile_rn/ (React Native)"]
    end

    subgraph Gateway["Node.js Backend (:5000)"]
        Routes["Express Routes + RateLimit + Auth + Biometrics"]
        Ctrl["Controllers (Transaction, Fraud, AI, Auth)"]
        Svc["Services (fraudService, appScamService, muleGraphService, mlService, aiService)"]
        WS["SocketManager (Socket.IO)"]
        Queue["BullMQ Worker"]
    end

    subgraph PythonML["Python AI/ML Services"]
        Core["fraud_ml_core (Shared Rules & Features)"]
        MLS["ml_service (:5001) - TX Ensemble & Mule Net"]
        AIE["ai-engine (:5002) - URL, SMS & SHAP"]
    end

    subgraph Data["Data & External"]
        PG[("PostgreSQL")]
        Redis[("Redis / Memory")]
        LLM["NVIDIA / HF / Ollama"]
    end

    Web & Mobile --> Routes
    Web & Mobile <--> WS
    Routes --> Ctrl --> Svc
    Svc --> PG & Redis & Queue
    Svc -->|HTTP :5001| MLS
    Svc -->|HTTP :5002| AIE
    Svc -->|HTTPS| LLM
    MLS --> Core
    AIE --> Core
```
*Figure 1: System-level component architecture.*

| Component | Responsibility | Interfaces |
|---|---|---|
| `backend/server.js` | Express API gateway, Helmet/CORS, Socket.IO host | HTTP `:5000`, WS `:5000` |
| `backend/services/fraudService.js` | Orchestrates parallel feature gathering, ML scoring, mule/APP enrichment | Internal JS + DB + HTTP |
| `backend/services/appScamService.js` | Evaluates APP coercion, PSR 50:50 expected loss, cooling-off holds | Internal JS + `cacheService` |
| `backend/services/muleGraphService.js` | Live fan-in/smurfing SQL + `/score-mule` + 2-hop BFS ring clustering | PostgreSQL + `mlService` |
| `backend/ml_service/api.py` | Production scoring (`/score`, `/score-mule`, `/metrics`) | REST `:5001` |
| `ai-engine/api.py` | URL phishing (`/scan-url`), SMS scam (`/scan-message`), SHAP scoring | REST `:5002` |
| `fraud_ml_core` | Canonical 15 feature names, `0.5`/`0.7` thresholds, IsoForest normalization | Python import |

### 3.2 Software Architecture

```mermaid
flowchart TD
    UI["Presentation Layer: React Web & React Native Mobile"] --> MW["Middleware Layer: Auth JWT, RateLimiter, Biometrics, Validators"]
    MW --> CTRL["Controller Layer: Transaction, Fraud, AI, Auth, User"]
    CTRL --> SVC["Business Logic Layer: fraudService, appScamService, muleGraphService, aiService"]
    SVC --> DATA["Data & Integration Layer: PostgreSQL Pool, Redis Cache, mlService, aiEngine"]
```
*Figure 2: Layered software architecture.*

### 3.3 Deployment Architecture

```mermaid
flowchart LR
    Device["User Browser / Mobile Device"] -->|HTTPS / WSS| NodeNode["App Host: Node.js Cluster (:5000) + Queue Worker"]
    NodeNode -->|Localhost :5001| PyML["Python ML Worker (:5001)"]
    NodeNode -->|Localhost :5002| PyAI["Python AI Scanner (:5002)"]
    NodeNode -->|TCP :5432 SSL| NeonPG[("Neon / PostgreSQL DB")]
    NodeNode -->|TCP :6379| RedisSrv[("Redis Server")]
    NodeNode -->|HTTPS :443| CloudLLM["NVIDIA NIM / HuggingFace"]
```
*Figure 3: Deployment architecture.*

### 3.4 Technology Stack

| Layer / Purpose | Technology | Version | Justification |
|---|---|---|---|
| Web Front End | React | 18+ | Component UI, real-time Socket.IO dashboard |
| Mobile Front End | React Native / Expo | SDK 50+ | Cross-platform iOS/Android with device telemetry |
| Back End Gateway | Node.js + Express + Socket.IO | Express 5.2 / Socket.IO 4.8 | Non-blocking parallel I/O and WebSocket streaming |
| ML & AI Services | Python + Flask + XGBoost + scikit-learn | Python 3.12+ / Flask 3.1 | Fast in-memory tabular, NLP, and graph inference |
| Database & Cache | PostgreSQL + Redis (`ioredis`) | PG 15+ / Redis 7+ | ACID transaction ledger + sub-ms cooling-off/cache store |

---

## 4. Design Strategy
- **Future Extension**: New scam typologies or ML models plug into `fraudService.js` `Promise.all` phase and `fraud_ml_core` without altering REST contracts.
- **Reuse**: `fraud_ml_core` unifies feature extraction, `iso_score_range` normalization, and `0.5/0.7` thresholds across both Python Flask apps; `aiService` reuses a single Axios circuit breaker for all LLM calls.
- **UI Paradigm**: Responsive dark-mode React dashboard + mobile React Native app with WebSocket live alerts and progressive narrative streaming.
- **Data Management**: PostgreSQL stores durable ledgers; Redis caches user stats, merchant audits (48h TTL), and cooling-off holds (15m TTL) with automatic in-memory fallback.
- **Concurrency & Synchronization**: Node.js `Promise.allSettled` parallelizes independent DB/URL/SMS lookups; `cluster.js` scales Express workers; `queueWorker.js` processes BullMQ background jobs.
- **Error Handling & Logging**: Centralized `errorHandler.js` middleware and structured `winston`/`logger` logging; graceful fallbacks in `mlService` and `aiService`.

---

## 5. Detailed System Design

### 5.1 Database Design

#### 5.1.1 ER Diagram

```mermaid
erDiagram
    Users ||--o{ Transactions : "initiates"
    Users ||--o{ SpendingPatterns : "has"
    Users ||--o{ FraudAlerts : "receives"
    Transactions ||--o| FraudAnalysis : "evaluated_by"
    Transactions ||--o{ FraudAlerts : "triggers"

    Users {
        int id PK
        varchar name
        varchar email UK
        varchar password_hash
        int failed_login_attempts
    }
    Transactions {
        int id PK
        int user_id FK
        decimal amount
        varchar merchant_name
        varchar ip_address
        varchar device_id
        timestamp created_at
    }
    FraudAnalysis {
        int id PK
        int transaction_id FK
        float fraud_probability
        boolean is_fraud
        varchar model_used
        text explanation
    }
    FraudAlerts {
        int id PK
        int user_id FK
        int transaction_id FK
        varchar severity
        boolean is_resolved
    }
    MerchantRegistry {
        varchar name PK
        float trust_score
        boolean is_verified
        boolean is_blocked
    }
```
*Figure 4: Entity-relationship diagram.*

#### 5.1.2 Data Dictionary

**Entity: `Users`** — Registered user accounts and brute-force lock state.
| Column | Description | Type | Length | Nullable | Default | Key |
|---|---|---|---|---|---|---|
| `id` | Unique user identifier | SERIAL | 4B | NO | auto | PK |
| `name` | Full display name | VARCHAR | 100 | NO | — | — |
| `email` | Unique login email | VARCHAR | 100 | NO | — | UK |
| `password_hash` | Bcrypt password hash | VARCHAR | 255 | NO | — | — |
| `failed_login_attempts` | Consecutive failed logins | INT | 4B | YES | 0 | — |

**Entity: `Transactions`** — Financial payment records and device/network metadata.
| Column | Description | Type | Length | Nullable | Default | Key |
|---|---|---|---|---|---|---|
| `id` | Unique transaction identifier | SERIAL | 4B | NO | auto | PK |
| `user_id` | Owner user ID | INT | 4B | YES | — | FK |
| `amount` | Monetary transfer value | DECIMAL | 15,2 | NO | — | — |
| `merchant_name` | Payee or merchant identifier | VARCHAR | 100 | YES | — | — |
| `ip_address` | Client IPv4/IPv6 address | VARCHAR | 45 | YES | — | — |
| `device_id` | Client device fingerprint | VARCHAR | 255 | YES | — | — |
| `created_at` | Transaction creation timestamp | TIMESTAMP | 8B | YES | NOW() | — |

**Entity: `FraudAnalysis`** — Stored AI/ML risk assessment and user feedback.
| Column | Description | Type | Length | Nullable | Default | Key |
|---|---|---|---|---|---|---|
| `id` | Analysis record ID | SERIAL | 4B | NO | auto | PK |
| `transaction_id` | Assessed transaction ID | INT | 4B | YES | — | FK |
| `fraud_probability` | Final ensemble risk score (`0..1`) | FLOAT | 8B | YES | — | — |
| `is_fraud` | True when score `>= 0.7` or blocked | BOOLEAN | 1B | YES | FALSE | — |
| `model_used` | Model identifier string | VARCHAR | 50 | YES | — | — |
| `explanation` | Human-readable risk summary | TEXT | — | YES | — | — |

*(Additional tables `SpendingPatterns`, `LoginAttempts`, `FraudAlerts`, `MerchantRegistry`, and `BlacklistedAccounts` follow the same relational conventions in `backend/db/`.)*

### 5.2 Class and Component Design

```mermaid
classDiagram
    class FraudService {
        +scoreRisk(transactionData)
        +detectGraphMuleRing(userId, ip, device)
        +createFraudAnalysis(...)
        +verifyTransaction(txId, userId, reason)
        +blockTarget(type, identifier, reason)
    }
    class AppScamService {
        +evaluateAppScamRisk(tx, context)
        +createCoolingOffHold(userId, txId, assessment)
        +resolveCoolingOffHold(userId, txId, decision, answers)
    }
    class MuleGraphService {
        +detectFanInAndSmurfing(params)
        +clusterMuleRing(params)
    }
    class TrainedModel {
        +xgb_model
        +iso_forest
        +iso_score_range
        +mule_model
        +mule_typology_model
        +predict(txData)
        +predict_mule(graphData)
    }

    FraudService --> AppScamService
    FraudService --> MuleGraphService
    MuleGraphService --> TrainedModel : HTTP /score-mule
    FraudService --> TrainedModel : HTTP /score
```
*Figure 5: Core service and ML wrapper class/component diagram.*

### 5.3 Application Design

#### 5.3.1 Data Flow Diagrams

```mermaid
flowchart LR
    Client["Customer / Analyst"] -->|Transaction + Telemetry| System(("Fraud.ai Platform"))
    System -->|Decision + Cooling-Off / Alert| Client
    System <-->|SQL Queries| DB[("PostgreSQL")]
    System <-->|Feature Vectors / Scores| ML["ml_service & ai-engine"]
```
*Figure 6: DFD Level 0 (Context).*

```mermaid
flowchart TD
    In["Transaction Request"] --> P1["1.0 Biometrics & Validation"]
    P1 --> P2["2.0 Parallel Context Gathering (Stats, URL, SMS, Mule Graph)"]
    P2 --> P3["3.0 ML Ensemble & Mule Scoring (:5001)"]
    P3 --> P4["4.0 APP Coercion & Cooling-Off Gate"]
    P4 --> D1[("PostgreSQL & Redis")]
    P4 --> Out["WebSocket Alert + REST Response"]
```
*Figure 7: DFD Level 1.*

#### 5.3.2 Sequence Diagrams

```mermaid
sequenceDiagram
    participant C as Client (Web/Mobile)
    participant B as Express + Biometrics (:5000)
    participant ML as ml_service (:5001)
    participant AI as ai-engine (:5002)
    participant R as Cache (Redis/Mem)

    C->>B: POST /api/transactions (amount, is_on_call, telemetry, contextUrl)
    B->>B: biometricsMiddleware() -> req.biometricsRisk
    par Parallel Phase 1
        B->>AI: POST /scan-url
        B->>B: detectGraphMuleRing()
    end
    par Parallel Phase 2
        B->>ML: POST /score
        B->>ML: POST /score-mule (if graph activity)
    end
    B->>B: appScamService.evaluateAppScamRisk()
    alt Cooling-Off Required
        B->>R: createCoolingOffHold(userId, txId)
        B-->>C: WS alert:app_scam_intervention
    end
    B-->>C: 201 Created (risk, appScam, muleIntelligence)
```
*Figure 8: Sequence diagram — Transaction scoring and APP cooling-off interception.*

#### 5.3.3 State Transition Diagrams

```mermaid
stateDiagram-v2
    [*] --> EVALUATING
    EVALUATING --> APPROVED : riskScore < 0.5 & no coercion
    EVALUATING --> PENDING_COOLING_OFF : coercionScore >= 0.45 or RAT
    EVALUATING --> BLOCKED : riskScore >= 0.7
    PENDING_COOLING_OFF --> CANCELLED_BY_USER : User cancels (anytime)
    PENDING_COOLING_OFF --> CONFIRMED_AFTER_COOLING_OFF : User confirms after unlockAt
    BLOCKED --> VERIFIED : User manual override
```
*Figure 9: State diagram — Transaction & APP cooling-off lifecycle.*

#### 5.3.4 Activity Diagrams
*Not applicable as a separate diagram; the parallel workflow is fully captured in Figure 7 and Figure 8.*

### 5.4 Domain-Specific and Algorithmic Design
1. **Shared Scoring Core (`fraud_ml_core/scoring.py`)**:
   - Canonical 15 features (`FEATURE_NAMES`), fixed thresholds (`REVIEW_THRESHOLD = 0.5`, `BLOCK_THRESHOLD = 0.7`), ensemble weights (`XGB_WEIGHT = 0.7`, `ISO_WEIGHT = 0.3`), `iso_score_range_from_samples`, and `normalize_iso_score` ($1 - \frac{s - \min}{\max - \min}$ clipped to $[0, 1]$).
2. **Tabular Transaction Pipeline (`backend/ml_service/train.py`)**:
   - Dual-schema `prepare_data.py` (IEEE-CIS + ULB), zero-leakage `StandardScaler` fit strictly on `X_train`, class-weighted `XGBClassifier`, `IsolationForest`, and PSI/KS-test temporal drift quantification.
3. **Pakistan Financial Mule Network Pipeline (`backend/ml_service/train_mule_model.py`)**:
   - Engineers 25 account/graph/flow features across 100k accounts and 1M transactions (`device_shared_accounts`, `cnic_shared_accounts`, `pass_through_ratio`, `net_flow_ratio`, `fan_in_out_product`, `cross_inst_in_ratio`, `raast_ratio`, `small_out_ratio`).
   - Held-out evaluation (20k accounts): Binary ROC-AUC `1.0000`, F1@0.7 `0.9928`, 10-class typology accuracy `99.97%`, `0.00%` FPR on `kameti`, `remittance`, and `merchant`.
4. **2-Hop Connected-Component Clustering (`muleGraphService.clusterMuleRing`)**:
   - Undirected BFS over 7-day `user ↔ device / ip / merchant` edges returning `clusterId` and `clusterRiskScore`.

### 5.5 Interface Design

#### 5.5.1 User Interface Design
```mermaid
flowchart LR
    Login --> Dashboard
    Dashboard --> Transactions
    Dashboard --> RiskAnalysis["Risk Analysis & Drift"]
    Dashboard --> Reports["SAR Reports"]
    Dashboard --> AIChat["Neural Sentinel Chat"]
    Dashboard --> Settings
```
*Figure 10: Screen navigation flow (Web & Mobile).*  
*(Wireframes are implemented directly in `frontend/src/pages/` and `mobile_rn/src/screens/`.)*

#### 5.5.2 API / Service Interface Design

| Method | Endpoint | Request | Response | Auth |
|---|---|---|---|---|
| `POST` | `/api/auth/login` | `{ email, password }` | `{ token, user }` | Public (Rate-limited) |
| `POST` | `/api/transactions` | `{ amount, merchant_name, telemetry, contextUrl, contextMessage }` | `{ risk, riskScore, appScam, muleIntelligence }` | JWT |
| `POST` | `/api/fraud/cooling-off/resolve` | `{ transactionId, decision, answers }` | `{ status, unlockAt }` | JWT |
| `GET` | `/api/fraud/intelligence-summary` | — | `{ thresholds, temporalDrift, protectionsActive }` | JWT |
| `POST` | `/api/ai/scan-url` | `{ url }` | `{ riskScore, category, recommendation, safetyRating }` | JWT |
| `POST` | `/api/ai/scan-message` | `{ message }` | `{ riskScore, category, recommendation, safetyRating }` | JWT |
| `GET` | `/api/ai/export-sar/:transactionId` | — | Markdown SAR document | JWT |
| `POST` | `:5001/score` & `:5001/score-mule` | Feature JSON | `{ riskScore, recommendation, expectedLoss }` / `{ muleProbability, predictedTypology }` | Internal |

### 5.6 Security Design
- **Authentication**: JWT Bearer tokens verified in `authMiddleware.js`; bcrypt password hashing (`10` rounds); 5-attempt account lockout.
- **Transport & Headers**: `helmet()` security headers, `cors()`, and `sslmode=require` PostgreSQL connections.
- **Rate Limiting**: Dedicated express-rate-limiters for login, register, OTP verify, forgot password, and OAuth.
- **Production Flask Safety**: Both `ml_service/api.py` and `ai-engine/api.py` enforce `debug=False`.

---

## 6. Requirements-to-Design Traceability

| SRS Requirement | Use Case | Design Element (Class / Component) | Diagram / Section | Test Case |
|---|---|---|---|---|
| FR-001, FR-002 | UC-USER-01 | `authController`, `authMiddleware`, `rateLimiter` | §3.2, §5.6 | `TC-AUTH-01` |
| FR-003..FR-006 | UC-USER-02 | `transactionController`, `fraudService`, `mlService`, `fraud_ml_core` | Fig. 1, Fig. 8, §5.4 | `Fraudservice.test.js`, `test_scoring.py` |
| FR-007, FR-008 | UC-USER-02 | `muleGraphService`, `train_mule_model.py`, `/score-mule` | Fig. 5, §5.4 | `appScamAndMule.test.js` |
| FR-009, FR-010 | UC-USER-02, UC-USER-03 | `appScamService`, `biometricsMiddleware`, `fraudController` | Fig. 8, Fig. 9, §5.4 | `appScamAndMule.test.js` |
| FR-011..FR-015 | UC-USER-04, UC-ANALYST-01..02 | `aiService`, `ai-engine/api.py`, `ml_service/api.py` | Fig. 1, §5.5.2 | Python endpoint suite |
| NFR-001..NFR-010 | All | `fraud_ml_core`, `cluster.js`, `cacheService` | §2.3, §3.3, §5.6 | Latency benchmarks + Jest |

---

## 7. Test Considerations
- **Unit Testing**: Jest (`backend/tests/`: 3 suites, 95 tests) with mocked DB/cache/ML; Python `unittest` (`fraud_ml_core/test_scoring.py`: 5 tests).
- **Model & Endpoint Verification**: Held-out dataset evaluation (`test_data.csv`, `spam.csv`, `malicious_phish.csv`, `pakistan-financial-mule-network`) and Flask `test_client()` positive/negative scenario + latency benchmarks (`< 32 ms` verified for `/score-mule`, `/scan-url`, `/scan-message`).

---

## References
[1] IEEE Std 1016-2009, *IEEE Standard for Information Technology — Systems Design — Software Design Descriptions*.  
[2] D. Savage et al., "Detection of Money Laundering Groups Using Supervised Learning in Networks," *arXiv:1608.00708*, 2016.  
[3] M. Lu et al., "BRIGHT — Graph Neural Networks in Real-Time Fraud Detection," *ACM CIKM*, 2022.  
[4] R. Drapeau and S. Samant, "Scaling Radar: Fighting Fraud with Agent-Assisted Machine Learning," Stripe Engineering, 2026.  

---

## Appendices
- Full database schema: `backend/db/schema.sql` and `backend/db/migrations/`.
- Model evaluation & silo/delay benchmarks: `backend/ml_service/models/metrics.json`, `mule_metrics.json`, and `mule_silo_delay_benchmark.json`.
