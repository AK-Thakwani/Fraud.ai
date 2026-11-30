# Fraud.ai Project Summary & AI Architecture

This document provides a comprehensive overview of everything accomplished in the Fraud.ai project so far. It strictly details the AI models we are using, how the `ai-engine` operates, and the overall technology stack of the application.

## 🤖 1. Which AI Models Are We Using?

The Fraud.ai platform currently employs a hybrid AI architecture, utilizing different models for different specialized tasks:

1. **Transaction Fraud Detection (XGBoost)**
   - **Model**: `XGBClassifier` (eXtreme Gradient Boosting)
   - **Purpose**: This is the core machine learning model that predicts the probability of a transaction being fraudulent based on behavioral and transactional data.
   - **Location**: Trained via `train_advanced.py` and saved as `fraud_model.joblib`. Evaluated on a behavioral dataset achieving high accuracy with ROC-AUC scoring.

2. **Explainable AI / SHAP (Shapley Additive exPlanations)**
   - **Model**: `shap.TreeExplainer`
   - **Purpose**: We use this to interrogate the XGBoost model. Instead of just returning a "fraud score", SHAP breaks down exactly *why* the transaction was flagged (e.g., "Amount vs Usual Spend is 5x higher").

3. **Neural Sentinel / AI Assistant (LLM / Generative AI)**
   - **Model**: Meta's `llama-3.1-70b-instruct` (via NVIDIA API) — originally branded internally as a DeepSeek proxy.
   - **Purpose**: Powers the chat interface for analysts and provides Merchant Verification summaries based on public knowledge, reviews, and reputation data. It is strictly prompted to act as an Expert Business Intelligence Auditor and Fraud Analyst.
   - **Location**: Triggered in the Node.js backend through `aiService.js`.

---

## ⚙️ 2. What is inside the `ai-engine`?

The `ai-engine` is our standalone Python microservice that handles all the heavy lifting for transaction classification and risk scoring. Here is the operational breakdown:

### Architecture
- **Flask API (`api.py`)**: A lightweight web server running on port 5001. It exposes endpoints like `/score` to accept transaction data from the main Node.js backend.
- **Model Loader**: On startup, it pre-loads `fraud_model.joblib` and `feature_names.joblib` into memory to ensure low-latency predictions. It also initializes the `SHAP.TreeExplainer`.

### Feature Engineering
Before feeding a transaction to XGBoost, `api.py` extracts a highly specific feature vector:
- `amount`, `hour_of_day`, `day_of_week`, `is_weekend` (Temporal & Monetary)
- `merchant_risk_score`, `merchant_web_trust`, `category_risk` (Target Reputation)
- `user_avg_amount`, `user_transaction_count`, `user_days_active`, `user_failed_attempts` (User Profile)
- `location_change`, `new_merchant`, `new_device`, `amount_deviation`, `velocity_score` (Anomalies)

### Scoring & Explanation Pipeline
1. Receives JSON payload representing the transaction.
2. Formats the data into the identical feature vector shape the XGBoost model was trained on.
3. Generates a risk probability (`riskScore`).
4. Runs SHAP to find the exact features that pushed the score higher or lower (`riskFactors`).
5. Translates standard generic outputs into human-readable recommendations ("APPROVE", "REVIEW", or "BLOCK") with precise textual explanations.

### Training Scripts
- **`train.py` & `train_advanced.py`**: Scripts responsible for reading `training_data.csv`, performing train-test splits, hyperparameter tuning (`max_depth`, `learning_rate`), scaling positive weights to handle imbalanced datasets, and saving the final `.joblib` objects.
- **`credit-card-fraud-detection-with-99-83-accuracy.ipynb`**: The Jupyter Notebook used for initial exploratory data analysis (EDA) and model prototyping.

---

## 🏗️ 3. Full Project Breakdown: What We Have Done So Far

Below is everything integrated into Fraud.ai across the entire stack:

### Frontend (React v19 + Vite)
- **Dashboard & UI**: Built a stunning, responsive, dark-mode style UI using Tailwind CSS.
- **Authentication**: User login/registration flows. Fixed missing form labels and accessibility warnings.
- **Transaction Flow**: Real-time mock transaction creation interface. 
- **Explainability UI (Alerts)**: Created modern modal components (`FraudAlertModal`) and a Risk Analysis page featuring SHAP contribution breakdowns, giving physical visualizations to the risks.
- **DeepSeek Integration**: Visual feedback and loading states built into the UI when initiating a DeepSeek-based Merchant Verification audit.
- **Performance**: Resolved widespread React hook dependency issues (`useEffect`), unstable list keys, and general console warnings for a clean developer experience.

### Backend (Node.js + Express)
- **Database Architecture**: Structured the app with PostgreSQL to safely store Users, Transactions, and Alerts.
- **Services layer (`aiService.js`)**: Linked NVIDIA's LLM engine for Merchant Auditing and chat. Tuned the prompt to permanently restrict the AI to auditing and fraud-analysis tasks.
- **Services layer (`transactionService.js`)**: Core transaction handler that coordinates with the Python `ai-engine` to get the score, before saving it into the PostgreSQL database.
- **Middleware Integration**: Implemented JWT authentication middleware (`authMiddleware.js`) and database validation scripts (`check_db.js`, `fix_db.js`).
- **Real-time Engine**: Set up `Socket.io` bindings so the frontend can receive live updates when high-risk transactions occur.

### Machine Learning / Optimization
- **Genetic Algorithm**: Prototyped GA optimizations to analyze best mathematical thresholds in previous tests.
- **A* Search Adjustments**: Modeled topology tests based on heuristic values for analytical searches. 
- **Production AI Tuning**: Tuned the XGBoost model weights to minimize False Positives and heavily penalize False Negatives (missing a fraud event).

### The Current State
The project is structurally stable. The Node.js server seamlessly processes authentication and transaction requests. High-risk transactions are passed to the Python microservice, scored by XGBoost, explained by SHAP, and returned to the dashboard in real-time. Concurrent to this, analysts can interrogate the LLM to verify merchant reputation or analyze behavioral patterns safely.
