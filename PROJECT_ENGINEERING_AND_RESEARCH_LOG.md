# Fraud.ai — Complete Engineering, Dataset, Efficiency & Research Log

**Audit Status:** Supervisor-brief review complete; production deployment and empirical model validation remain open
**Repository:** https://github.com/AK-Thakwani/Fraud.ai  
**Scope:** Engineering notes and previously recorded benchmark results. Historical metric values below are not independently reproduced or validated on real banking data in this audit. Dataset provenance, split independence, calibration, regulatory interpretation, deployment security, and citations must be checked before results are presented as evidence of production performance or legal compliance.

---

## 1. Engineering Work Completed

### 1.1 Port Separation, Shared Core & Threshold Unification
- **Service Port Architecture**:
  - Node.js Express + Socket.IO Gateway: `5000` (`backend/server.js`)
  - Python ML Production Scoring Service: `5001` (`backend/ml_service/api.py`)
  - Python AI Engine (URL/SMS Scanners & SHAP): `5002` (`ai-engine/api.py`)
- **Fixes Applied**:
  - Fixed `backend/START_ALL.bat` and `backend/START_ALL.sh` so both `ml_service` (`5001`) and `ai-engine` (`5002`) start cleanly alongside Express (`5000`) and BullMQ (`workers/queueWorker.js`).
  - Fixed relative `'models'` path in `ai-engine/api.py` (`load_models`) to `os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models')` so it loads reliably from any working directory.
  - Removed duplicate `if __name__ == '__main__':` in `backend/ml_service/api.py` so `@app.errorhandler(404)` and `@app.errorhandler(500)` register before `app.run`.
  - Updated `backend/scratch/test_scanner_accuracy.js` to target `AI_ENGINE_URL` (`5002`).
- **Shared Library (`fraud_ml_core/`)**:
  - Consolidated `FEATURE_NAMES` (15 canonical features), `REVIEW_THRESHOLD = 0.5`, `BLOCK_THRESHOLD = 0.7`, `XGB_WEIGHT = 0.7`, `ISO_WEIGHT = 0.3`, `iso_score_range_from_samples`, `normalize_iso_score`, `compute_ensemble_score`, `extract_transaction_features`, and `recommendation_for` in `fraud_ml_core/scoring.py`.
  - Wired `fraud_ml_core` into `backend/ml_service/api.py`, `backend/ml_service/train.py`, `backend/ml_service/verify_fraud_catching.py`, `ai-engine/api.py`, and `ai-engine/train.py`.
  - Aligned `APPROVE` / `REVIEW` / `BLOCK` (`0.5` / `0.7`) across `backend/services/fraudService.js`, `backend/services/mlService.js`, `backend/controllers/transactionController.js`, and `backend/tests/Fraudservice.test.js`.
  - Ran `backend/ml_service/train.py` to persist `backend/ml_service/models/iso_score_range.pkl` (`min: -0.6808`, `max: -0.4132`) and `metrics.json`.

### 1.2 New 2026 Banking Fraud Defense Modules
1. **APP Scam Coercion & Pre-Settlement Cooling-Off Engine** (`backend/services/appScamService.js`):
   - `evaluateAppScamRisk(tx, context)` uses transaction context and scam-text/URL indicators. Client-supplied biometrics are untrusted advisory data and do not raise automated risk scores or trigger holds.
   - Classifies APP typologies: `REMOTE_ACCESS_COERCION`, `BANK_IMPERSONATION_VISHING`, `INVESTMENT_OR_JOB_LURE`, `SOCIAL_ENGINEERING_PRESSURE`, or `NONE`.
   - Computes an estimated expected loss and a 50% UK PSR design reference; neither value is a Pakistani liability determination or legal conclusion.
   - Enforces a timed cooling-off hold (`60s` or `180s`) in PostgreSQL; Redis/in-memory cache is optional and non-authoritative. The resolver blocks premature `CONFIRM` and allows immediate `CANCEL`.
   - Emits real-time WebSocket `alert:app_scam_intervention` via `transactionController.js`.
2. **Prototype Pakistan Mule Network Detector & 2-Hop Ring Clustering** (`backend/ml_service/train_mule_model.py`, `backend/services/muleGraphService.js`):
   - The project records Binary Mule and 10-Class Typology classifiers using 25 identity-graph, pass-through flow, cross-institution, channel (`raast`/`1ibft`), and temporal features. The cited dataset is described as synthetic in the supervisor review; exact provenance, label construction, leakage, licensing, and representativeness have not been independently verified.
   - Exposed `POST /score-mule` on `ml_service:5001` and wired `mlService.scoreMule(...)` into `muleGraphService.detectFanInAndSmurfing`, suppressing legitimate look-alikes (`kameti`, `remittance`, `merchant`, `normal`) and falling back to deterministic fan-in/smurfing rules when ML is offline.
   - Added `clusterMuleRing` in `muleGraphService.js` using BFS over 7-day `user ↔ device / ip / merchant` edges to group connected accounts into a single `clusterId` (`ring_<hash>`) and `clusterRiskScore`.
3. **Expected Loss & Live Drift Telemetry**:
   - `POST /score` on `ml_service:5001` returns `expectedLoss`.
   - `GET /metrics` on `ml_service:5001` and `GET /api/fraud/intelligence-summary` expose PSI/KS temporal drift, `iso_score_range`, `mule_detection`, `mule_lookalike_fpr`, and `mule_silo_delay_benchmark`.

### 1.3 Security & Architectural Loopholes Fixed
- **WebSocket Authorization** (`backend/websocket/socketManager.js`): Authenticated room subscriptions and feedback handlers use the verified socket identity; feedback checks transaction ownership and cannot rewrite an active hold.
- **Analyst/Admin RBAC** (`backend/middleware/authorizeRoles.js`, auth services/controllers, and AI/fraud routes): Public registration assigns `customer`; signed JWTs carry normalized server-stored roles; analyst/admin routes are guarded. Focused route tests cover role claims, denial for customer/missing/unknown roles, analyst/admin access, and customer target-report submission. `add_user_roles.sql` is a deployment prerequisite. Existing tokens retain their role until expiry; no token revocation is claimed.
- **Pre-Settlement Status Gate** (`backend/controllers/transactionController.js`): Added `settlementStatus` (`BLOCKED`, `HELD_COOLING_OFF`, `PENDING_REVIEW`, `SETTLED`) on transaction responses.
- **Internal Microservice Auth** (`backend/ml_service/api.py`, `ai-engine/api.py`, Node clients): Production and non-loopback binds require `INTERNAL_API_KEY`; configured keys are compared in constant time. Local loopback development may run without one. `/health` remains public.
- **Merchant/Account Report Abuse** (`backend/services/fraudService.js`, `backend/controllers/aiController.js`): User reports are unique per reporter and target, rate-limited, and remain pending until an analyst/admin confirms them. Only privileged actions apply a global block.
- **Cluster-Shared Report Limit** (`backend/services/fraudService.js`, `FraudTargetReportAttempts`): A transaction-scoped PostgreSQL advisory lock and request-attempt ledger enforce the 10-per-rolling-hour quota across workers; local rate limiting is only a supplementary throttle. Sybil accounts and reviewer error remain residual risks.
- **Mobile Telemetry Trust** (`backend/middleware/biometricsMiddleware.js`): Client telemetry is explicitly untrusted; signatures based on a secret embedded in a mobile application are not treated as authentication and telemetry cannot change model scores or create an automated hold.
- **Secret Hygiene**: `.gitignore` excludes local environment files and datasets; current work did not rewrite history or rotate credentials. Historical credential exposure still requires a history-aware scan and owner-led rotation.

### 1.4 FAST-NUCES Documentation Deliverables
- `docs/SRS_FAST_NUCES.md` and Word `docs/Fraud_ai_SRS_v1.1.docx` (updated requirements, acceptance criteria, traceability, evidence caveats, and migration prerequisites).
- `docs/SDS_FAST_NUCES.md` and Word `docs/Fraud_ai_SDS_v1.1.docx` (updated architecture, security design, hold/idempotency behavior, and deployment-status caveats).
- `docs/Fraud_ai_FYP-I_Final_Report_Updated.docx` — revised report with a supervisor-review addendum, evidence caveats, code/deployment status, and prioritized FYP-II work.
- Generator script: `docs/generate_fast_nuces_docs.py`.

---

## 2. How Efficiency & Accuracy Were Increased

1. **Parallel I/O Execution (`Promise.allSettled` / `Promise.all`)**:
   - In `backend/services/fraudService.js`, Phase 1 fetches user spending stats, merchant risk, web reputation, URL scan, SMS scan, a cached unverified merchant-lookup status, and hardware mule-ring check concurrently. Phase 2 runs `mlService.scoreTransaction`, an unverified merchant-lookup sentinel, `detectFanInAndSmurfing`, and `clusterMuleRing` in parallel. No authoritative merchant reputation feed is connected.
2. **Tiered Caching & In-Memory Fallback**:
   - `backend/services/cacheService.js` caches merchant trust registry and merchant AI audits in Redis with an in-memory fallback after Redis failure. Cooling-off state is PostgreSQL-authoritative; cache fallback is not used to authorize settlement or resolve holds.
3. **Separating Low-Latency Scoring (`5001`) from Heavy SHAP Explanations (`5002`)**:
   - `ml_service:5001` serves XGBoost + Isolation Forest without per-request `pred_contribs=True` SHAP overhead, keeping median latency around `26–32 ms` while `ai-engine:5002` handles SHAP explanations (`58–68 ms` median), URL scans (`10.5–11.2 ms`), and SMS scans (`3.4–3.9 ms`).
4. **LLM Multi-Tier Circuit Breaker**:
   - `backend/services/aiService.js` fails over automatically from NVIDIA NIM → Hugging Face Llama-3 → local Ollama SLM, preventing external LLM latency or downtime from blocking transaction scoring.
5. **Preprocessing Scope & Look-Alike Suppression**:
   - Earlier code notes report that `StandardScaler` and `iso_score_range` are fitted on `X_train`; this alone does not establish that the full pipeline is leakage-free.
   - The reported `0.00%` false-positive rates for `kameti`, `remittance`, and `merchant` look-alikes come from the synthetic benchmark and are pipeline checks only. They do not establish real-world generalization.
   - Fixed `0.5`/`0.7` decision thresholds are software policy applied to model scores, not calibrated probabilities. No independent calibration, alert-capacity analysis, or cost-based threshold validation has been completed.

---

## 3. Historical Benchmark Values (Not Independently Revalidated)

The figures below were recorded in earlier project notes. This review did not reproduce them from raw datasets. In particular, synthetic labels, random or account-level splits, graph-derived features, missing dataset provenance, and absent calibration evidence prevent interpreting these values as real-world fraud performance. A Python Flask `test_client` latency is not end-to-end network or production latency. IEEE-CIS is a candidate public transaction-fraud benchmark subject to provenance, license, label, and domain-fit checks; AMLworld is synthetic and cannot establish real-world model performance.

### 3.1 Held-Out Model Benchmarks
- **Tabular Transaction Ensemble (historically recorded split sizes: `472,432` train / `118,108` test)**:
  - Previously reported XGBoost AUC: `79.79%` | Recall: `64.29%` | Accuracy: `78.73%`; PSI `0.0000` is a feature-distribution statistic, not evidence that concept drift is absent.
- **AI Engine Transaction Ensemble (historically recorded split sizes: `330,702` train / `70,865` validation / `70,865` test)**:
  - Ensemble ROC-AUC: `0.7227` | PR-AUC: `0.1051`
- **SMS / Message Scam Model (`spam.csv` 20% test split, $n = 1,115$, threshold `0.35`)**:
  - Accuracy: `97.31%` | Precision: `96.12%` | Recall: `83.22%` | F1: `89.21%` | ROC-AUC: `97.53%`
- **URL Phishing Model (`malicious_phish.csv` 20% test sample, $n = 20,000$, 4 classes)**:
  - 4-Class Accuracy: `77.22%` | Macro-F1: `62.63%`
- **Pakistan Financial Mule Network (historically recorded: `80,000` train / `20,000` test accounts, `1,000,000` transactions)**:
  - **Interpretation:** Supervisor review identifies this benchmark as synthetic. The results below are pipeline checks only; label construction, generator leakage, and independence of graph/entity/time splits remain unverified.
  - Binary Mule Detector (`@0.7`): ROC-AUC `1.0000` | PR-AUC `0.9998` | Precision `99.04%` | Recall `99.52%` (`413/415`) | F1 `99.28%`
  - Look-Alike FPR: `kameti` `0.00%` (`0/37`), `remittance` `0.00%` (`0/38`), `merchant` `0.00%` (`0/38`), `normal` `0.02%` (`4/19,472`)
  - 10-Class Typology Classifier: Accuracy `99.97%` | Macro-F1 `99.14%`
- **Silo & Delayed-Label Benchmark (`backend/ml_service/benchmark_silo_and_delay.py`)**:
  - Single-bank silos: `HBL` (`100.0%` recall), `Meezan` (`100.0%` recall), `Wallet_A` (`98.15%` recall)
  - Delayed-label learning (`fraud_reports.csv` only): Day 30 recall `18.80%` (F1 `0.3101`) → Day 60 recall `36.87%` (F1 `0.4567`) → Day 90 recall `43.86%` (F1 `0.4866`)

### 3.2 Earlier Flask `test_client` Timing Results (25 Iterations)
| Endpoint | Cases Tested | p50 Latency | Avg Latency | Under 32 ms? |
|---|---|---:|---:|---|
| `ml_service:5001` `POST /score` | 2 NEG + 2 POS (`4/4` correct) | 26.08–32.13 ms | 27.44–32.96 ms | Borderline (`p95` up to 44.65 ms) |
| `ai-engine:5002` `POST /score` | 2 NEG + 2 POS (`4/4` correct) | 58.10–68.48 ms | 60.81–73.98 ms | No (per-request SHAP `pred_contribs`) |
| `ml_service:5001` `POST /score-mule` | 4 POS + 3 NEG (`7/7` correct) | 14.81–19.71 ms | 13.85–25.33 ms | **Yes** |
| `ai-engine:5002` `POST /scan-url` | 2 NEG + 2 POS (`4/4` correct) | 10.49–11.20 ms | 10.46–11.58 ms | **Yes** |
| `ai-engine:5002` `POST /scan-message` | 2 NEG + 2 POS (`4/4` correct) | 3.36–3.87 ms | 3.48–4.15 ms | **Yes** |
| `appScamService.evaluateAppScamRisk` | 1 NEG + 1 POS (`1,000` runs) | — | 0.0153 ms | **Yes** |

These are historical in-process Flask `test_client` measurements. They omit network, queueing, production hardware, concurrency, and end-to-end client time; the small sample and four-case correctness checks do not establish production latency or model quality.

### 3.3 Current Verification
- Backend Jest (`npm test -- --runInBand`): **14/14 suites, 146/146 tests passing**, including role-authorization and shared report-rate-limit coverage.
- AI-engine Python unit tests (`python -m unittest discover -s tests -v`): **16/16 passing**.
- Frontend production build: completed with an existing ESLint warning in `frontend/src/pages/LoginPage.js` (`API_BASE` used before definition).
- React Native TypeScript check (`npx tsc --noEmit --pretty false`): passed.
- These checks cover code behavior only. PostgreSQL migrations (including `add_user_roles.sql`) were not applied and no live-database integration test or production configuration test was run.

---

## 4. Datasets Referenced by Project Pipelines

The table records dataset names and sizes cited by earlier project work. This audit did not verify every file's current presence, licensing, de-identification, label provenance, or split integrity. Do not claim that public/synthetic data is automatically free of personal or re-identifiable information.

| Dataset | Purpose in Fraud.ai | Scale | Notes |
|---|---|---|---|
| **ULB Credit Card & IEEE-CIS** (`backend/ml_service/prepare_data.py`) | 15-feature tabular fraud ensemble (`ml_service` & `ai-engine`) | Earlier notes cite `472,432` train / `118,108` test | Dataset and split provenance require reproduction; scaling fit scope alone does not establish leakage-free evaluation |
| **Malicious URLs** (`ai-engine/data/malicious_phish.csv`) | 4-class URL phishing/malware scanner (`ai-engine`) | `~651K` URLs (`20K` test sample) | 17 lexical/structural URL features |
| **UCI SMS Spam Collection** (`ai-engine/data/spam.csv`) | SMS/message scam classifier (`ai-engine`) | `5,572` messages (`1,115` test) | TF-IDF (3,000 features) + XGBoost (`0.35` threshold) |
| **Pakistan Financial Mule Network** (`sarimahsan/pakistan-financial-mule-network`) | Binary mule detector, 10-class typology, silo & delayed-label benchmarks | Earlier notes cite `100,000` accounts, `1,000,000` transactions, 8 institutions | License, source labels, synthetic generation, identity/graph leakage, and representativeness require verification |
| **Dataset Comparison Package** (`ai-engine/data/fraud_mule_datasets/fraud_dataset_comparison.xlsx`) | Evaluated 23 datasets (18 network, 5 payment/card) | 23 datasets scored | Ranks `IBM AMLworld HI-Small` (`4.4/5`) & `RBIH NFPC Phase 2` (`4.4/5`) as top external benchmarks |

---

## 5. Articles, Regulatory Reports & Academic References

The earlier bibliography contains sources not independently checked during this code audit, including some future-dated or trade-published items. Verify titles, dates, publication records, and relevance before citing them. Regulatory references are context only, not legal advice.

### 5.1 Industry & Regulatory Reports (2023–2026)
1. **FATF, INTERPOL & Egmont Group (2023)**, *Illicit Financial Flows from Cyber-Enabled Fraud* — Mule, herder, facilitator, and catcher role taxonomy (`https://www.fatf-gafi.org/`).
2. **FATF (2026)**, *Combating End-to-End Illicit Financial Flows Linked to Scam Compounds* — Traces victim payments through mule accounts and virtual assets across 60+ jurisdictions.
3. **FinCEN (2026)**, *FinCEN Identifies Nearly $13 Billion Linked to Suspected Digital Asset Scams* — SAR red flags for mule/shell/stablecoin chains (`https://www.fincen.gov/`).
4. **UK Payment Systems Regulator (PSR)**, PS23/3 and PS23/4 describe the UK 50:50 reimbursement design; PS24/7 sets the maximum reimbursement cap. The modelled 50:50 amount is a UK design analogy, not a Pakistani legal rule (`https://www.psr.org.uk/`).
5. **UK Finance (2026)**, *Annual Fraud Report 2026* — APP fraud and receiving-account mule trends.
6. **Reserve Bank Innovation Hub (RBIH, 2024)**, *MuleHunter.ai* — Product announcement reported by Business Standard; the previously listed `docs.rbihub.in/mule-hunter` URL was not confirmed. No algorithm details are claimed (`https://www.business-standard.com/finance/news/rbi-innovation-hub-develops-mulehunter-ai-to-combat-mule-account-frauds-124120601042_1.html`).
7. **BioCatch (2025)**, vendor press release reporting detected money-laundering accounts across US institutions. The 168% figure is US-specific vendor material, not a Pakistan estimate; the earlier "Global Scams Report" citation remains unverified.
8. **Global Anti-Scam Alliance (GASA) & Feedzai (2025)**, *Global State of Scams Report 2025* (`https://www.feedzai.com/global-state-of-scams-report-2025/`).
9. **Sardine**, *Leading U.S. Neobank Busts Laundering Ring Spanning 3,000+ Accounts* — Multi-hop device/graph clustering (`https://www.sardine.ai/`).
10. **Ryan Drapeau & Sai Samant, Stripe (2026)**, *Scaling Radar: Fighting Fraud with Agent-Assisted Machine Learning* — Late-reported fraud label failure modes and ML operations (`https://stripe.dev/blog/scaling-radar-fighting-fraud-with-agent-assisted-machine-learning`).

### 5.2 Academic Literature (Identifiers listed in `fraud_reading_list.pdf`; not all independently verified here)
1. **Weber et al. (2019)**, *Anti-Money Laundering in Bitcoin: Experimenting with GCNs for Financial Forensics*, `arXiv:1908.02591` (Elliptic).
2. **Fronzetti Colladon & Remondi (2017)**, *Using Social Network Analysis to Prevent Money Laundering*, `doi:10.1016/j.eswa.2016.09.029`.
3. **Savage et al. (2016)**, *Detection of Money Laundering Groups Using Supervised Learning in Networks*, `arXiv:1608.00708` (group/cluster framing).
4. **Dal Pozzolo et al. (2018)**, *Credit Card Fraud Detection: A Realistic Modeling and a Novel Learning Strategy*, `doi:10.1109/TNNLS.2017.2736643` (label delay & temporal splits).
5. **Dou et al. (2020)**, *Enhancing GNN-Based Fraud Detectors against Camouflaged Fraudsters (CARE-GNN)*, `doi:10.1145/3340531.3411903`.
6. **Lu et al. (2022)**, *BRIGHT — Graph Neural Networks in Real-Time Fraud Detection*, `doi:10.1145/3511808.3557136`.
7. **Assumpção et al. (2022)**, *DELATOR: Money Laundering Detection via Multi-Task Learning on Large Transaction Graphs*, `doi:10.1109/BigData55660.2022.10021010`.
8. **Altman et al. (2023)**, *Realistic Synthetic Financial Transactions for Anti-Money Laundering Models (AMLworld)*, `arXiv:2306.16424`.
9. **Bellei et al. (2024)**, *The Shape of Money Laundering (Elliptic2)*, `arXiv:2404.19109`.
10. **Cheng et al. (2025)**, *Graph Neural Networks for Financial Fraud Detection: A Review*, `doi:10.1007/s11704-024-40474-y`.
11. **Johannessen & Jullum**, arXiv:2307.13499 (2023); Norwegian Computing Center lists the *Journal of Finance and Data Science*, vol. 11 (2025). Cite both years and verify final publication metadata before reuse.
12. **Huang**, *Enhancing Anti-Money Laundering by Money Mules Detection on Transaction Graphs*, DOI `10.1145/3766918.3766933`; title/DOI have partial verification only, author, venue, year, and method remain unverified.
13. **Deprez et al.**, arXiv:2405.19383 (2024, v4 2025). The claimed INFORMS venue and final publication year are unverified; use the arXiv citation unless confirmed.
14. **Ahmad & Deodhar (2026)**, *Money-Mule Detection as a Relational Learning Problem (RBIH NFPC)*, `arXiv:2610.21314`.
