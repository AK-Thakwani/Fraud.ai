# Software Design Specification
## Fraud.ai — Real-Time Financial Fraud, APP Scam & Mule-Ring Detection Platform

**Version:** 1.3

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
| **Document Version** | 1.3 |
| **Related SRS Version** | 1.3 ([SRS_FAST_NUCES.md](SRS_FAST_NUCES.md)) |
| **Status** | Reviewed |
| **Author(s)** | Project Team |
| **Approver(s)** | [Supervisor Name] |
| **Issue Date** | 29/11/2026 |
| **Document Location** | `docs/SDS_FAST_NUCES.md` |

## Document History

| Version | Name of Person | Date | Description of Change |
|---|---|---|---|
| 1.0 | Project Team | 29/11/2026 | Initial SDS covering unified `Fraud.ai` services, `fraud_ml_core`, APP cooling-off, and Mule Network models. |
| 1.1 | Project Team | Pending approval | Updated security, hold/idempotency, model-evaluation, prompt-injection, and deployment-status design to match the reviewed prototype. |
| 1.2 | Project Team | 04/12/2026 | Added explicit current-state security and operational gaps, and separated the simulated settlement workflow from any real payment-rail control. |
| 1.3 | Project Team | 04/12/2026 | Updated API security, shared rate limiting, namespaced cache, transaction audit, and APP rule design to match local code; retained migration/deployment verification caveats. |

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
This Software Design Specification (SDS) describes how **Fraud.ai** is architected and designed to satisfy the functional and non-functional requirements defined in **SRS v1.3**. It is intended for developers implementing modules, QA engineers writing tests, and reviewers evaluating architectural soundness.

### 1.2 Intended Audience
Supervisor, project team, FYP evaluation committee, and future maintainers.

### 1.3 Project Overview
**Fraud.ai** is an academic prototype combining tabular transaction fraud scoring, a mule-network classifier trained on a benchmark with unverified/synthetic provenance, 2-hop ring clustering, APP scam cooling-off holds, URL/SMS scanners, and LLM-assisted investigation (refer to SRS §2 for full context).

### 1.4 Scope of the Design
This SDS covers the full software design of the React web client, React Native mobile client, Node.js Express + Socket.IO gateway (`5000`), Python `ml_service` (`5001`), Python `ai-engine` (`5002`), shared `fraud_ml_core` library, and PostgreSQL/Redis data layer.

### 1.5 Document Conventions and References
- Diagrams use UML 2.x semantics rendered in Mermaid.
- Depends on: `docs/SRS_FAST_NUCES.md` (v1.3), `ARCHITECTURAL_ANALYSIS.md`, and IEEE Std 1016-2009.

---

## 2. Design Considerations

### 2.1 Assumptions and Dependencies
- Node.js v18+ and Python 3.12+ (`.venv`) run on the host or container network.
- `ml_service` (`5001`) and `ai-engine` (`5002`) resolve `fraud_ml_core` via `REPO_ROOT` on `sys.path`.
- Redis is optional in development; `cacheService` automatically switches to an in-memory `Map` after 3 failed connection attempts.

### 2.2 Design Constraints
- Port isolation: Express (`5000`), `ml_service` (`5001`), `ai-engine` (`5002`).
- Earlier test-client timings are exploratory, not end-to-end performance evidence. Network, queue, concurrency, and production hardware effects are not included.
- Training notes report `StandardScaler` and `iso_score_range` fit on `X_train`; this limited fact does not prove the full pipeline is leakage-free. Label, graph, entity, and time leakage have not been independently audited.
- The near-perfect mule results are from a synthetic benchmark and are treated as pipeline checks only. Calibration against mature real-world labels has not been performed.
- The historically recorded AI-engine transaction ROC-AUC of `0.7227` is modest and below the earlier `0.75` target; the result is not independently reproduced and does not establish probability quality or production performance.
- IEEE-CIS is a candidate public real-world sourced transaction benchmark subject to provenance, licensing, label, and domain-fit checks. AMLworld is a synthetic benchmark, useful for controlled stress tests but not a replacement for real-data validation.

### 2.3 Design Goals and Principles

| Quality Goal | Priority | How the Design Supports It |
|---|---|---|
| **Security & Correctness** | 1 | JWT + bcrypt, analyst route guards, Flask `debug=False`, explicit HTTP CORS/proxy config, self-only profile access, PostgreSQL-backed rate limiting, namespaced cache operations, and soft-delete audit events; production settings and database migrations remain to be verified. |
| **Low Latency** | 2 | `Promise.allSettled` / `Promise.all` parallel data gathering in `fraudService.js`; in-process XGBoost inference without per-request SHAP in `ml_service`. |
| **Fault Tolerance** | 3 | `fallbackScore` when `ml_service` is down; deterministic mule rules when `/score-mule` is offline; 3-tier LLM circuit breaker; non-authoritative Redis cache fallback. |
| **Maintainability** | 4 | Modular MVC + Service layer in Express; shared `fraud_ml_core` package eliminating duplicated Python scoring rules. |

### 2.4 Risks and Volatile Areas

| Risk / Volatile Area | Impact | Design Mitigation |
|---|---|---|
| Concept drift & delayed fraud labels | H | PSI/KS indicate feature-distribution shift only; they do not detect pure concept drift or solve delayed labels. Mature-label temporal evaluation remains open. |
| External LLM API downtime / rate limits | M | 3-tier circuit breaker (NVIDIA NIM → Hugging Face → Local Ollama); malformed SAR output or provider failure returns a generic unfiled-draft notice. |
| Redis / Python service unavailability | H | Non-authoritative in-memory cache fallback + `mlService.fallbackScore` + rule fallback in `muleGraphService`; durable hold decisions remain PostgreSQL-backed. |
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
| `backend/services/appScamService.js` | Evaluates APP coercion, PSR 50:50 expected loss, cooling-off holds | Internal JS + PostgreSQL repository + optional `cacheService` |
| `backend/workers/coolingOffExpiryWorker.js` | Periodically cancels unanswered, expired holds and their transactions | PostgreSQL `FOR UPDATE SKIP LOCKED` batch sweep |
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
| Database & Cache | PostgreSQL + Redis (`ioredis`) | PG 15+ / Redis 7+ | ACID transaction ledger and durable cooling-off holds; Redis is an optional cache |

---

## 4. Design Strategy
- **Future Extension**: New scam typologies or ML models plug into `fraudService.js` `Promise.all` phase and `fraud_ml_core` without altering REST contracts.
- **Reuse**: `fraud_ml_core` unifies feature extraction, `iso_score_range` normalization, and `0.5/0.7` thresholds across both Python Flask apps; `aiService` reuses a single Axios circuit breaker for all LLM calls.
- **UI Paradigm**: Responsive dark-mode React dashboard + mobile React Native app with WebSocket live alerts and progressive narrative streaming.
- **Data Management**: PostgreSQL stores durable ledgers, hold state, and transaction settlement status. Every API worker runs the expiry sweep; `FOR UPDATE SKIP LOCKED` lets clustered workers safely claim separate expired holds. Redis may cache hold records (15m TTL), but cache or in-memory fallback is never authoritative.
- **Concurrency & Synchronization**: Node.js `Promise.allSettled` parallelizes independent DB/URL/SMS lookups; `cluster.js` scales Express workers; `queueWorker.js` processes BullMQ background jobs.
- **Error Handling & Logging**: Centralized `errorHandler.js` middleware and structured `winston`/`logger` logging; graceful fallbacks in `mlService` and `aiService`.

---

## 5. Detailed System Design

### 5.1 Database Design

#### 5.1.1 ER Diagram

```mermaid
erDiagram
    Users ||--o{ Transactions : "initiates"
    Users ||--o{ FraudAlerts : "receives"
    Transactions ||--o| FraudAnalysis : "evaluated_by"
    Transactions ||--o{ FraudAlerts : "triggers"
    Users ||--o{ CoolingOffHolds : "owns"
    Transactions ||--o| CoolingOffHolds : "held_by"
    Users ||--o{ TransactionIdempotency : "submits"
    Users ||--o{ FraudTargetReports : "reports"
    Users ||--o{ FraudTargetReportAttempts : "attempts"

    Users {
        int id PK
        varchar name
        varchar email UK
        varchar password_hash
        varchar role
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
    CoolingOffHolds {
        int id PK
        int user_id FK
        int transaction_id FK
        varchar status
        timestamp unlock_at
        timestamp expires_at
    }
    TransactionIdempotency {
        int user_id PK, FK
        varchar idempotency_key PK
        varchar request_hash
        varchar status
        jsonb response_body
    }
    FraudTargetReports {
        int id PK
        int reporter_id FK
        varchar target_type
        varchar target_identifier
        varchar status
    }
    FraudTargetReportAttempts {
        int id PK
        int reporter_id FK
        timestamp created_at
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
| `role` | Server-controlled authorization role (`customer`, `analyst`, `admin`) | VARCHAR | 20 | NO | `customer` | — |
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
| `deleted_at` | Soft-delete timestamp; null means active | TIMESTAMPTZ | 8B | YES | — | — |
| `deleted_by` | User who requested soft deletion | INT | 4B | YES | — | — |

**Entity: `FraudAnalysis`** — Stored AI/ML risk assessment and user feedback.
| Column | Description | Type | Length | Nullable | Default | Key |
|---|---|---|---|---|---|---|
| `id` | Analysis record ID | SERIAL | 4B | NO | auto | PK |
| `transaction_id` | Assessed transaction ID | INT | 4B | YES | — | FK |
| `fraud_probability` | Legacy column containing an uncalibrated risk-score index (`0..1`), not a probability | FLOAT | 8B | YES | — | — |
| `is_fraud` | True when score `>= 0.7` or blocked | BOOLEAN | 1B | YES | FALSE | — |
| `model_used` | Model identifier string | VARCHAR | 50 | YES | — | — |
| `explanation` | Human-readable risk summary | TEXT | — | YES | — | — |

**Additional durable entities:** `CoolingOffHolds` stores each user's hold state in PostgreSQL; `TransactionIdempotency` stores request hashes and replay responses; `FraudTargetReports` stores deduplicated reports awaiting privileged review; `FraudTargetReportAttempts` records report requests for the shared rolling-hour limit; `ApiRateLimitBuckets` stores shared limiter counters; and `TransactionAuditEvents` stores append-only user-delete events. Their migrations must be applied before the corresponding features are used. Migrations have not been applied or verified against a live database in this work.

`TransactionAuditEvents` deliberately has no cascading foreign key to `Transactions`, so the user deletion event is retained if a transaction row is later removed by a privileged database operation. The append-only trigger prevents row updates and deletes; it does not replace database access controls, backups, or an approved retention policy.

*(Some supporting tables, including `MerchantRegistry` and `BlacklistedAccounts`, are currently created by standalone scripts rather than a single reproducible migration chain. A clean database setup is not yet demonstrated.)*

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
    participant P as PostgreSQL
    participant R as Optional Cache

    C->>B: POST /api/transactions (amount, is_on_call, telemetry, contextUrl)
    B->>B: biometricsMiddleware() -> untrusted advisory telemetry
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
        B->>P: Persist hold before returning response
        P-->>B: Commit acknowledged
        opt Cache is available
            B->>R: Cache non-authoritative hold snapshot
        end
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
    EVALUATING --> PENDING_COOLING_OFF : coercionScore >= 0.45 from transaction/scam context
    EVALUATING --> BLOCKED : riskScore >= 0.7
    PENDING_COOLING_OFF --> CANCELLED_BY_USER : User cancels (anytime)
    PENDING_COOLING_OFF --> CONFIRMED_AFTER_COOLING_OFF : User confirms after unlockAt
    PENDING_COOLING_OFF --> CANCELLED_UNANSWERED : Hold expires unanswered
    BLOCKED --> VERIFIED : Analyst verifies
```
*Figure 9: State diagram — Transaction & APP cooling-off lifecycle.*

The PostgreSQL expiry worker cancels unanswered holds and the associated pending transaction; it never converts an expired hold into settlement. `CANCELLED_UNANSWERED` is terminal for customer resolution, and a later `CONFIRM` is rejected.

**NFR-024 scope note:** Cooling-off decision retries are idempotent by the durable hold state; a conflicting decision cannot replace the first result. `POST /api/transactions` and `POST /api/transactions/iso20022` optionally accept a caller-provided `Idempotency-Key`, scoped to the authenticated user and bound to a canonical request hash. A same-key/same-body replay returns the stored response for 24 hours; a different body returns HTTP `409`; a concurrent request receives HTTP `409` while the first is processing. Keys and outcomes are persisted in PostgreSQL. Requests without the header retain legacy behavior. Expired completed/failed records are cleaned in bounded batches during subsequent key claims.
An idempotency record left in `PROCESSING` after an interrupted server process does not expire automatically and must be reconciled against the transaction ledger before an operator changes it; clearing it without checking can allow a duplicate payment. The stored replay response is retained for 24 hours.

#### 5.3.4 Activity Diagrams
*Not applicable as a separate diagram; the parallel workflow is fully captured in Figure 7 and Figure 8.*

### 5.4 Domain-Specific and Algorithmic Design
1. **Shared Scoring Core (`fraud_ml_core/scoring.py`)**:
   - Canonical 15 features (`FEATURE_NAMES`), fixed thresholds (`REVIEW_THRESHOLD = 0.5`, `BLOCK_THRESHOLD = 0.7`), ensemble weights (`XGB_WEIGHT = 0.7`, `ISO_WEIGHT = 0.3`), `iso_score_range_from_samples`, and `normalize_iso_score` ($1 - \frac{s - \min}{\max - \min}$ clipped to $[0, 1]$).
2. **Tabular Transaction Pipeline (`backend/ml_service/train.py`)**:
   - Dual-schema `prepare_data.py` (IEEE-CIS + ULB), training-split preprocessing, class-weighted `XGBClassifier`, `IsolationForest`, and PSI/KS feature-shift statistics. Training-only scaler fitting does not prove the complete evaluation is leakage-free; the time/entity split and feature lineage still require audit.
   - Before probability language or probability-based policy thresholds are introduced, calibrate the complete served score on a later calibration partition, freeze the method, then evaluate on a separate time-ordered holdout. Plot a reliability diagram and report Brier/log loss, PR-AUC, class-wise metrics, and alert-volume/cost trade-offs. Do not calibrate on the final test partition.
3. **Pakistan Financial Mule Network Pipeline (`backend/ml_service/train_mule_model.py`)**:
   - Engineers 25 account/graph/flow features across 100k accounts and 1M transactions (`device_shared_accounts`, `cnic_shared_accounts`, `pass_through_ratio`, `net_flow_ratio`, `fan_in_out_product`, `cross_inst_in_ratio`, `raast_ratio`, `small_out_ratio`).
   - Historical project notes report very high results on a synthetic dataset. They are not independently reproduced here and do not establish external generalization; split, graph leakage, label provenance, and calibration require review.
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
- **Role-based access control**: Public registration creates `customer` accounts only. A server-signed JWT carries the database-backed role; `authorizeRoles` protects model metrics, analyst verification, report review, intelligence summary, and SAR export. Only an operator may promote an account through a controlled database action. Role changes require a newly issued token; token expiry/revocation policy must be configured for deployment.
- **Transport & Headers**: `helmet()` security headers, configured HTTP/Socket.IO CORS origins, and `sslmode=require` PostgreSQL connections. `TRUST_PROXY` is explicitly configured by deployment; incorrect proxy-hop configuration can still invalidate client-IP controls.
- **Rate Limiting**: Public auth/reset routes and `/api` requests use PostgreSQL-backed shared counters, including across Node workers. Apply `add_api_rate_limit_buckets.sql`; live database/multi-worker behavior has not been integration-tested.
- **Production Flask Safety**: Both `ml_service/api.py` and `ai-engine/api.py` enforce `debug=False`.
- **Internal service authentication**: Production and non-loopback binds require the shared `INTERNAL_API_KEY`; configured keys are compared in constant time. Local loopback development may omit the key.
- **Socket authorization**: Room subscriptions and feedback require a verified socket user; feedback checks transaction ownership and refuses to overwrite a pending cooling-off hold. Disconnect cleanup is socket-identity-safe; the map remains process-local and cross-worker delivery needs a shared Socket.IO adapter.
- **Report abuse**: Reporter/target uniqueness and privileged review prevent user reports alone from creating global blocks. A PostgreSQL attempt ledger, transaction-scoped advisory lock, and shared PostgreSQL rate-limit buckets enforce report limits across Node workers. Reporter-reputation weighting and an appeal workflow are not implemented; Sybil accounts and reviewer error remain residual risks.
- **Mobile telemetry**: Client biometric telemetry and request fields such as `is_on_call`, `is_in_contacts`, and `is_vpn` are unverified and do not increase APP coercion score. A secret embedded in a mobile application is not an authentication factor; platform attestation remains future work.
- **LLM boundary**: Chat roles are restricted to `user`/`assistant`; common direct identifiers are redacted; fraud narrative JSON and SAR draft sections are schema-checked, and model-authored decisions are ignored. Merchant and account/card/wallet reputation lookup returns `UNVERIFIED` because no authoritative reputation feed is connected. Generated text does not change deterministic decisions.
- **Sensitive logging**: Submitted URLs, messages, merchant names, target identifiers, and transaction identifiers are excluded from the reviewed scan/controller log messages. This is not a full log-retention or historical-secret remediation.
- **Model explanation semantics**: SHAP contributions describe the XGBoost component in log-odds space; they are not causal explanations, calibrated risk probabilities, or a decision override. Other model artifacts require trusted provenance and integrity controls.

### 5.7 Implemented Controls and Remaining Verification

This matrix distinguishes code-level controls from remaining operational or empirical verification. A code-level control is not evidence that production configuration or a live database has been tested.

| Area | Current code behavior | Required control / acceptance evidence |
|---|---|---|
| User profile privacy | `GET /api/users/:id` returns only the authenticated user's profile; other IDs are hidden with not-found. | Regression-test both self access and cross-user denial; route is not an analyst cross-user lookup. |
| HTTP edge security | Configured origin allowlist and `TRUST_PROXY` parser are applied to HTTP; Socket.IO uses the same CORS options. | Set trusted production origins and exact proxy topology; verify using deployment config and forwarded-IP tests. |
| API abuse limits | `/api` general and authentication/reset limiters use PostgreSQL-backed shared buckets. | Apply `add_api_rate_limit_buckets.sql`; test against actual PostgreSQL and clustered workers; startup should not be run without this migration. |
| Redis safety | Cache keys are prefixed with `CACHE_NAMESPACE`; prefix matching is delimiter-bounded; flush scans only that namespace and never calls `FLUSHALL`. | Use a unique namespace where queues share Redis; add live Redis coexistence tests before deployment. |
| Socket lifecycle | Disconnect cleanup removes a user's mapping only when the disconnecting socket is still the mapped socket. | The map is still process-local; configure Socket.IO adapter for cross-worker broadcasts and test multi-socket behavior if clustered. |
| Transaction evidence | User delete marks `deleted_at`/`deleted_by` and inserts a `TransactionAuditEvents` row; transaction and evidence are retained by this endpoint. | Apply `add_transaction_soft_delete_audit.sql`; verify append-only trigger on PostgreSQL and adopt a reviewed retention/access policy. Account/user cascade behavior remains outside this endpoint's guarantee. |
| APP rules | Uses `Asia/Karachi`, boundary-aware phrases over scam-context message only, and disables raw amount cutoffs. Client-asserted call/contact/VPN and telemetry do not raise coercion score. Mule split heuristics are currency-filtered and use PKR thresholds only. | Phrase set and PKR thresholds are design choices, not validated; evaluate local-language coverage and false-positive rates before production use. |
| Payment settlement | `settlement_status` is an application database label only. | Describe holds as simulated workflow states; integrate and test a bank/processor authorization/hold/release adapter before claiming funds are blocked. |
| Reproducible database | Some supporting tables are created by ad hoc scripts; migrations have not been applied in a live PostgreSQL test. | Consolidate schema setup into ordered migrations and run fresh-database plus upgrade-path integration tests. |

These controls improve the local prototype but do not constitute production certification. PostgreSQL migrations, real database behavior, production origin/proxy configuration, external settlement, and policy decisions still require deployment-level verification.

---

## 6. Requirements-to-Design Traceability

| SRS Requirement | Use Case | Design Element (Class / Component) | Diagram / Section | Test Case |
|---|---|---|---|---|
| FR-001, FR-002 | UC-USER-01 | `authController`, `authMiddleware`, `rateLimiter` | §3.2, §5.6 | `TC-AUTH-01` |
| FR-003..FR-006 | UC-USER-02 | `transactionController`, `fraudService`, `mlService`, `fraud_ml_core` | Fig. 1, Fig. 8, §5.4 | `Fraudservice.test.js`, `test_scoring.py` |
| FR-007, FR-008 | UC-USER-02 | `muleGraphService`, `train_mule_model.py`, `/score-mule` | Fig. 5, §5.4 | `appScamAndMule.test.js` |
| FR-009, FR-010 | UC-USER-02, UC-USER-03 | `appScamService`, advisory-only `biometricsMiddleware`, `fraudController` | Fig. 8, Fig. 9, §5.4 | Jest unit tests; PostgreSQL integration test pending |
| FR-011..FR-015 | UC-USER-04, UC-ANALYST-01..02 | `aiService`, `ai-engine/api.py`, `ml_service/api.py` | Fig. 1, §5.5.2 | Python endpoint suite |
| FR-016, FR-017 | UC-ANALYST-01, UC-USER-02 | Target report queue, rate limiter, advisory telemetry middleware | §5.5.2, §5.6 | Jest + applied migration verification |
| FR-018, NFR-019 | UC-ANALYST-01 | `authorizeRoles`, server-issued JWT role, role migration | §5.6 | Route-level Jest authorization tests + migration verification |
| NFR-001..NFR-019 | All | `fraud_ml_core`, `cluster.js`, `cacheService`, internal API auth, `authorizeRoles` | §2.3, §3.3, §5.6 | Targeted tests; empirical model and deployment/migration verification pending |

---

## 7. Test Considerations
- **Unit Testing**: Backend Jest and Python `unittest` cover logic with mocked DB/cache/ML. They do not prove PostgreSQL behavior or production security configuration.
- **Model & Endpoint Verification**: Historical held-out dataset and `test_client()` results are exploratory only until source data, split independence, labels, calibration, and end-to-end latency are reproducible.

---

## References
[1] IEEE Std 1016-2009, *IEEE Standard for Information Technology — Systems Design — Software Design Descriptions*.  
[2] D. Savage et al., "Detection of Money Laundering Groups Using Supervised Learning in Networks," *arXiv:1608.00708*, 2016.  
[3] M. Lu et al., "BRIGHT — Graph Neural Networks in Real-Time Fraud Detection," *ACM CIKM*, 2022.  
[4] E. Altman et al., "Realistic Synthetic Financial Transactions for Anti-Money Laundering Models," NeurIPS 2023 Datasets and Benchmarks Track, DOI 10.52202/075280-1300. AMLworld is synthetic. https://proceedings.neurips.cc/paper_files/paper/2023/hash/5f38404edff6f3f642d6fa5892479c42-Abstract.html
[5] IEEE Computational Intelligence Society, "IEEE-CIS Fraud Detection," Kaggle competition overview. Candidate benchmark; verify provenance, license, label semantics, and task fit. https://www.kaggle.com/competitions/ieee-fraud-detection/overview
[6] scikit-learn developers, "Probability calibration," User Guide. https://scikit-learn.org/stable/modules/calibration.html
[7] OWASP GenAI Security Project, "LLM01:2025 Prompt Injection." https://genai.owasp.org/llmrisk/llm01-prompt-injection/
[8] Google, "Play Integrity API overview." https://developer.android.com/google/play/integrity/overview
[9] Apple, "Establishing your app's integrity." https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity

---

## Appendices
- Full database schema: `backend/db/schema.sql` and `backend/db/migrations/`.
- Model evaluation & silo/delay benchmarks: `backend/ml_service/models/metrics.json`, `mule_metrics.json`, and `mule_silo_delay_benchmark.json`.
- Supervisor-brief gap status and release blockers: `docs/SUPERVISOR_GAP_STATUS.md`.
