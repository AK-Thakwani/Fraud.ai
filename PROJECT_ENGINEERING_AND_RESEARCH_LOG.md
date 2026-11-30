# Fraud.ai — Complete Engineering, Dataset, Efficiency & Research Log

**Last Updated:** 2026-11-30  
**Repository:** https://github.com/AK-Thakwani/Fraud.ai  
**Scope:** End-to-end record of all implemented fixes, 2026 fraud defense modules, trained models, datasets, measured latencies, security hardening, FAST-NUCES SRS/SDS deliverables, and verified literature references. Every metric and file path below was directly observed in this repository and its test runs.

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
   - `evaluateAppScamRisk(tx, context)` combines `is_on_call`, `biometricsRisk` (RAT/AnyDesk/TeamViewer, copy-paste, robotic keystrokes), non-contact payee status, VPN usage, overnight transfer window (`01:00–05:00`), and context URL/message scam signals.
   - Classifies APP typologies: `REMOTE_ACCESS_COERCION`, `BANK_IMPERSONATION_VISHING`, `INVESTMENT_OR_JOB_LURE`, `SOCIAL_ENGINEERING_PRESSURE`, or `NONE`.
   - Computes `expectedLoss` and `psr5050LiabilityShare` (50% APP split-liability exposure).
   - Enforces a timed cooling-off hold (`60s` or `180s`) in Redis/in-memory cache (`cacheService.js`) with `POST /api/fraud/cooling-off/resolve` (blocks premature `CONFIRM` with HTTP `409` + `remainingSeconds`; allows immediate `CANCEL`).
   - Emits real-time WebSocket `alert:app_scam_intervention` via `transactionController.js`.
2. **Trained Pakistan Mule Network Detector & 2-Hop Ring Clustering** (`backend/ml_service/train_mule_model.py`, `backend/services/muleGraphService.js`):
   - Trained a Binary Mule Classifier (`mule_xgb_model.pkl`) and 10-Class Typology Classifier (`mule_typology_model.pkl`) on 25 identity-graph, pass-through flow, cross-institution, channel (`raast`/`1ibft`), and temporal features.
   - Exposed `POST /score-mule` on `ml_service:5001` and wired `mlService.scoreMule(...)` into `muleGraphService.detectFanInAndSmurfing`, suppressing legitimate look-alikes (`kameti`, `remittance`, `merchant`, `normal`) and falling back to deterministic fan-in/smurfing rules when ML is offline.
   - Added `clusterMuleRing` in `muleGraphService.js` using BFS over 7-day `user ↔ device / ip / merchant` edges to group connected accounts into a single `clusterId` (`ring_<hash>`) and `clusterRiskScore`.
3. **Expected Loss & Live Drift Telemetry**:
   - `POST /score` on `ml_service:5001` returns `expectedLoss`.
   - `GET /metrics` on `ml_service:5001` and `GET /api/fraud/intelligence-summary` expose PSI/KS temporal drift, `iso_score_range`, `mule_detection`, `mule_lookalike_fpr`, and `mule_silo_delay_benchmark`.

### 1.3 Security & Architectural Loopholes Fixed
- **WebSocket Auth & `userId` Spoofing** (`backend/websocket/socketManager.js`): Removed `'your_jwt_secret'` fallback, aligned JWT decoding (`decoded.user?.id || decoded.id`), and enforced `socket.userId` on `transaction:verify`.
- **Pre-Settlement Status Gate** (`backend/controllers/transactionController.js`): Added `settlementStatus` (`BLOCKED`, `HELD_COOLING_OFF`, `PENDING_REVIEW`, `SETTLED`) on transaction responses.
- **Internal Microservice Auth & Remote-Train Lock** (`backend/ml_service/api.py`, `ai-engine/api.py`, `mlService.js`, `aiService.js`): Added `X-Internal-API-Key` verification when `INTERNAL_API_KEY` is set, disabled `POST /train` unless `ALLOW_REMOTE_TRAIN=true` (`403` otherwise), changed default Flask bind host to `127.0.0.1`, and restricted `ai-engine` CORS to `CORS_ORIGINS`.
- **Merchant DoS Protection** (`backend/services/fraudService.js`, `backend/controllers/aiController.js`): `blockTarget` requires `admin`/`analyst` role (`isPrivileged`) or `>= 3` distinct reports before setting `MerchantRegistry.is_blocked = true` globally.
- **Mobile Telemetry Tampering & Stripping** (`backend/middleware/biometricsMiddleware.js`): Flags missing telemetry on `mobile` channels (`+0.10`) and verifies `x-telemetry-signature` HMAC-SHA256 when `TELEMETRY_HMAC_SECRET` is set (`+0.25` on mismatch).
- **Secret Hygiene**: Added root `.gitignore` excluding `.env`, `*.env`, `ai-engine/kaggle.json`, datasets, and large `.npy` caches; redacted exposed OAuth client credentials from `BACKEND_AUDIT_REPORT.md`.

### 1.4 FAST-NUCES Documentation Deliverables
- `docs/SRS_FAST_NUCES.md` and Word `docs/Fraud_ai_SRS_v1.0.docx` (`265,865 B`, 39 tables, 2 embedded diagrams).
- `docs/SDS_FAST_NUCES.md` and Word `docs/Fraud_ai_SDS_v1.0.docx` (`861,898 B`, 14 tables, 10 embedded diagrams).
- Generator script: `docs/generate_fast_nuces_docs.py`.

---

## 2. How Efficiency & Accuracy Were Increased

1. **Parallel I/O Execution (`Promise.allSettled` / `Promise.all`)**:
   - In `backend/services/fraudService.js`, Phase 1 fetches user spending stats, merchant risk, web reputation, URL scan, SMS scan, cached merchant audit, and hardware mule-ring check concurrently. Phase 2 runs `mlService.scoreTransaction`, AI merchant audit, `detectFanInAndSmurfing`, and `clusterMuleRing` in parallel.
2. **Tiered Caching & In-Memory Fallback**:
   - `backend/services/cacheService.js` caches merchant trust registry (5 min), merchant AI audits (48h), and cooling-off holds (15m) in Redis with automatic failover to an in-memory `Map` after 3 failed Redis attempts.
3. **Separating Low-Latency Scoring (`5001`) from Heavy SHAP Explanations (`5002`)**:
   - `ml_service:5001` serves XGBoost + Isolation Forest without per-request `pred_contribs=True` SHAP overhead, keeping median latency around `26–32 ms` while `ai-engine:5002` handles SHAP explanations (`58–68 ms` median), URL scans (`10.5–11.2 ms`), and SMS scans (`3.4–3.9 ms`).
4. **LLM Multi-Tier Circuit Breaker**:
   - `backend/services/aiService.js` fails over automatically from NVIDIA NIM → Hugging Face Llama-3 → local Ollama SLM, preventing external LLM latency or downtime from blocking transaction scoring.
5. **Zero-Leakage & Look-Alike Suppression**:
   - `StandardScaler` and `iso_score_range` are fitted strictly on `X_train`.
   - Training on the Pakistan Financial Mule Network eliminates false positives on legitimate `kameti`, `remittance`, and `merchant` hubs (`0.00%` FPR on held-out test accounts).

---

## 3. Measured Model Performance & Latency (Directly Observed)

### 3.1 Held-Out Model Benchmarks
- **Tabular Transaction Ensemble (`backend/ml_service/train.py`, `472,432` train / `118,108` test)**:
  - XGBoost AUC: `79.79%` | Recall: `64.29%` | Accuracy: `78.73%` | PSI: `0.0000`
- **AI Engine Transaction Ensemble (`ai-engine/train.py`, `330,702` train / `70,865` val / `70,865` test)**:
  - Ensemble ROC-AUC: `0.7227` | PR-AUC: `0.1051`
- **SMS / Message Scam Model (`spam.csv` 20% test split, $n = 1,115$, threshold `0.35`)**:
  - Accuracy: `97.31%` | Precision: `96.12%` | Recall: `83.22%` | F1: `89.21%` | ROC-AUC: `97.53%`
- **URL Phishing Model (`malicious_phish.csv` 20% test sample, $n = 20,000$, 4 classes)**:
  - 4-Class Accuracy: `77.22%` | Macro-F1: `62.63%`
- **Pakistan Financial Mule Network (`80,000` train / `20,000` held-out test accounts, `1,000,000` txns)**:
  - Binary Mule Detector (`@0.7`): ROC-AUC `1.0000` | PR-AUC `0.9998` | Precision `99.04%` | Recall `99.52%` (`413/415`) | F1 `99.28%`
  - Look-Alike FPR: `kameti` `0.00%` (`0/37`), `remittance` `0.00%` (`0/38`), `merchant` `0.00%` (`0/38`), `normal` `0.02%` (`4/19,472`)
  - 10-Class Typology Classifier: Accuracy `99.97%` | Macro-F1 `99.14%`
- **Silo & Delayed-Label Benchmark (`backend/ml_service/benchmark_silo_and_delay.py`)**:
  - Single-bank silos: `HBL` (`100.0%` recall), `Meezan` (`100.0%` recall), `Wallet_A` (`98.15%` recall)
  - Delayed-label learning (`fraud_reports.csv` only): Day 30 recall `18.80%` (F1 `0.3101`) → Day 60 recall `36.87%` (F1 `0.4567`) → Day 90 recall `43.86%` (F1 `0.4866`)

### 3.2 Warm Endpoint Latency (25 Iterations via Flask `test_client`)
| Endpoint | Cases Tested | p50 Latency | Avg Latency | Under 32 ms? |
|---|---|---:|---:|---|
| `ml_service:5001` `POST /score` | 2 NEG + 2 POS (`4/4` correct) | 26.08–32.13 ms | 27.44–32.96 ms | Borderline (`p95` up to 44.65 ms) |
| `ai-engine:5002` `POST /score` | 2 NEG + 2 POS (`4/4` correct) | 58.10–68.48 ms | 60.81–73.98 ms | No (per-request SHAP `pred_contribs`) |
| `ml_service:5001` `POST /score-mule` | 4 POS + 3 NEG (`7/7` correct) | 14.81–19.71 ms | 13.85–25.33 ms | **Yes** |
| `ai-engine:5002` `POST /scan-url` | 2 NEG + 2 POS (`4/4` correct) | 10.49–11.20 ms | 10.46–11.58 ms | **Yes** |
| `ai-engine:5002` `POST /scan-message` | 2 NEG + 2 POS (`4/4` correct) | 3.36–3.87 ms | 3.48–4.15 ms | **Yes** |
| `appScamService.evaluateAppScamRisk` | 1 NEG + 1 POS (`1,000` runs) | — | 0.0153 ms | **Yes** |

### 3.3 Automated Test Suites
- Backend Jest (`npm test -- --no-coverage`): **4/4 suites, 98/98 tests passing** (`validators.test.js`, `Fraudservice.test.js`, `appScamAndMule.test.js`, `securityHardening.test.js`).
- Shared Python Core (`unittest fraud_ml_core/test_scoring.py`): **5/5 tests passing**.
- Flask Auth & Remote-Train Hardening (`test_client()`): `/health` `200`, missing key `401`, valid key `200`, `/train` `403` when `ALLOW_REMOTE_TRAIN=false`.

---

## 4. Datasets Used & Evaluated

| Dataset | Purpose in Fraud.ai | Scale | Notes |
|---|---|---|---|
| **ULB Credit Card & IEEE-CIS** (`backend/ml_service/prepare_data.py`) | 15-feature tabular fraud ensemble (`ml_service` & `ai-engine`) | `472,432` train / `118,108` test | Dual-schema preprocessing with zero-leakage scaling |
| **Malicious URLs** (`ai-engine/data/malicious_phish.csv`) | 4-class URL phishing/malware scanner (`ai-engine`) | `~651K` URLs (`20K` test sample) | 17 lexical/structural URL features |
| **UCI SMS Spam Collection** (`ai-engine/data/spam.csv`) | SMS/message scam classifier (`ai-engine`) | `5,572` messages (`1,115` test) | TF-IDF (3,000 features) + XGBoost (`0.35` threshold) |
| **Pakistan Financial Mule Network** (`sarimahsan/pakistan-financial-mule-network`, MIT) | Binary mule detector, 10-class typology, silo & delayed-label benchmarks | `100,000` accounts, `1,000,000` txns, 8 institutions | 6 mule typologies + 3 legit look-alikes (`kameti`, `remittance`, `merchant`) |
| **Dataset Comparison Package** (`ai-engine/data/fraud_mule_datasets/fraud_dataset_comparison.xlsx`) | Evaluated 23 datasets (18 network, 5 payment/card) | 23 datasets scored | Ranks `IBM AMLworld HI-Small` (`4.4/5`) & `RBIH NFPC Phase 2` (`4.4/5`) as top external benchmarks |

---

## 5. Articles, Regulatory Reports & Academic References

### 5.1 Industry & Regulatory Reports (2023–2026)
1. **FATF, INTERPOL & Egmont Group (2023)**, *Illicit Financial Flows from Cyber-Enabled Fraud* — Mule, herder, facilitator, and catcher role taxonomy (`https://www.fatf-gafi.org/`).
2. **FATF (2026)**, *Combating End-to-End Illicit Financial Flows Linked to Scam Compounds* — Traces victim payments through mule accounts and virtual assets across 60+ jurisdictions.
3. **FinCEN (2026)**, *FinCEN Identifies Nearly $13 Billion Linked to Suspected Digital Asset Scams* — SAR red flags for mule/shell/stablecoin chains (`https://www.fincen.gov/`).
4. **UK Payment Systems Regulator (PSR, 2024)**, *PS24/7 Faster Payments APP Scams Reimbursement Requirement* — 50:50 sending/receiving bank liability rule driving pre-settlement APP and mule interception (`https://www.psr.org.uk/`).
5. **UK Finance (2026)**, *Annual Fraud Report 2026* — APP fraud and receiving-account mule trends.
6. **Reserve Bank Innovation Hub (RBIH, 2024)**, *MuleHunter.ai* — National shared mule-scoring utility architecture (`https://docs.rbihub.in/mule-hunter`).
7. **BioCatch (2025 / 2026)**, *168% Spike in Detected Money Laundering Accounts* & *Global Scams Report* — Mobile scam prevalence, RAT/screen-sharing coaching, and behavioral biometrics.
8. **Global Anti-Scam Alliance (GASA) & Feedzai (2025)**, *Global State of Scams Report 2025* (`https://www.feedzai.com/global-state-of-scams-report-2025/`).
9. **Sardine**, *Leading U.S. Neobank Busts Laundering Ring Spanning 3,000+ Accounts* — Multi-hop device/graph clustering (`https://www.sardine.ai/`).
10. **Ryan Drapeau & Sai Samant, Stripe (2026)**, *Scaling Radar: Fighting Fraud with Agent-Assisted Machine Learning* — Late-reported fraud label failure modes and ML operations (`https://stripe.dev/blog/scaling-radar-fighting-fraud-with-agent-assisted-machine-learning`).

### 5.2 Academic Literature (Verified Identifiers from `fraud_reading_list.pdf`)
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
11. **Johannessen & Jullum (2025)**, *Finding Money Launderers Using Heterogeneous Graph Neural Networks*, `doi:10.1016/j.jfds.2025.100175`.
12. **Huang (2025)**, *Enhancing Anti-Money Laundering by Money Mules Detection on Transaction Graphs*, `doi:10.1145/3766918.3766933`.
13. **Deprez et al. (2026)**, *Network Analytics for Anti-Money Laundering — Systematic Review & Experimental Evaluation*, `doi:10.1287/ijds.2024.0042`.
14. **Ahmad & Deodhar (2026)**, *Money-Mule Detection as a Relational Learning Problem (RBIH NFPC)*, `arXiv:2610.21314`.
