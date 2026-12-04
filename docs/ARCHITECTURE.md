# Fraud.AI Architecture

## Project Structure Overview

```
fraud.ai/
├── backend/          # Node.js/Express REST API
├── frontend/         # React.js Web Application
├── ai-engine/        # Python ML Fraud Detection Model
└── docs/            # Documentation
```

### Implemented architecture and limits

The project is a prototype, not a production-certified fraud platform. The Node.js backend coordinates transaction APIs, PostgreSQL persistence, configured scoring services, graph-linkage checks, and optional AI-generated narratives. These components do not establish a trained graph-neural-network architecture, a latency guarantee, or automatic payment authorization.

- Graph-related checks inspect available entity links; they are not relational embeddings or proof of a trained GNN.
- XGBoost TreeSHAP attributions explain the XGBoost component in log-odds space. They are not causal explanations, calibrated probability changes, or a full-ensemble explanation.
- Risk scores and thresholds are uncalibrated prototype indices; they must not be presented as verified fraud probabilities.
- AI-generated narratives and SAR-style text are drafts for human review. They do not make deterministic decisions or file a regulatory report.
- No production latency, accuracy, throughput, or real-world fraud-prevention result is claimed here.

### Multi-Dataset Support Strategy (ULB & IEEE-CIS)

Fraud.ai supports multi-dataset training and evaluation:
- **Default Dataset (ULB European Credit Card)**: 284,807 transactions (0.172% fraud rate). Fast real-time baseline for edge latency benchmarks.
- **Enterprise Dataset (IEEE-CIS E-Commerce Fraud)**: 590,540 transactions with device telemetry, card types, and IP domain details (3.5% fraud rate).
- **Auto-Detection Pipeline (`prepare_data.py`)**: Dynamically extracts 15 normalized features regardless of which dataset source is placed in `backend/ml_service/data/`.

## Technology Stack

### Backend
- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: PostgreSQL
- **Auth**: JWT + Bcrypt
- **Validation**: Custom validators

### Frontend
- **Framework**: React 19
- **State Management**: React Context API
- **API Client**: Fetch API
- **Styling**: CSS

### AI Engine
- **Language**: Python
- **ML Libraries**: Scikit-learn, XGBoost, Pandas
- **Deployment**: Flask/FastAPI

## Database Schema

### Core Tables
1. **Users** - User accounts and risk profiles
2. **Transactions** - Financial transactions
3. **FraudAnalysis** - AI fraud predictions
4. **LoginAttempts** - Login history for security
5. **SpendingPatterns** - User spending baselines
6. **FraudAlerts** - Fraud notifications

## Architecture Layers

### Backend Layers

#### 1. Routes Layer
```
routes/
  ├── authRoutes.js
  ├── transactionRoutes.js
  └── fraudRoutes.js
```
**Purpose**: Define API endpoints

#### 2. Controllers Layer
```
controllers/
  ├── authController.js
  ├── transactionController.js
  └── fraudController.js
```
**Purpose**: Handle HTTP requests/responses

#### 3. Services Layer
```
services/
  ├── authService.js
  ├── transactionService.js
  └── fraudService.js
```
**Purpose**: Business logic and data operations

#### 4. Validators Layer
```
validators/
  ├── authValidator.js
  └── transactionValidator.js
```
**Purpose**: Input validation

#### 5. Middleware Layer
```
middleware/
  ├── authMiddleware.js
  ├── errorHandler.js
  └── validationMiddleware.js
```
**Purpose**: Cross-cutting concerns

#### 6. Config Layer
```
config/
  ├── db.js
  └── constants.js
```
**Purpose**: Configuration and constants

#### 7. Utils Layer
```
utils/
  ├── logger.js
  └── response.js
```
**Purpose**: Reusable utilities

### Frontend Structure

```
frontend/src/
├── components/       # Reusable UI components
├── pages/           # Full page views
├── services/        # API communication
├── hooks/           # Custom React hooks
├── context/         # State management
└── App.js          # Main app component
```

## Data Flow

### User Registration Flow
1. User submits form → **RegisterPage**
2. Calls → **authAPI.register()**
3. Triggers → **authSlice/authContext** state update
4. Stores token in localStorage
5. Redirects to Dashboard

### Transaction Flow
1. User adds transaction → **AddTransactionForm**
2. Calls → **transactionAPI.addTransaction()**
3. Backend receives in → **transactionController**
4. Service layer → **transactionService.addTransaction()**
5. Stores in DB + updates **SpendingPatterns**
6. Calls `backend/ml_service` for the current transaction fraud score; the separate `ai-engine` exposes URL/message scanning and its own `/score` endpoint.
7. Stores result in **FraudAnalysis** table
8. If fraud detected → Creates **FraudAlert**

### Fraud Detection Flow
1. Transaction created
2. **transactionService** calculates patterns
3. Calls the configured Python scoring service; production transaction scoring currently uses `backend/ml_service`.
4. **fraudService.createFraudAnalysis()** stores result
5. If fraud probability > threshold:
   - Creates **FraudAlert**
   - Notifies user
6. User sees alert in dashboard

## Key Features by Month

### Month 1 (Current)
- ✅ User registration/login
- ✅ Transaction CRUD
- ✅ Database schema
- ✅ API structure (clean architecture)
- ✅ Login attempt tracking
- ✅ Spending pattern tracking

### AI Services (Current)
- `backend/ml_service` serves production transaction and mule scoring on port `5001`.
- `ai-engine` serves URL scanning, message scanning, and a separate transaction-scoring API on port `5002`.
- The Node transaction-scoring client targets `backend/ml_service`; `ai-engine /score` is not currently that client path.

### Month 3 (Analytics & Reporting)
- ⏳ Dashboard with fraud trends
- ⏳ Admin panel
- ⏳ Report generation
- ⏳ Performance metrics

## Error Handling

- **Controllers** → Call Services
- **Services** → Throw errors with messages
- **Routes** → Use **asyncHandler** middleware
- **Errors** → Passed to **errorHandler** middleware
- **errorHandler** → Sends standardized JSON response

## Security Measures

1. **Password**: Bcrypt hashing (10 salt rounds)
2. **Auth**: JWT tokens (5 hour expiry)
3. **Input**: Validation on all endpoints
4. **Logs**: Login attempts tracked
5. **Database**: Parameterized queries (SQL injection prevention)

## Deployment Considerations

- **Backend**: Render.com or AWS
- **Frontend**: Vercel or Netlify
- **Database**: AWS RDS or Managed PostgreSQL
- **AI Model**: Deployed as separate Flask/FastAPI service
