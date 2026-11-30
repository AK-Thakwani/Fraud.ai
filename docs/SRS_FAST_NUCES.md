# Software Requirements Specification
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

## Document History

| Version | Name of Person | Date | Description of Change |
|---|---|---|---|
| 1.0 | Project Team | 29/11/2026 | Complete SRS aligned with unified `Fraud.ai` architecture (Backend, `ml_service`, `ai-engine`, `fraud_ml_core`, Web & Mobile). |

## Distribution List

| Name | Role | Date Sent |
|---|---|---|
| [Supervisor Name] | Supervisor | 29/11/2026 |
| [Evaluation Committee] | Jury / Reviewer | 29/11/2026 |

## Document Sign-Off

| Version | Sign-off Authority | Signature | Sign-off Date |
|---|---|---|---|
| 1.0 | Supervisor | | |

---

## 1. Introduction

### 1.1 Purpose of Document
This Software Requirements Specification (SRS) defines the functional and non-functional requirements for **Fraud.ai** (version 1.0). It serves as the authoritative baseline for system design (SDS), implementation, verification testing, and FYP evaluation.

### 1.2 Intended Audience

| Audience | How They Use This Document |
|---|---|
| Supervisor / Co-supervisor | Review and approve project scope, requirements, and traceability. |
| Project team (designers, developers, testers) | Basis for architecture, database/API design, and test-case generation. |
| Evaluation committee / jury | Assess completeness, technical depth, and compliance with acceptance criteria. |

### 1.3 Definitions, Acronyms and Abbreviations

| Term | Definition |
|---|---|
| **SRS** | Software Requirements Specification |
| **APP Scam** | Authorized Push Payment scam in which a victim is socially engineered into authorizing a transfer. |
| **RAT** | Remote Access Tool (e.g., AnyDesk, TeamViewer) used in live coaching scams. |
| **PSR PS24/7** | UK Payment Systems Regulator 50:50 APP reimbursement policy. |
| **XGBoost** | Extreme Gradient Boosting classifier used for supervised fraud and mule scoring. |
| **Isolation Forest** | Unsupervised anomaly detector used in the 70/30 scoring ensemble. |
| **SHAP** | SHapley Additive exPlanations (`pred_contribs`) for per-feature risk attribution. |
| **PSI / KS-test** | Population Stability Index / Kolmogorov–Smirnov test for temporal concept drift. |
| **ISO 20022** | International financial messaging standard (`pacs.008` XML payment messages). |
| **SAR** | Suspicious Activity Report (FinCEN compliance format). |
| **FPR** | False Positive Rate (e.g., on legitimate `kameti`, `remittance`, and `merchant` hubs). |

### 1.4 Document Conventions
- Font: Arial; 12 pt for headings, 10 pt for body text (in Word export).
- Requirement IDs: `FR-###` for functional requirements, `NFR-###` for non-functional requirements, `UC-<ROLE>-##` for use cases.
- Priority follows MoSCoW (`Must`, `Should`, `Could`, `Won't`).
- Requirement wording: "shall" = mandatory; "should" = desirable. Every requirement is testable.

---

## 2. Overall Description

### 2.1 Project Background
Digital banking and instant payment rails (such as Pakistan's RaaST/1IBFT and global faster-payment networks) settle transfers in seconds. While legacy fraud engines focus on stolen cards, 2025–2026 financial crime is dominated by **Authorized Push Payment (APP) scams**, **multi-hop money-mule networks**, **smurfing**, and **phishing/vishing** attacks. **Fraud.ai** combines real-time tabular ML scoring, graph-based mule-ring detection, behavioral coercion telemetry, URL/SMS threat scanning, and LLM-generated compliance narratives in a single platform.

### 2.2 Problem Statement
1. **Willing-Victim Blind Spot**: Victims of APP scams pass MFA on their own trusted devices while coached over phone calls or RAT tools, bypassing static device/IP rules.
2. **Mule Ring & Look-Alike Confusion**: Fragmented mule rings (`device_ring`, `fan_in_fan_out`, `smurfing`, `layered_chain`) evade single-transaction rules, while naive velocity rules falsely block legitimate high-activity hubs (`kameti` savings pools, `remittance`, `merchant`).
3. **Delayed Fraud Labels**: Confirmed fraud reports arrive weeks after transactions, degrading purely supervised models.
4. **Siloed Threat Channels**: URL phishing, SMS lures, and transaction scoring are often disconnected from investigator workflows and SAR reporting.

### 2.3 Product Perspective
**Fraud.ai** is a multi-tier distributed system comprising a React web dashboard (`frontend/`), a React Native mobile app (`mobile_rn/`), a Node.js/Express + Socket.IO API gateway (`backend/`, port `5000`), a Python ML production scoring service (`backend/ml_service/`, port `5001`), a Python AI threat-scanner & explainability engine (`ai-engine/`, port `5002`), a shared Python scoring core (`fraud_ml_core/`), PostgreSQL, Redis, and external LLM providers (NVIDIA NIM / Hugging Face / local Ollama).

```mermaid
flowchart LR
    Web["React Web App"] <-->|HTTPS / WSS| API["Node.js Express Gateway :5000"]
    Mobile["React Native App"] <-->|HTTPS / WSS| API
    API <-->|SQL| PG["PostgreSQL"]
    API <-->|Cache / BullMQ| Redis["Redis"]
    API <-->|HTTP :5001| ML["ml_service (XGB + IsoForest + Mule) :5001"]
    API <-->|HTTP :5002| AI["ai-engine (URL / SMS / SHAP) :5002"]
    API <-->|HTTPS / Local| LLM["NVIDIA NIM / HF / Ollama"]
```
*Figure 1: Context diagram showing Fraud.ai and its external entities.*

### 2.4 Product Functions
- User authentication (JWT, bcrypt, Google OAuth 2.0, OTP password recovery).
- Real-time transaction ingestion (JSON REST and ISO 20022 `pacs.008` XML) with parallel ML scoring.
- Trained Pakistan Mule Network scoring (`/score-mule`) + 2-hop connected-component mule-ring clustering (`clusterMuleRing`).
- APP scam coercion evaluation, PSR 50:50 expected-loss estimation, and timed pre-settlement cooling-off holds.
- URL phishing scanner (`/scan-url`) and SMS/message scam scanner (`/scan-message`).
- Real-time WebSocket fraud alerts, streaming AI analyst narratives, Neural Sentinel chat, and FinCEN SAR export.

### 2.5 Project Scope
**In Scope (Delivered in v1.0):**
- Web (`frontend/`) and Mobile (`mobile_rn/`) clients.
- Node.js Express backend (`5000`) with PostgreSQL, Redis/in-memory cache fallback, BullMQ worker, and Socket.IO.
- Python `ml_service` (`5001`) for 15-feature transaction scoring (`XGBoost + Isolation Forest`), 25-feature Pakistan Mule Network binary + 10-class typology scoring, PSI/KS drift metrics, and `expectedLoss`.
- Python `ai-engine` (`5002`) for URL phishing, SMS scam scanning, and SHAP feature attributions.
- Shared `fraud_ml_core` Python package enforcing unified `0.5` REVIEW / `0.7` BLOCK thresholds.

**Not in Scope (Excluded / Future):**
- Direct integration with live core-banking switches or real SBP RaaST production rails (simulated via REST/ISO 20022 XML).
- Live audio deepfake voice-cloning inference (deferred to future release).

### 2.6 Project Objectives
1. Achieve `< 50 ms` median transaction scoring latency on `ml_service:5001` and `< 32 ms` on `/score-mule`, `/scan-url`, and `/scan-message`.
2. Achieve `>= 0.75` ROC-AUC on tabular transaction fraud and `>= 0.95` ROC-AUC on synthetic mule-network detection with `< 1%` FPR on `kameti`/`remittance`/`merchant` look-alikes.
3. Enforce zero data leakage (`StandardScaler` fitted strictly on training splits) and shared threshold contracts (`0.5` REVIEW / `0.7` BLOCK) across all services.

### 2.7 Stakeholders

| Stakeholder | Interest / Role | Key Concerns |
|---|---|---|
| End User / Bank Customer | Safe, fast payments without false blocks | Low false positives, clear scam warnings |
| Fraud Analyst / Investigator | Review flagged cases, clusters, and SARs | Explainability (SHAP), mule-ring visibility |
| Compliance Officer | Regulatory reporting (FinCEN / PSR) | Audit trail, SAR generation, 50:50 loss tracking |
| Engineering / ML Team | Maintain models, APIs, and drift | Zero leakage, shared contracts, uptime |

### 2.8 User Classes and Characteristics

| User Class | Description | Technical Skill | Main Functions Used |
|---|---|---|---|
| Registered Customer | Retail user initiating payments | Low / Med | Login, submit transactions, resolve cooling-off holds, view alerts |
| Fraud Analyst | Monitors alerts and investigates rings | High | Dashboard, Risk Analysis, Neural Sentinel Chat, SAR export, Block Target |

### 2.9 Operating Environment
- **Server OS**: Windows / Linux (`Node.js >= 18`, `Python 3.12+` in `.venv`).
- **Databases**: PostgreSQL 15+ (Neon/local), Redis 7+ (with automatic in-memory fallback).
- **Clients**: Modern Chromium/Firefox/Edge browsers (React SPA), Android/iOS via Expo React Native.

### 2.10 Design and Implementation Constraints
- Python services must separate ports: Express (`5000`), `ml_service` (`5001`), `ai-engine` (`5002`).
- Both ML scoring services must share `fraud_ml_core` constants (`REVIEW_THRESHOLD = 0.5`, `BLOCK_THRESHOLD = 0.7`, `XGB_WEIGHT = 0.7`, `ISO_WEIGHT = 0.3`).
- Offline resilience: Node.js must degrade gracefully via `fallbackScore` and in-memory cache if Python APIs, Redis, or external LLMs are unreachable.

### 2.11 Assumptions and Dependencies
**Assumptions:** PostgreSQL schema and migrations are applied; trained model artifacts exist in `backend/ml_service/models/` and `ai-engine/models/`.  
**Dependencies:** `scikit-learn`, `xgboost`, `pandas`, `flask`, `express`, `pg`, `ioredis`, `socket.io`, `bullmq`, and optional NVIDIA NIM / Hugging Face / Ollama endpoints.

### 2.12 Business Rules

| ID | Rule | Source |
|---|---|---|
| BR-01 | Final risk score `>= 0.7` triggers `BLOCK` (`isFraud = true`); `0.5 <= score < 0.7` triggers `REVIEW`; `< 0.5` triggers `APPROVE`. | `fraud_ml_core` & `fraudService.js` |
| BR-02 | Legitimate look-alike typologies (`kameti`, `remittance`, `merchant`, `normal`) predicted by the mule model shall not receive an ML mule risk boost. | `muleGraphService.js` |
| BR-03 | A transaction under an active APP cooling-off hold cannot be `CONFIRM`ed until `unlockAt` expires (HTTP `409`), though it may be `CANCEL`led immediately. | `appScamService.js` |
| BR-04 | Account login locks after `MAX_LOGIN_ATTEMPTS = 5` failed attempts for `15` minutes. | `backend/config/constants.js` |

### 2.13 Legal, Ethical and Regulatory Requirements
- Passwords hashed with `bcrypt` (`10` salt rounds); JWT authentication required on all protected routes.
- All datasets used (`ULB`, `IEEE-CIS`, `Pakistan Financial Mule Network`, `malicious_phish.csv`, `spam.csv`) are public/synthetic benchmarks containing no real customer PII or real CNICs.
- AI narratives include privacy guardrails restricting LLM context to the active transaction.

---

## 3. External Interface Requirements

### 3.1 User Interfaces
- **Web Dashboard (`frontend/`)**: Responsive layout with Sidebar, Header, Login/Register/OTP, Dashboard (`StatCard`, `NeuralAnalysisChart`, `TransactionTable`), Transactions, Risk Analysis, Reports (`InvestigativeReportModal`), Settings, Support, and `AIChatAssistant`.
- **Mobile App (`mobile_rn/`)**: React Native screens for Login, Signup, LockScreen, Dashboard, Transactions, RiskAnalysis, ForensicScanner, Profile, SecurityRules, and Support.

### 3.2 Hardware Interfaces
- Mobile telemetry inputs (optional): gyroscope motion variance, keystroke interval timings, and paste/RAT indicators passed via `req.body.telemetry`.

### 3.3 Software Interfaces

| External Software / API | Version | Purpose | Data Exchanged |
|---|---|---|---|
| PostgreSQL (`pg`) | 15+ | Persistent storage of users, transactions, analyses, alerts, merchant registry | SQL queries / JSON rows |
| Redis (`ioredis`) | 7+ | Caching & BullMQ job queues (in-memory fallback if offline) | JSON cache entries / job payloads |
| `ml_service` Flask API | 1.0 | Transaction scoring, mule-network scoring, drift metrics | JSON over HTTP (`:5001`) |
| `ai-engine` Flask API | 2.0 | URL phishing, SMS scam scanning, SHAP attributions | JSON over HTTP (`:5002`) |
| NVIDIA NIM / HF / Ollama | v1 OpenAI-compat | Fraud narratives, merchant audits, SAR generation, chat | JSON / SSE streams |

### 3.4 Communication Interfaces
- **REST**: HTTPS/HTTP JSON (`application/json`) and XML (`processISO20022Transaction`).
- **Real-Time**: Socket.IO over WebSocket/polling (`user:authenticate`, `subscribe:fraudAlerts`, `alert:app_scam_intervention`, `transaction:updated`).
- **Email**: SMTP (`nodemailer`) for OTP password recovery.

---

## 4. Functional Requirements

### 4.1 Functional Hierarchy
1. **Authentication & Access Control** (`1.1` Register/Login/Lockout, `1.2` Google OAuth & OTP Reset)
2. **Transaction Ingestion & Scoring** (`2.1` REST & ISO 20022 Ingestion, `2.2` Ensemble Fraud Scoring, `2.3` Fallback Scoring)
3. **Mule-Ring & Graph Intelligence** (`3.1` ML Mule Network Scoring, `3.2` 2-Hop Ring Clustering & Smurfing Detection)
4. **APP Scam Coercion & Cooling-Off** (`4.1` Biometrics/Call Coercion Evaluation, `4.2` Cooling-Off Hold & Resolution)
5. **Threat Scanners & AI Analyst** (`5.1` URL & Message Scanners, `5.2` Streaming Narrative, Chat & FinCEN SAR)
6. **Monitoring & Drift Telemetry** (`6.1` Health/Readiness, `6.2` PSI/KS Drift & Benchmark Metrics)

### 4.2 Use Case Diagram

```mermaid
flowchart LR
    User(["Registered Customer"])
    Analyst(["Fraud Analyst"])
    ML(["ML & AI Engines"])

    User --> UC1["UC-USER-01: Login / OAuth"]
    User --> UC2["UC-USER-02: Submit Transaction"]
    User --> UC3["UC-USER-03: Resolve Cooling-Off Hold"]
    User --> UC4["UC-USER-04: Scan URL / Message"]
    Analyst --> UC5["UC-ANALYST-01: Review Alerts & Mule Clusters"]
    Analyst --> UC6["UC-ANALYST-02: Export FinCEN SAR"]
    UC2 --> ML
    UC4 --> ML
```
*Figure 2: Use case diagram for Fraud.ai.*

### 4.3 Use Case Descriptions

#### UC-USER-01 – Login
| Field | Value |
|---|---|
| **Use case ID** | UC-USER-01 |
| **Use case name** | Login |
| **Actor(s)** | Registered Customer, Fraud Analyst |
| **Priority** | Must |
| **Description** | Authenticates a user via email/password or Google OAuth and issues a JWT token. |
| **Trigger** | User submits credentials on the login screen. |
| **Pre-conditions** | User has a registered active account. |
| **Post-conditions** | JWT token is issued and user is redirected to the dashboard. |
| **Related requirements** | FR-001, FR-002, NFR-004 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Opens login page and enters email/password. | Validates input format via `validators.js`. |
| 2 | Submits login form. | Verifies `bcrypt` hash, resets failed attempts, returns JWT (`5h`). |

| At Step | Condition | System Response |
|---|---|---|
| 2a | Invalid credentials | Increments `failed_login_attempts`; locks account for 15 min after 5 failures. |

#### UC-USER-02 – Submit Transaction & Real-Time Risk Scoring
| Field | Value |
|---|---|
| **Use case ID** | UC-USER-02 |
| **Use case name** | Submit Transaction |
| **Actor(s)** | Registered Customer; `ml_service`, `ai-engine`, PostgreSQL |
| **Priority** | Must |
| **Description** | Records a transaction and executes parallel ML, mule-graph, URL/SMS, and APP coercion scoring. |
| **Trigger** | Client posts to `POST /api/transactions` or `/api/transactions/iso20022`. |
| **Pre-conditions** | Valid JWT token and valid transaction payload. |
| **Post-conditions** | Transaction and `FraudAnalysis` record saved; WebSocket update broadcast. |
| **Related requirements** | FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, NFR-001 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Submits transaction with optional `telemetry`, `contextUrl`, `contextMessage`. | `biometricsMiddleware` scores RAT/paste/keystroke telemetry. |
| 2 | — | `fraudService.scoreRisk` gathers stats, merchant trust, URL/SMS scans, and mule graph/cluster signals in parallel, then calls `ml_service:5001/score`. |
| 3 | — | Returns enriched transaction (`APPROVE` / `REVIEW` / `BLOCK`, `appScam`, `muleIntelligence`). |

| At Step | Condition | System Response |
|---|---|---|
| 2a | `ml_service:5001` unreachable | `mlService.fallbackScore` computes heuristic risk score cleanly without crashing. |
| 3a | `appScam.coolingOff.required === true` | Creates Redis/memory cooling-off hold and emits `alert:app_scam_intervention`. |

#### UC-USER-03 – Resolve APP Scam Cooling-Off Hold
| Field | Value |
|---|---|
| **Use case ID** | UC-USER-03 |
| **Use case name** | Resolve Cooling-Off Hold |
| **Actor(s)** | Registered Customer |
| **Priority** | Must |
| **Description** | Allows a customer to cancel a coerced transfer immediately or confirm it after the hold timer expires. |
| **Trigger** | User responds to cooling-off challenge via `POST /api/fraud/cooling-off/resolve`. |
| **Pre-conditions** | Active cooling-off hold exists in cache for `(userId, transactionId)`. |
| **Post-conditions** | Hold marked `CANCELLED_BY_USER` (and `FraudAnalysis` flagged) or `CONFIRMED_AFTER_COOLING_OFF`. |
| **Related requirements** | FR-010 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Submits `{ transactionId, decision, answers }`. | Validates `decision` (`CONFIRM` or `CANCEL`) and retrieves hold. |
| 2 | Selects `CANCEL` (or `CONFIRM` after `unlockAt`). | Updates hold status (and DB if cancelled) and returns resolved record. |

| At Step | Condition | System Response |
|---|---|---|
| 2a | `CONFIRM` sent before `unlockAt` | Rejects with HTTP `409` and `remainingSeconds`. |

#### UC-USER-04 – Scan URL or Message
| Field | Value |
|---|---|
| **Use case ID** | UC-USER-04 |
| **Use case name** | Scan URL / Message |
| **Actor(s)** | Registered Customer; `ai-engine:5002` |
| **Priority** | Must |
| **Description** | Scans a suspicious URL or SMS/chat message for phishing or scam signatures. |
| **Trigger** | User submits to `POST /api/ai/scan-url` or `/api/ai/scan-message`. |
| **Pre-conditions** | Valid JWT token and non-empty `url` or `message`. |
| **Post-conditions** | Risk score, category, recommendation (`SAFE`/`PHISHING`/`MALWARE`/`DANGEROUS`), and details returned. |
| **Related requirements** | FR-011 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Enters URL or message text. | Forwards to `ai-engine:5002/scan-url` or `/scan-message`. |
| 2 | — | Returns `safetyRating`, `riskScore`, `category`, and human-readable `findings`. |

| At Step | Condition | System Response |
|---|---|---|
| 1a | `ai-engine:5002` offline | Returns `UNCERTAIN` (`riskScore: 0.5`) fallback response. |

#### UC-ANALYST-01 – Review Alerts, Verify/Block & Inspect Intelligence
| Field | Value |
|---|---|
| **Use case ID** | UC-ANALYST-01 |
| **Use case name** | Review Alerts & Intelligence |
| **Actor(s)** | Fraud Analyst |
| **Priority** | Must |
| **Description** | Retrieves unresolved alerts, resolves/verifies transactions, blocks malicious targets, and views drift/benchmark metrics. |
| **Trigger** | Analyst opens Alerts or Risk Analysis page. |
| **Pre-conditions** | Authenticated user session. |
| **Post-conditions** | Alert resolved or target added to `MerchantRegistry`/`BlacklistedAccounts`. |
| **Related requirements** | FR-012, FR-013, FR-015 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Requests `/api/fraud/alerts` or `/api/fraud/intelligence-summary`. | Queries PostgreSQL alerts and `ml_service:5001/metrics`. |
| 2 | Verifies transaction or blocks merchant/account. | Updates DB, invalidates cache, broadcasts Socket.IO update. |

| At Step | Condition | System Response |
|---|---|---|
| 2a | Alert/transaction not owned by user | Rejects with authorization error (`404`/`403`). |

#### UC-ANALYST-02 – Export FinCEN SAR Report
| Field | Value |
|---|---|
| **Use case ID** | UC-ANALYST-02 |
| **Use case name** | Export FinCEN SAR |
| **Actor(s)** | Fraud Analyst; LLM Provider |
| **Priority** | Should |
| **Description** | Generates a structured Markdown FinCEN Suspicious Activity Report for a flagged transaction. |
| **Trigger** | Analyst calls `GET /api/ai/export-sar/:transactionId`. |
| **Pre-conditions** | Transaction exists and belongs to the authenticated user. |
| **Post-conditions** | Four-section SAR Markdown document returned. |
| **Related requirements** | FR-014 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Requests SAR for `transactionId`. | Fetches transaction + `FraudAnalysis` and calls `aiService.generateSARReport`. |
| 2 | — | Returns formatted SAR document (or deterministic fallback SAR if LLM offline). |

| At Step | Condition | System Response |
|---|---|---|
| 1a | All LLM providers fail | Returns structured fallback SAR summary with transaction ID, amount, merchant, and risk score. |

### 4.4 Functional Requirements List

| ID | Requirement | Priority | Use Case | Source |
|---|---|---|---|---|
| **FR-001** | The system shall register, authenticate, and lock accounts after 5 failed login attempts for 15 minutes using bcrypt and JWT. | Must | UC-USER-01 | Security |
| **FR-002** | The system shall support Google OAuth 2.0 sign-in and email OTP-based password recovery. | Should | UC-USER-01 | End User |
| **FR-003** | The system shall ingest transactions via `POST /api/transactions` and ISO 20022 `pacs.008` XML via `POST /api/transactions/iso20022`. | Must | UC-USER-02 | Banking Ops |
| **FR-004** | The system shall extract 15 canonical transaction features using `fraud_ml_core` and score them via XGBoost (70%) + Isolation Forest (30%) on `ml_service:5001`. | Must | UC-USER-02 | ML Team |
| **FR-005** | The system shall enforce unified decision thresholds (`>= 0.7` `BLOCK`, `>= 0.5` `REVIEW`, `< 0.5` `APPROVE`) across `fraud_ml_core`, `ml_service`, `ai-engine`, and `fraudService.js`. | Must | UC-USER-02 | Architecture |
| **FR-006** | The system shall fall back to rule-based heuristic scoring (`fallbackScore`) if `ml_service:5001` is unavailable. | Must | UC-USER-02 | Reliability |
| **FR-007** | The system shall score receiver/account graph features against the trained Pakistan Mule Network model (`POST /score-mule`), suppressing legitimate look-alikes (`kameti`, `remittance`, `merchant`, `normal`). | Must | UC-USER-02 | AML/Mule |
| **FR-008** | The system shall cluster 2-hop linked users, devices, IPs, and merchants into a connected-component `clusterId` (`clusterMuleRing`). | Must | UC-USER-02 | AML/Mule |
| **FR-009** | The system shall evaluate APP scam coercion signals (RAT/paste telemetry, active call, non-contact payee, context URL/message) and compute `expectedLoss` and `psr5050LiabilityShare`. | Must | UC-USER-02 | APP Defense |
| **FR-010** | The system shall enforce a timed cooling-off hold (`60s` or `180s`) when coercion risk is triggered and resolve holds via `POST /api/fraud/cooling-off/resolve`. | Must | UC-USER-03 | APP Defense |
| **FR-011** | The system shall scan URLs (`POST /api/ai/scan-url`) and text messages (`POST /api/ai/scan-message`) using `ai-engine:5002`. | Must | UC-USER-04 | End User |
| **FR-012** | The system shall allow users/analysts to retrieve alerts, verify safe transactions, and block merchants or accounts. | Must | UC-ANALYST-01 | Analyst |
| **FR-013** | The system shall stream AI fraud narratives over Socket.IO and provide Neural Sentinel analyst chat (`POST /api/ai/chat`) with multi-tier LLM circuit breaking. | Should | UC-ANALYST-01 | Analyst |
| **FR-014** | The system shall generate FinCEN SAR Markdown reports (`GET /api/ai/export-sar/:transactionId`). | Should | UC-ANALYST-02 | Compliance |
| **FR-015** | The system shall expose PSI/KS concept-drift metrics, `iso_score_range`, and silo/delayed-label benchmarks on `/metrics` and `/api/fraud/intelligence-summary`. | Should | UC-ANALYST-01 | ML Ops |

---

## 5. Non-Functional Requirements

### 5.1 Performance Requirements

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-001** | `ml_service /score-mule`, `ai-engine /scan-url`, and `ai-engine /scan-message` shall respond in `< 32 ms` average warm latency. | Python `test_client` 25-iteration benchmark (measured: `13.9–25.3 ms`, `10.5–11.6 ms`, `3.5–4.2 ms`) | Must |
| **NFR-002** | `ml_service /score` shall respond in `<= 45 ms` at p95 warm latency (`~30 ms` median). | Python `test_client` 25-iteration benchmark (measured: `p50 26.1–32.1 ms`, `p95 32.6–44.7 ms`) | Must |
| **NFR-003** | `appScamService.evaluateAppScamRisk` shall execute in `< 1 ms` per call. | Node.js `performance.now()` 1,000-run benchmark (measured: `0.015 ms`) | Must |

### 5.2 Safety Requirements

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-004** | Training pipelines shall fit scalers and `iso_score_range` strictly on training splits to prevent data leakage. | Code inspection of `train.py` & `train_mule_model.py` + PSI/KS check | Must |

### 5.3 Security Requirements

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-005** | All protected REST endpoints shall require valid JWT Bearer tokens, and auth endpoints shall enforce rate limiting (`loginLimiter`, `otpVerifyLimiter`). | Integration / middleware inspection | Must |
| **NFR-006** | Flask services shall run with `debug=False` in production to prevent remote interactive debugger execution. | Static check on `api.py` (`debug=False`) | Must |

### 5.4 Reliability and Availability

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-007** | The backend shall remain operational when Redis, `ml_service`, `ai-engine`, or NVIDIA NIM are offline via in-memory cache, `fallbackScore`, and 3-tier LLM circuit breaker. | Jest unit tests (`Fraudservice.test.js`, `appScamAndMule.test.js`) | Must |

### 5.5 Usability Requirements

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-008** | Fraud explanations and cooling-off prompts shall avoid ML jargon and display plain-language reasons and tailored yes/no safety questions. | Prompt & `appScamService` output inspection | Should |

### 5.6 Maintainability, Portability and Scalability

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-009** | Shared scoring constants, feature names, and Isolation Forest normalization shall reside in a single package (`fraud_ml_core`) with unit tests. | `unittest fraud_ml_core/test_scoring.py` (5/5 pass) | Must |
| **NFR-010** | Node.js backend shall support multi-core clustering (`cluster.js`) and asynchronous BullMQ job queues (`queueWorker.js`). | Startup script & architecture inspection | Should |

---

## 6. Data Requirements

| Data Entity | Description | Key Attributes |
|---|---|---|
| `Users` | Registered users and risk profiles | `id`, `name`, `email`, `password_hash`, `current_risk_score`, `failed_login_attempts` |
| `Transactions` | Financial transactions and telemetry metadata | `id`, `user_id`, `amount`, `currency`, `merchant_name`, `category`, `ip_address`, `device_id`, `created_at` |
| `FraudAnalysis` | ML & APP risk assessments per transaction | `id`, `transaction_id`, `fraud_probability`, `is_fraud`, `model_used`, `risk_factors`, `explanation`, `user_label` |
| `FraudAlerts` / `Alerts` | Pending/resolved fraud notifications | `id`, `transaction_id`, `severity`, `status`, `message` |
| `SpendingPatterns` | Per-user category spend baselines | `id`, `user_id`, `category`, `avg_transaction_amount`, `transaction_count` |
| `MerchantRegistry` | Trusted/blocked merchant reputation table | `name`, `trust_score`, `is_verified`, `is_blocked`, `report_count` |
| `BlacklistedAccounts` | User-reported fraudulent accounts/wallets | `account_number`, `type`, `reason`, `report_count` |

**Data retention, backup and privacy:** Relational data is hosted on managed PostgreSQL with SSL (`sslmode=require`), transient cooling-off holds expire after 15 minutes in Redis/memory, and passwords are never stored in plaintext.

---

## 7. User Documentation
- `README.md` and `FRAUD_AI_IMPROVED_README.md` (system setup and startup guide).
- `POSTMAN_TEST_GUIDE.md` (API endpoint testing walkthrough).
- `docs/SRS_FAST_NUCES.md` and `docs/SDS_FAST_NUCES.md` (requirements and design specifications).

---

## 8. Acceptance Criteria

| Req. ID | Acceptance Criterion | Verification Method |
|---|---|---|
| FR-004, FR-005 | Given a transaction payload, `ml_service:5001/score` and `ai-engine:5002/score` both apply `0.5/0.7` thresholds and return `APPROVE`/`REVIEW`/`BLOCK` consistently. | Automated Python endpoint test |
| FR-007 | Given held-out Pakistan Mule Network accounts, `mule_xgb_model` achieves `>= 99%` recall and `0%` FPR on `kameti`/`remittance`/`merchant`. | `train_mule_model.py` & `/score-mule` test |
| FR-009, FR-010 | Given an active call + RAT telemetry transaction, `appScamService` triggers `coolingOff.required = true`, blocks premature `CONFIRM` (`409`), and permits `CANCEL`. | Jest suite (`appScamAndMule.test.js`) |
| FR-006, FR-008 | Given mocked DB/ML failures, `fraudService` degrades gracefully and `clusterMuleRing` groups 2-hop linked accounts. | Jest suite (`npm test`, 95/95 passing) |

---

## 9. Requirements Traceability Matrix

| Req. ID | Use Case | Design Reference (SDS Section) | Test Case ID | Status | Priority |
|---|---|---|---|---|---|
| FR-001, FR-002 | UC-USER-01 | SDS §5.2, §5.5.2, §5.6 | TC-AUTH-01 | Implemented | Must |
| FR-003 | UC-USER-02 | SDS §5.2, §5.5.2 | TC-TX-01 | Implemented | Must |
| FR-004, FR-005 | UC-USER-02 | SDS §5.4 (`fraud_ml_core`) | TC-ML-01 | Verified (25/25) | Must |
| FR-006 | UC-USER-02 | SDS §4, §5.2 (`mlService`) | TC-FRAUD-03 | Verified (Jest) | Must |
| FR-007, FR-008 | UC-USER-02 | SDS §5.4 (`muleGraphService`) | TC-MULE-01..03 | Verified (Jest + Python) | Must |
| FR-009, FR-010 | UC-USER-02, UC-USER-03 | SDS §5.3.2, §5.3.3, §5.4 (`appScamService`) | TC-APP-01..03 | Verified (Jest) | Must |
| FR-011 | UC-USER-04 | SDS §5.4 (`ai-engine`) | TC-SCAN-01..02 | Verified (Python) | Must |
| FR-012, FR-013, FR-014 | UC-ANALYST-01, UC-ANALYST-02 | SDS §5.2, §5.5.2 | TC-FRAUD-04..06 | Implemented | Must/Should |
| FR-015 | UC-ANALYST-01 | SDS §5.4 (PSI / Silo Benchmark) | TC-DRIFT-01 | Verified (`metrics`) | Should |
| NFR-001..NFR-003 | UC-USER-02, UC-USER-04 | SDS §3.3, §5.4 | TC-PERF-01 | Benchmarked | Must |
| NFR-004..NFR-010 | All | SDS §5.6, §7 | TC-SEC-01, TC-CORE-01 | Verified | Must/Should |

---

## References
[1] IEEE Std 830-1998, *IEEE Recommended Practice for Software Requirements Specifications*.  
[2] Payment Systems Regulator (UK), *PS24/7 Faster Payments APP Scams Reimbursement Requirement*, 2024. [Online]. Available: https://www.psr.org.uk/  
[3] A. Dal Pozzolo et al., "Credit Card Fraud Detection: A Realistic Modeling and a Novel Learning Strategy," *IEEE TNNLS*, 2018.  
[4] S. Ahsan, *Pakistan Financial Mule Network Dataset*, Kaggle, MIT License. [Online]. Available: https://www.kaggle.com/datasets/sarimahsan/pakistan-financial-mule-network  
[5] FATF, *Combating End-to-End Illicit Financial Flows Linked to Scam Compounds*, 2026.  

---

## Appendices

| Issue # | Open Issue / TBD | Owner | Target |
|---|---|---|---|
| 1 | Add internal API-key authentication between Node.js (`5000`) and Flask (`5001`/`5002`). | Backend Team | FYP-II Hardening |
| 2 | Unify `Alerts` vs `FraudAlerts` table naming across `schema.sql` and migrations. | Backend Team | FYP-II Hardening |
| 3 | Add live audio deepfake / voice-cloning check on `/scan-voice`. | AI Team | Future Release |
