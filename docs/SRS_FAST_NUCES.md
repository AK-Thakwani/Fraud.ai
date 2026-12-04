# Software Requirements Specification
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

## Document History

| Version | Name of Person | Date | Description of Change |
|---|---|---|---|
| 1.0 | Project Team | 29/11/2026 | Complete SRS aligned with unified `Fraud.ai` architecture (Backend, `ml_service`, `ai-engine`, `fraud_ml_core`, Web & Mobile). |
| 1.1 | Project Team | Pending approval | Clarified model-evidence limits, durable hold and transaction-idempotency behavior, role authorization, report-abuse controls, and remaining deployment/evaluation gaps. |
| 1.2 | Project Team | 04/12/2026 | Added a verified implementation-gap register covering profile privacy, CORS/proxy/rate limits, cache scope, audit retention, APP signal trust, time-zone/currency assumptions, and the absence of a payment rail. |
| 1.3 | Project Team | 04/12/2026 | Updated security, cache, audit, and APP controls to match local code; records PostgreSQL migration and deployment verification as pending. |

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
This Software Requirements Specification (SRS) defines the functional and non-functional requirements for **Fraud.ai** (version 1.3). It serves as the requirements baseline for system design (SDS), implementation, verification testing, and FYP evaluation.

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
| **PSR PS24/7** | UK Payment Systems Regulator APP reimbursement policy; a UK-specific design reference, not a Pakistani legal obligation. |
| **XGBoost** | Extreme Gradient Boosting classifier used for supervised fraud and mule scoring. |
| **Isolation Forest** | Unsupervised anomaly detector used in the 70/30 scoring ensemble. |
| **SHAP** | XGBoost TreeSHAP feature contributions in log-odds units; not causal explanations or calibrated probability changes. |
| **PSI / KS-test** | Population Stability Index / Kolmogorov–Smirnov test for feature-distribution shift; neither alone detects pure concept drift. |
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
Digital payment systems can settle transfers rapidly, which makes timely fraud review valuable. Fraud.ai is an academic prototype exploring **Authorized Push Payment (APP) scam**, **money-mule network**, **smurfing**, and **phishing/vishing** detection. It combines tabular ML scoring, graph features, untrusted client-reported context, URL/SMS scanning, and LLM-generated draft narratives; it is not integrated with live payment rails or validated for production decisions.

### 2.2 Problem Statement
1. **Willing-Victim Blind Spot**: Victims of APP scams pass MFA on their own trusted devices while coached over phone calls or RAT tools, bypassing static device/IP rules.
2. **Mule Ring & Look-Alike Confusion**: Fragmented mule rings (`device_ring`, `fan_in_fan_out`, `smurfing`, `layered_chain`) evade single-transaction rules, while naive velocity rules falsely block legitimate high-activity hubs (`kameti` savings pools, `remittance`, `merchant`).
3. **Delayed Fraud Labels**: Confirmed fraud reports arrive weeks after transactions, degrading purely supervised models.
4. **Siloed Threat Channels**: URL phishing, SMS lures, and transaction scoring are often disconnected from investigator workflows and SAR reporting.

### 2.3 Product Perspective
**Fraud.ai** is an academic prototype comprising a React web dashboard (`frontend/`), a React Native mobile app (`mobile_rn/`), a Node.js/Express + Socket.IO API gateway (`backend/`, port `5000`), a Python scoring service (`backend/ml_service/`, port `5001`), a Python AI threat-scanner & explainability engine (`ai-engine/`, port `5002`), a shared Python scoring core (`fraud_ml_core/`), PostgreSQL, Redis, and optional external/local LLM providers.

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
**Implemented components (not production-validated):**
- Web (`frontend/`) and Mobile (`mobile_rn/`) clients.
- Node.js Express backend (`5000`) with PostgreSQL, Redis/in-memory cache fallback (non-authoritative), BullMQ worker, and Socket.IO.
- Python `ml_service` (`5001`) for 15-feature transaction scoring (`XGBoost + Isolation Forest`), mule-model scoring, and feature PSI/KS statistics.
- Python `ai-engine` (`5002`) for URL phishing, SMS scam scanning, and SHAP feature attributions.
- Shared `fraud_ml_core` Python package enforcing unified `0.5` REVIEW / `0.7` BLOCK thresholds.

**Prototype boundary:** `settlement_status` is an application/database workflow state, not a bank or payment-processor hold. No funds are reserved, delayed, released, or refunded by an external settlement rail. The project is an advisory/review prototype and must not be presented as controlling live payments.

**Not in Scope (Excluded / Future):**
- Direct integration with live core-banking switches or real SBP RaaST production rails (simulated via REST/ISO 20022 XML).
- Live audio deepfake voice-cloning inference (deferred to future release).

### 2.6 Project Objectives
1. Measure model-serving latency with a documented environment and end-to-end client; Flask `test_client` timing is a unit-level measurement only.
2. Report performance on provenance-documented, temporally separated evaluation data with mature labels, class-wise metrics, and calibration checks. Synthetic benchmark results are pipeline checks, not evidence of real-world generalization.
3. Audit split integrity for entity, graph, and time leakage; fit preprocessing and calibration only on training/validation partitions. Fixed `0.5`/`0.7` thresholds are not calibrated decision boundaries.

### 2.7 Stakeholders

| Stakeholder | Interest / Role | Key Concerns |
|---|---|---|
| End User / Bank Customer | Safe, fast payments without false blocks | Low false positives, clear scam warnings |
| Fraud Analyst / Investigator | Review flagged cases, clusters, and SARs | Explainability (SHAP), mule-ring visibility |
| Compliance Reviewer | Human review of unfiled report-style drafts and fraud decisions | Audit trail; confirm applicable Pakistani reporting duties |
| Engineering / ML Team | Maintain models, APIs, and drift | Zero leakage, shared contracts, uptime |

### 2.8 User Classes and Characteristics

| User Class | Description | Technical Skill | Main Functions Used |
|---|---|---|---|
| Registered Customer | Retail user initiating payments | Low / Med | Login, submit transactions, resolve cooling-off holds, view alerts |
| Fraud Analyst | Monitors alerts and investigates rings | High | Dashboard, Risk Analysis, Neural Sentinel Chat, SAR export, Block Target |

### 2.9 Operating Environment
- **Server OS**: Windows / Linux (`Node.js >= 18`, `Python 3.12+` in `.venv`).
- **Databases**: PostgreSQL 15+ (Neon/local) is authoritative for transactions, holds, and idempotency. Redis is an optional cache/queue dependency; local in-memory fallback is process-local and never authoritative for financial decisions.
- **Clients**: Modern Chromium/Firefox/Edge browsers (React SPA), Android/iOS via Expo React Native.

### 2.10 Design and Implementation Constraints
- Python services must separate ports: Express (`5000`), `ml_service` (`5001`), `ai-engine` (`5002`).
- Python internal APIs require a shared `INTERNAL_API_KEY` in production and on non-loopback binds; only local loopback development may omit it. Health endpoints remain public.
- `fraud_ml_core` shared thresholds and ensemble constants are software defaults, not evidence that scores are calibrated probabilities.
- If the primary scorer is unavailable, heuristic fallback must return at least `REVIEW`; cache fallback must never authorize a payment or cooling-off resolution.
- HTTP CORS uses configured browser origins; `TRUST_PROXY` is deployment-configured; API authentication/general routes use PostgreSQL-backed shared rate-limit buckets. Production startup requires origin configuration. Apply `add_api_rate_limit_buckets.sql`; actual origins and trusted proxy hops require deployment verification.
- `GET /api/users/:id` is restricted to the authenticated user's own profile. The profile-by-ID route does not provide analyst/admin cross-user lookup.
- Socket feedback checks JWT identity and transaction ownership and does not modify the fraud score. A disconnect deletes a registry entry only if it still maps to that socket; the registry remains process-local, so clustered broadcasts require a shared Socket.IO adapter.
- Cache keys use an application namespace, prefix deletion is delimiter-bounded, and `flushAll()` deletes only that namespace. Configure a distinct namespace if Redis is shared with BullMQ and verify deployment behavior.
- Ordinary transaction deletion now soft-deletes the transaction and writes an append-only audit event. Apply `add_transaction_soft_delete_audit.sql`; retention policy, privileged audit access, and broader user/account deletion behavior still require review.
- APP rules use `Asia/Karachi`, boundary-aware scam-context phrases (including selected Roman Urdu), and no raw amount cutoffs. Client-asserted call/contact/VPN fields and client telemetry do not raise the APP coercion score. Phrase coverage and false-positive rates are not validated for production.
- The reported near-perfect mule metrics are from a synthetic benchmark and are pipeline checks only. They are not evidence of real-world performance; feature-generation leakage, source-label validity, graph/entity overlap, and temporal independence remain to be verified.
- The recorded `0.7227` AI-engine transaction ROC-AUC is modest and below the project's earlier `0.75` target. It is a historical result whose split, label maturity, uncertainty interval, and reproducibility must be checked; it is not evidence that the target has been met.
- IEEE-CIS is a candidate public transaction-fraud benchmark, subject to provenance, licensing, label, and domain-fit checks. AMLworld is explicitly synthetic and can support synthetic stress testing, but cannot substitute for real-world validation.
- The account/card/wallet target lookup has no authoritative reputation feed and therefore returns `UNCERTAIN` without a numeric score. URL and message scanners are separate prototype model outputs and are not calibrated.

### 2.11 Assumptions and Dependencies
**Assumptions:** PostgreSQL schema and migrations are applied; trained model artifacts exist in `backend/ml_service/models/` and `ai-engine/models/`. Reported model quality is unverified until the original data, label definitions, provenance, split construction, and training environment can be reproduced.
**Dependencies:** `scikit-learn`, `xgboost`, `pandas`, `flask`, `express`, `pg`, `ioredis`, `socket.io`, `bullmq`, and optional NVIDIA NIM / Hugging Face / Ollama endpoints.

### 2.12 Business Rules

| ID | Rule | Source |
|---|---|---|
| BR-01 | Prototype score index `>= 0.7` triggers `BLOCK` (`isFraud = true`); `0.5 <= score < 0.7` triggers `REVIEW`; `< 0.5` triggers `APPROVE`. These thresholds are not calibrated probabilities. | `fraud_ml_core` & `fraudService.js` |
| BR-02 | Legitimate look-alike typologies (`kameti`, `remittance`, `merchant`, `normal`) predicted by the mule model shall not receive an ML mule risk boost. | `muleGraphService.js` |
| BR-03 | A transaction under an active APP cooling-off hold cannot be `CONFIRM`ed until `unlockAt` expires (HTTP `409`), though it may be `CANCEL`led immediately. | `appScamService.js` |
| BR-04 | Account login locks after `MAX_LOGIN_ATTEMPTS = 5` failed attempts for `15` minutes. | `backend/config/constants.js` |

### 2.13 Legal, Ethical and Regulatory Requirements
- Passwords hashed with `bcrypt` (`10` salt rounds); JWT authentication required on all protected routes.
- Dataset privacy and provenance must be assessed from the source documentation and actual files; do not assume public, synthetic, or anonymized data contains no personal or re-identifiable information.
- Client telemetry is untrusted and cannot independently trigger a block or cooling-off hold. Mobile attestation is not implemented.
- External LLM prompts redact common email, phone, and long numeric identifiers. This is best-effort masking, not a guarantee of anonymization; minimize submitted context and use approved providers or local inference for sensitive data.
- The supervisor brief identifies SBP's 2023 digital-fraud guidance and the AML Act 2010 as relevant local context, including device registration, configurable transaction limits, dispute handling, liability for institutional delay, and suspicious-transaction reporting/tipping-off duties. The primary circular and statutory text must be checked by the project team before citing specific obligations. This document is not legal advice.
- PSR PS23/3 and PS23/4 contain the UK's 50:50 reimbursement design; PS24/7 concerns the reimbursement cap. Neither that allocation nor this project's cooling-off duration is a Pakistani requirement. The SBP branchless-wallet two-hour cash-out restriction is a potentially relevant local analogue, but primary source verification is still required.
- Use synthetic or appropriately anonymized data for academic development unless data access is approved. Mask direct identifiers before any external LLM call; masking is best-effort, not anonymization. Do not send sensitive production data to an unapproved provider.
- FinCEN-style SAR output is an unfiled draft for human review; it is not a Pakistani regulatory filing or proof of compliance.

---

## 3. External Interface Requirements

### 3.1 User Interfaces
- **Web Dashboard (`frontend/`)**: Responsive layout with Sidebar, Header, Login/Register/OTP, Dashboard (`StatCard`, `NeuralAnalysisChart`, `TransactionTable`), Transactions, Risk Analysis, Reports (`InvestigativeReportModal`), Settings, Support, and `AIChatAssistant`.
- **Mobile App (`mobile_rn/`)**: React Native screens for Login, Signup, LockScreen, Dashboard, Transactions, RiskAnalysis, ForensicScanner, Profile, SecurityRules, and Support.

### 3.2 Hardware Interfaces
- Mobile telemetry inputs (optional): client-reported gyroscope motion variance, keystroke interval timings, and paste/RAT indicators. These are untrusted hints, not authenticated device measurements.

### 3.3 Software Interfaces

| External Software / API | Version | Purpose | Data Exchanged |
|---|---|---|---|
| PostgreSQL (`pg`) | 15+ | Persistent storage of users, transactions, analyses, alerts, merchant registry | SQL queries / JSON rows |
| Redis (`ioredis`) | 7+ | Caching & BullMQ job queues (process-local fallback is non-authoritative; holds remain in PostgreSQL) | JSON cache entries / job payloads |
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
| 1 | Submits transaction with optional `telemetry`, `contextUrl`, `contextMessage`. | `biometricsMiddleware` records client telemetry as unverified advisory data; it does not change automated scores. |
| 2 | — | `fraudService.scoreRisk` gathers stats, merchant trust, URL/SMS scans, and mule graph/cluster signals in parallel, then calls `ml_service:5001/score`. |
| 3 | — | Returns a prototype risk index/recommendation, `appScam`, and `muleIntelligence`; scores are not calibrated probabilities. |

| At Step | Condition | System Response |
|---|---|---|
| 2a | `ml_service:5001` unreachable | `mlService.fallbackScore` computes heuristic risk score cleanly without crashing. |
| 3a | `appScam.coolingOff.required === true` | Persists the hold and `HELD_COOLING_OFF` transaction state in PostgreSQL (cache is optional) and emits `alert:app_scam_intervention`. |

#### UC-USER-03 – Resolve APP Scam Cooling-Off Hold
| Field | Value |
|---|---|
| **Use case ID** | UC-USER-03 |
| **Use case name** | Resolve Cooling-Off Hold |
| **Actor(s)** | Registered Customer |
| **Priority** | Must |
| **Description** | Allows a customer to cancel a coerced transfer immediately or confirm it after the hold timer expires. |
| **Trigger** | User responds to cooling-off challenge via `POST /api/fraud/cooling-off/resolve`. |
| **Pre-conditions** | Durable cooling-off hold exists in PostgreSQL for `(userId, transactionId)`; cache availability is not required. |
| **Post-conditions** | Hold and transaction state are atomically marked `CANCELLED_BY_USER` (and `FraudAnalysis` flagged) or `CONFIRMED_AFTER_COOLING_OFF`. |
| **Related requirements** | FR-010 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Submits `{ transactionId, decision, answers }`. | Validates `decision` (`CONFIRM` or `CANCEL`) and loads the hold under a PostgreSQL row lock. |
| 2 | Selects `CANCEL` (or `CONFIRM` after `unlockAt`). | Atomically persists the status and answers; a replay of the same decision returns the stored result. |

| At Step | Condition | System Response |
|---|---|---|
| 2a | `CONFIRM` sent before `unlockAt` | Rejects with HTTP `409` and `remainingSeconds`. |
| 2b | A different decision is replayed after resolution | Rejects with HTTP `409`; the first durable decision remains authoritative. |
| 2c | An unanswered hold has expired | The scheduled PostgreSQL sweep marks the hold and transaction `CANCELLED_UNANSWERED`; a later `CONFIRM` is rejected with HTTP `410`. |

**NFR-024 scope note:** Replaying the same cooling-off decision returns its durable hold result, and an opposing decision cannot replace it. `POST /api/transactions` and `POST /api/transactions/iso20022` optionally accept an `Idempotency-Key` scoped to the authenticated user. Replays with the same body return the original stored response for 24 hours; a different body for the same key is rejected with HTTP `409`. Concurrent duplicates do not create a second transaction and receive HTTP `409` until the original request completes. Omitting the header preserves legacy behavior. Expired completed/failed records are cleaned in bounded batches during subsequent claims.
If a server stops while a request is `PROCESSING`, its key remains reserved until ledger reconciliation; it is not automatically released because the transaction may already have been created.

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
| **Pre-conditions** | Authenticated analyst/admin JWT with a server-issued role claim. |
| **Post-conditions** | Alert resolved or a target report is queued for review; a global block requires a privileged action or analyst/admin confirmation. |
| **Related requirements** | FR-012, FR-013, FR-015 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Requests `/api/fraud/alerts` or `/api/fraud/intelligence-summary`. | Queries PostgreSQL alerts and `ml_service:5001/metrics`. |
| 2 | Verifies transaction or blocks merchant/account. | Updates DB, invalidates cache, broadcasts Socket.IO update. |
| 3 | Reviews pending target reports. | Confirms or rejects reports; only confirmed reports update the global merchant/account block lists. |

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
| **Description** | Generates an unfiled SAR-style Markdown draft for a flagged transaction and qualified human review. |
| **Trigger** | Analyst calls `GET /api/ai/export-sar/:transactionId`. |
| **Pre-conditions** | Transaction exists and belongs to the authenticated user. |
| **Post-conditions** | Draft four-section SAR-style Markdown is returned for human review; no filing is submitted. |
| **Related requirements** | FR-014 |

| Step # | Actor Action | System Response |
|---|---|---|
| 1 | Requests SAR for `transactionId`. | Fetches transaction + `FraudAnalysis` and calls `aiService.generateSARReport`. |
| 2 | — | Returns an unfiled report-style draft, or a generic no-filing notice if LLM generation is unavailable. |

| At Step | Condition | System Response |
|---|---|---|
| 1a | All LLM providers fail | Returns a generic failure notice; it does not include transaction identifiers or imply a filing was created. |

### 4.4 Functional Requirements List

| ID | Requirement | Priority | Use Case | Source |
|---|---|---|---|---|
| **FR-001** | The system shall register, authenticate, and lock accounts after 5 failed login attempts for 15 minutes using bcrypt and JWT. | Must | UC-USER-01 | Security |
| **FR-002** | The system shall support Google OAuth 2.0 sign-in and email OTP-based password recovery. | Should | UC-USER-01 | End User |
| **FR-003** | The system shall ingest transactions via `POST /api/transactions` and ISO 20022 `pacs.008` XML via `POST /api/transactions/iso20022`. | Must | UC-USER-02 | Banking Ops |
| **FR-004** | The system shall extract 15 canonical transaction features using `fraud_ml_core` and score them via XGBoost (70%) + Isolation Forest (30%) on `ml_service:5001`. | Must | UC-USER-02 | ML Team |
| **FR-005** | The system shall enforce unified decision thresholds (`>= 0.7` `BLOCK`, `>= 0.5` `REVIEW`, `< 0.5` `APPROVE`) across `fraud_ml_core`, `ml_service`, `ai-engine`, and `fraudService.js`. | Must | UC-USER-02 | Architecture |
| **FR-006** | The system shall fall back to rule-based heuristic scoring (`fallbackScore`) if `ml_service:5001` is unavailable. | Must | UC-USER-02 | Reliability |
| **FR-007** | The prototype shall score receiver/account graph features against the Pakistan Mule Network model (`POST /score-mule`), suppressing modeled look-alikes (`kameti`, `remittance`, `merchant`, `normal`). Synthetic benchmark results are pipeline checks only and shall not be claimed as real-world performance. | Must | UC-USER-02 | AML/Mule |
| **FR-008** | The system shall cluster 2-hop linked users, devices, IPs, and merchants into a connected-component `clusterId` (`clusterMuleRing`). | Must | UC-USER-02 | AML/Mule |
| **FR-009** | The prototype shall evaluate scam context and URL/message results. Client-asserted call, contact, VPN, and telemetry values shall be labelled unverified and shall not be represented as authenticated device facts; production decisions shall not rely on them until independently verified. `expectedLoss` and the UK-specific PSR design estimate shall be labelled estimates. | Must | UC-USER-02 | APP Defense |
| **FR-010** | The prototype shall persist a timed cooling-off workflow (`60s` or `180s`) in PostgreSQL, reject premature `CONFIRM`, allow `CANCEL`, and cancel unanswered expired holds. This is not a payment-rail hold and shall not be described as stopping real funds. | Must | UC-USER-03 | APP Defense |
| **FR-011** | The system shall scan URLs (`POST /api/ai/scan-url`) and text messages (`POST /api/ai/scan-message`) using `ai-engine:5002`. | Must | UC-USER-04 | End User |
| **FR-012** | The system shall allow users to submit target reports and analysts/admins to review them; only a privileged action or confirmed review applies a global block. | Must | UC-ANALYST-01 | Abuse Prevention |
| **FR-013** | The system shall stream AI fraud narratives over Socket.IO and provide Neural Sentinel analyst chat (`POST /api/ai/chat`) with multi-tier LLM circuit breaking. | Should | UC-ANALYST-01 | Analyst |
| **FR-014** | The system shall generate an unfiled SAR-style Markdown draft (`GET /api/ai/export-sar/:transactionId`) for human review; it shall not claim to be a Pakistani STR or submit a filing. | Should | UC-ANALYST-02 | Compliance |
| **FR-015** | The system shall expose feature-distribution PSI/KS metrics and available benchmark metadata; these shall not be represented as proof that concept drift or delayed-label impact is controlled. | Should | UC-ANALYST-01 | ML Ops |
| **FR-016** | User-submitted merchant/account/card/wallet reports shall be unique per reporter and target, capped at 10 submissions in any rolling hour using PostgreSQL-shared attempt records, and pending until an analyst/admin confirms them; user reports alone shall never create a global block. A process-local limiter may provide an additional early throttle but is not authoritative. | Must | UC-ANALYST-01 | Abuse Prevention |
| **FR-017** | Client-reported telemetry shall be treated as untrusted. It shall not independently raise a transaction risk score, cause a block, or create a cooling-off hold; any decision-relevant call/device signal must be independently server-verified. | Must | UC-USER-02 | Device Trust |
| **FR-018** | Analyst/admin operations (model metrics, manual transaction verification, report review, intelligence summary, and SAR export) shall require a signed server-issued role claim. Public registration shall assign only `customer`; privileged role assignment shall require an operator-controlled database action. | Must | UC-ANALYST-01 | Access Control |

**Abuse-control limitation:** User reports do not trigger global blocks automatically; an analyst/admin must confirm them. The prototype does not implement reporter-reputation weighting or an appeal workflow. A production rollout requires a documented, auditable review and appeal process.

**Implementation and verification status:** Code-level controls now address profile ownership, configured HTTP CORS/proxy trust, shared PostgreSQL rate-limit storage, namespaced cache operations, auditable soft deletion, and client-signal trust boundaries. PostgreSQL migrations and live database behavior, production origin/proxy configuration, retention policy, and clustered Socket.IO delivery remain unverified deployment/integration work.

---

## 5. Non-Functional Requirements

### 5.1 Performance Requirements

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-001** | Warm in-process scoring targets are `< 32 ms` average for `/score-mule`, `/scan-url`, and `/scan-message`. | Reproducible benchmark with recorded environment, at least 1,000 requests, and p50/p95/p99; `test_client` results alone do not satisfy this requirement. | Should |
| **NFR-002** | Warm `/score` target is `<= 45 ms` p95. | End-to-end benchmark with recorded environment, data, and concurrency; not yet verified. | Should |
| **NFR-003** | `appScamService.evaluateAppScamRisk` shall execute in `< 1 ms` per call. | Repeatable local benchmark; report runtime and sample count. | Should |

### 5.2 Safety Requirements

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-004** | Evaluation shall document dataset provenance, label maturity, entity/graph separation, temporal split boundaries, preprocessing fit scope, and calibration; synthetic or random-split metrics shall not be represented as real-world performance. At least one real-world sourced public benchmark shall be evaluated where licensing and task fit permit; synthetic benchmarks such as AMLworld shall be labelled separately. | Dataset manifest, reproducible temporal/entity split-integrity tests, reliability/calibration plots, license review. | Must |
| **NFR-014** | Delayed-label evaluation shall use a documented label-maturity window; feature PSI/KS and score/label-rate monitoring shall be reported separately and shall not be described as detecting all concept drift. | Temporal evaluation protocol and monitoring review; not yet implemented end to end. | Must |

### 5.3 Security Requirements

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-005** | All protected REST endpoints shall require valid JWT Bearer tokens, and auth endpoints shall enforce rate limiting (`loginLimiter`, `otpVerifyLimiter`). | Integration / middleware inspection | Must |
| **NFR-006** | Flask services shall run with `debug=False` in production to prevent remote interactive debugger execution. | Static check on `api.py` (`debug=False`) | Must |
| **NFR-011** | Internal Python services shall require a shared secret in production and on non-loopback binds; secret comparisons shall be constant-time. | Startup configuration and request tests for missing, invalid, and valid keys. | Must |
| **NFR-012** | Socket room subscriptions and feedback actions shall require a verified socket identity and transaction ownership; pending cooling-off state cannot be overwritten by feedback. Customer approve/reject feedback shall not alter model scores or serve as fraud training labels. | WebSocket auth/ownership tests. | Must |
| **NFR-013** | External LLM output shall be schema-checked and may explain but never override deterministic model decisions; prompts shall exclude unnecessary identifiers and redact common direct identifiers. | Prompt/schema tests and privacy review. | Must |
| **NFR-015** | Report-submission limits shall be enforced through shared PostgreSQL attempt records and a per-reporter transaction lock so clustered workers cannot each grant an independent quota. | Concurrent multi-worker PostgreSQL integration test; unit tests cover the database query path, but no live DB test has been run. | Should |
| **NFR-016** | Platform-backed device attestation, per-device keys, and replay protection are required before client telemetry may influence a decision. | Server-verified platform attestation test; not implemented. | Should |
| **NFR-017** | Uncalibrated model outputs shall be labelled as risk scores/indices, not fraud probabilities or confidence. `0.5` and `0.7` are prototype policy thresholds and shall not be presented as probability cutoffs. | API/UI language review and contract tests; historical metrics are not calibrated. | Must |
| **NFR-018** | Before any score is presented as a probability, each serving model/ensemble shall be calibrated using a later, non-training calibration partition and evaluated on a separate time-ordered holdout; report a reliability diagram and proper scoring metrics alongside discrimination and alert-volume results. | Reproducible evaluation artifact; not yet implemented. | Must |
| **NFR-019** | Analyst/admin routes shall deny missing, unknown, and customer roles with HTTP `403`; the role shall come only from the server-verified JWT and shall never be accepted from registration or request data. | Route-level authorization tests; role migration and deployment verification. | Must |
| **NFR-020** | The user-profile-by-ID endpoint shall return only the authenticated user's record unless an explicitly authorized analyst/admin use case permits otherwise. | Cross-user request returns not-found; self access remains available. | Must |
| **NFR-021** | Production HTTP CORS shall allow only configured trusted origins; proxy trust shall be limited to the documented deployment topology; every public authentication/reset route and general API route shall have an appropriate shared rate limit. | Code-level origin/proxy/limiter controls; production origins, trusted proxy hops, and shared database migration require deployment verification. | Must |
| **NFR-022** | Cache invalidation shall match exact keys or delimiter-bounded namespaces. Cache administration shall not flush unrelated Redis keys, queues, or databases. | Namespace and key-boundary tests; deployment must isolate the application namespace if BullMQ shares Redis. | Must |
| **NFR-023** | Transaction evidence shall not be hard-deleted through ordinary user routes. Retention and deletion shall preserve an auditable, access-controlled history in accordance with a verified institutional policy and applicable law. | User deletion uses soft-delete plus append-only event in code; migration and DB-enforced trigger require PostgreSQL verification. No statutory duration is asserted. | Must |
| **NFR-026** | APP time windows shall use an explicitly configured `Asia/Karachi` clock. Amount-based rules shall use documented currency-specific thresholds/conversion or be disabled; text matching shall use token/phrase boundaries and a documented language scope. | Code-level Karachi time and phrase-boundary tests; APP amount triggers are disabled, while mule split heuristics run only for PKR using explicit PKR thresholds. Urdu/Roman-Urdu coverage and false-positive performance remain limited/unvalidated. | Should |
| **NFR-027** | Socket registration shall support multiple concurrent sockets per user or remove mappings only when the disconnecting socket is still the registered socket. Clustered delivery shall use a shared Socket.IO adapter or be documented as single-worker only. | Reconnect/disconnect race and multi-worker delivery tests. | Should |
| **NFR-028** | The system shall describe settlement as simulated workflow state unless a verified external payment adapter actually reserves and releases funds. | API/report language review; bank/processor integration test is outside current prototype scope. | Must |

### 5.4 Reliability and Availability

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-007** | Redis or model-service outages shall not cause the backend to treat cache state as authoritative; heuristic scoring during primary model failure shall return at least `REVIEW`. | Jest tests for cache miss, outage fallback, and decision behavior. | Must |

### 5.5 Usability Requirements

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-008** | Fraud explanations and cooling-off prompts shall avoid ML jargon and display plain-language reasons and tailored yes/no safety questions. | Prompt & `appScamService` output inspection | Should |

### 5.6 Maintainability, Portability and Scalability

| ID | Requirement | Measure / How Verified | Priority |
|---|---|---|---|
| **NFR-009** | Shared scoring constants, feature names, and Isolation Forest normalization shall reside in a single package (`fraud_ml_core`) with unit tests. | Python unit tests; score calibration is separately assessed under NFR-004. | Must |
| **NFR-010** | Node.js backend shall support multi-core clustering (`cluster.js`) and asynchronous BullMQ job queues (`queueWorker.js`). | Startup script & architecture inspection | Should |

---

## 6. Data Requirements

| Data Entity | Description | Key Attributes |
|---|---|---|
| `Users` | Registered users, role, and risk profiles | `id`, `name`, `email`, `password_hash`, `role` (`customer`, `analyst`, `admin`), `current_risk_score`, `failed_login_attempts` |
| `Transactions` | Financial transactions, telemetry, and settlement lifecycle | `id`, `user_id`, `amount`, `currency`, `merchant_name`, `category`, `settlement_status`, `deleted_at`, `deleted_by`, `created_at` |
| `FraudAnalysis` | ML & APP risk assessments per transaction | `id`, `transaction_id`, `fraud_probability` (legacy column name; currently an uncalibrated score index), `is_fraud`, `model_used`, `risk_factors`, `explanation`, `user_label` |
| `FraudAlerts` / `Alerts` | Pending/resolved fraud notifications | `id`, `transaction_id`, `severity`, `status`, `message` |
| `SpendingPatterns` | Per-user category spend baselines | `id`, `user_id`, `category`, `avg_transaction_amount`, `transaction_count` |
| `MerchantRegistry` | Trusted/blocked merchant reputation table | `name`, `trust_score`, `is_verified`, `is_blocked`, `report_count` |
| `BlacklistedAccounts` | User-reported fraudulent accounts/wallets | `account_number`, `type`, `reason`, `report_count` |
| `FraudTargetReports` | Deduplicated user reports requiring analyst/admin review | `target_type`, `target_identifier`, `reporter_id`, `status`, `reviewed_by` |
| `FraudTargetReportAttempts` | Shared per-reporter report-request timestamps for rolling-window limits | `reporter_id`, `created_at` |
| `CoolingOffHolds` | Durable APP cooling-off lifecycle and user decisions | `user_id`, `transaction_id`, `status`, `unlock_at`, `expires_at`, `answers`, `resolved_at` |
| `TransactionIdempotency` | Durable transaction-submission replay protection | `user_id`, `idempotency_key`, `request_hash`, `status`, `response_status`, `response_body` |
| `ApiRateLimitBuckets` | Shared per-route/per-client rate-limit counters | `bucket_key`, `hits`, `reset_at` |
| `TransactionAuditEvents` | Append-only audit records for user-initiated transaction deletion | `transaction_id`, `actor_user_id`, `event_type`, `event_data`, `created_at` |

**Data retention, backup and privacy:** Relational data, including cooling-off holds, target reports, and transaction settlement state, is hosted on PostgreSQL with SSL (`sslmode=require`). Unanswered holds are automatically cancelled after the 15-minute response window; Redis/in-memory cache is optional and non-authoritative. Target identifiers and report reasons may contain sensitive data and require access control, retention, and deletion policies. Passwords are never stored in plaintext.

---

## 7. User Documentation
- `README.md` and `FRAUD_AI_IMPROVED_README.md` (system setup and startup guide).
- `POSTMAN_TEST_GUIDE.md` (API endpoint testing walkthrough).
- `docs/SRS_FAST_NUCES.md` and `docs/SDS_FAST_NUCES.md` (requirements and design specifications).
- `docs/SUPERVISOR_GAP_STATUS.md` (12-issue mitigation status, evidence caveats, and release blockers).

---

## 8. Acceptance Criteria

| Req. ID | Acceptance Criterion | Verification Method |
|---|---|---|
| FR-004, FR-005 | Given a transaction payload, `ml_service:5001/score` and `ai-engine:5002/score` both apply `0.5/0.7` thresholds and return `APPROVE`/`REVIEW`/`BLOCK` consistently. | Automated Python endpoint test |
| FR-007 | Mule-model quality claims are accepted only after source, labels, graph/entity leakage, and a reproducible temporally independent evaluation are reviewed. | Evaluation artifact and data-provenance review; historical metric claims are unverified. |
| FR-009, FR-010 | Given scam-context evidence, the service creates a durable PostgreSQL workflow hold, rejects premature `CONFIRM` (`409`), and permits `CANCEL`; the API does not claim that external funds are held. Client-asserted device/call context is labelled unverified. | Jest suite plus PostgreSQL integration test before deployment. |
| FR-006, FR-008 | Given mocked DB/ML failures, fallback returns at least `REVIEW` and `clusterMuleRing` groups linked accounts. | Focused Jest tests; not a production availability test. |
| FR-016, FR-017 | Duplicate reports by one user do not count as separate consensus and pending reports require privileged review. Client telemetry and call/contact/VPN assertions do not drive APP score or hold decisions. | Jest tests plus applied migration verification. |
| FR-018, NFR-019 | Customer tokens cannot access analyst/admin metrics, verification, report-review, intelligence, or SAR routes; analyst/admin tokens can access permitted routes. Self-registration cannot assign a privileged role. | Route-level Jest authorization tests and a database role-migration check. |
| NFR-020..NFR-028 | Code-level profile privacy, configured CORS/proxy/rate limits, namespaced cache operations, soft-delete/audit event, APP trust boundaries, Karachi time, and socket cleanup are implemented; settlement remains simulated. | Targeted tests are present; PostgreSQL migrations/integration and production deployment configuration remain unverified. |

---

## 9. Requirements Traceability Matrix

| Req. ID | Use Case | Design Reference (SDS Section) | Test Case ID | Status | Priority |
|---|---|---|---|---|---|
| FR-001, FR-002 | UC-USER-01 | SDS §5.2, §5.5.2, §5.6 | TC-AUTH-01 | Implemented | Must |
| FR-003 | UC-USER-02 | SDS §5.2, §5.5.2 | TC-TX-01 | Implemented | Must |
| FR-004, FR-005 | UC-USER-02 | SDS §5.4 (`fraud_ml_core`) | TC-ML-01 | Implemented; empirical quality/calibration pending | Must |
| FR-006 | UC-USER-02 | SDS §4, §5.2 (`mlService`) | TC-FRAUD-03 | Verified (Jest) | Must |
| FR-007, FR-008 | UC-USER-02 | SDS §5.4 (`muleGraphService`) | TC-MULE-01..03 | Code present; independent model validation pending | Must |
| FR-009, FR-010 | UC-USER-02, UC-USER-03 | SDS §5.3.2, §5.3.3, §5.4 (`appScamService`) | TC-APP-01..03 | Unit tested; PostgreSQL integration pending | Must |
| FR-011 | UC-USER-04 | SDS §5.4 (`ai-engine`) | TC-SCAN-01..02 | Verified (Python) | Must |
| FR-012, FR-013, FR-014 | UC-ANALYST-01, UC-ANALYST-02 | SDS §5.2, §5.5.2 | TC-FRAUD-04..06 | Implemented | Must/Should |
| FR-015 | UC-ANALYST-01 | SDS §5.4 (feature PSI/KS) | TC-DRIFT-01 | Feature shift only; concept-drift monitoring incomplete | Should |
| FR-016, FR-017 | UC-ANALYST-01, UC-USER-02 | SDS §5.6 | TC-REPORT-01, TC-TELEMETRY-01 | Report code present; PostgreSQL migrations pending; client assertions do not drive APP score | Must |
| FR-018, NFR-019 | UC-ANALYST-01 | SDS §5.6 (`authorizeRoles`) | TC-RBAC-01 | Code and route tests present; role migration/application and deployment identity setup pending | Must |
| NFR-001..NFR-003 | UC-USER-02, UC-USER-04 | SDS §3.3, §5.4 | TC-PERF-01 | Historical test-client numbers only; end-to-end benchmark pending | Should |
| NFR-004 | All | SDS §5.4 | TC-ML-EVAL-01 | Requires documented data and reproducible temporal evaluation | Must |
| NFR-005..NFR-019 | All | SDS §5.6, §7 | TC-SEC-01, TC-RBAC-01, TC-CORE-01 | Partial; model evaluation, drift/label monitoring, distributed limits, attestation, role migration, deployment configuration, and PostgreSQL migration checks remain | Must/Should |
| NFR-020..NFR-028 | All | SDS §5.6–5.7 | TC-SEC-02..08 | Code controls implemented; PostgreSQL migration/integration and production proxy/origin configuration remain open; settlement is simulated | Must/Should |

---

## References
[1] IEEE Std 830-1998, *IEEE Recommended Practice for Software Requirements Specifications*.  
[2] Payment Systems Regulator (UK), PS23/3 and PS23/4 (50:50 reimbursement design) and PS24/7 (maximum reimbursement cap), UK-specific. These are analogies, not Pakistani requirements. [Online]. Available: https://www.psr.org.uk/
[3] A. Dal Pozzolo et al., "Credit Card Fraud Detection: A Realistic Modeling and a Novel Learning Strategy," *IEEE TNNLS*, 2018.  
[4] S. Ahsan, *Pakistan Financial Mule Network Dataset*, Kaggle, MIT License. [Online]. Available: https://www.kaggle.com/datasets/sarimahsan/pakistan-financial-mule-network  
[5] SBP 2023 digital-fraud guidance and AML Act 2010 are cited as local context; primary-source text and applicability require qualified verification before this SRS is used for compliance claims.
[6] S. M. Lundberg and S.-I. Lee, "A Unified Approach to Interpreting Model Predictions," NeurIPS, 2017; SHAP semantics in this project are limited to XGBoost log-odds contributions.
[7] S. Sethi et al., PRODEM, ECML PKDD, 2025, pp. 265–281, DOI 10.1007/978-3-032-06118-8_16; referenced for label-maturity evaluation, not as evidence of this project's performance.
[8] E. Altman et al., "Realistic Synthetic Financial Transactions for Anti-Money Laundering Models," NeurIPS 2023 Datasets and Benchmarks Track, DOI 10.52202/075280-1300. AMLworld is synthetic; it is not real-data validation. [Online]. Available: https://proceedings.neurips.cc/paper_files/paper/2023/hash/5f38404edff6f3f642d6fa5892479c42-Abstract.html
[9] IEEE Computational Intelligence Society, "IEEE-CIS Fraud Detection," Kaggle competition overview. Candidate public real-world sourced transaction benchmark; verify provenance, license, labels, and task fit before use. [Online]. Available: https://www.kaggle.com/competitions/ieee-fraud-detection/overview
[10] scikit-learn developers, "Probability calibration," User Guide. [Online]. Available: https://scikit-learn.org/stable/modules/calibration.html
[11] OWASP GenAI Security Project, "LLM01:2025 Prompt Injection." [Online]. Available: https://genai.owasp.org/llmrisk/llm01-prompt-injection/
[12] Google, "Play Integrity API overview." [Online]. Available: https://developer.android.com/google/play/integrity/overview
[13] Apple, "Establishing your app's integrity." [Online]. Available: https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity

---

## Appendices

| Issue # | Open Issue / TBD | Owner | Target |
|---|---|---|---|
| 1 | Apply/verify PostgreSQL migrations for user roles, cooling-off holds, transaction idempotency, user target reports, shared rate-limit buckets, and transaction soft-delete/audit; assign privileged roles through a trusted operator process and run integration tests against PostgreSQL. | Backend Team | Deployment prerequisite |
| 2 | Obtain provenance-documented mature labels and run temporal/entity-disjoint evaluation, probability calibration, and threshold validation for each serving model. | ML Team | Before any performance claim or production use |
| 3 | Verify Pakistani legal/regulatory requirements and all regulatory/acad. citations with qualified reviewers. | Supervisor / Compliance | Before claiming compliance |
| 4 | Add platform-backed device attestation if telemetry is to influence risk; current mobile telemetry remains untrusted. | Mobile/Backend Team | Future Release |
| 5 | Assess old Git history for leaked credentials and rotate any real credentials; this code change does not purge history. | Repository Owner | Security operations |
| 6 | Unify `Alerts` vs `FraudAlerts` table naming across `schema.sql` and migrations. | Backend Team | FYP-II Hardening |
| 7 | Add live audio deepfake / voice-cloning check on `/scan-voice`. | AI Team | Future Release |
| 8 | Apply and verify shared rate-limit and transaction-audit migrations; configure production HTTP CORS/proxy settings and Redis namespace; test PostgreSQL-backed limits and clustered socket delivery. | Backend Team | Before public demo |
| 9 | Verify soft-delete/audit trigger behavior and adopt an approved auditable retention/access policy; do not claim a statutory retention period without qualified verification. | Backend / Supervisor | Before real-data use |
| 10 | Evaluate the limited APP phrase set and PKR topology thresholds against representative data; do not present uncalibrated rules as validated detection. | Backend / Product | Before interpreting APP outcomes |
| 11 | Label settlement states as simulated; do not claim funds are blocked without a tested bank/processor integration. | Project Team | All presentations |
