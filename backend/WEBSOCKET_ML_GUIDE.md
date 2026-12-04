# WebSocket + ML prototype guide

**Date:** March 18, 2026  
**Status:** Historical prototype guide; not production validation.
**Architecture:** Prototype WebSocket scoring flow

The performance figures, training/deployment claims, and readiness statements in this guide are not verified evidence. Customer approve/reject events are recorded as user feedback only; they are not fraud labels and do not trigger retraining.

---

## 📋 Overview

The prototype includes code paths for:
- ✅ Real-time WebSocket alerts
- ✅ XGBoost ML model for scoring
- ✅ Automatic learning from user feedback
- ✅ Fallback rule-based scoring
- ✅ Kubernetes-ready health checks

---

## 🎯 Architecture

```
┌─────────────────────────────────────────────────┐
│           React Frontend (Port 3000)            │
│    Receives real-time alerts via WebSocket      │
└────────────────────┬────────────────────────────┘
                     │
          WebSocket Connection (socket.io)
                     │
┌────────────────────▼────────────────────────────┐
│    Node.js Express Backend (Port 5000)          │
│  ├─ Transaction API routes                      │
│  ├─ WebSocket handler (SocketManager)           │
│  ├─ Fraud Service (calls ML API)                │
│  ├─ ML Service Bridge (HTTP to Python)          │
│  └─ Cache + Queue (Redis)                       │
└────────────────────┬────────────────────────────┘
                     │
                HTTP (axios)
                     │
┌────────────────────▼────────────────────────────┐
│   Python ML Service (Port 5001)                 │
│  ├─ XGBoost Fraud Classifier                    │
│  ├─ Isolation Forest (Anomaly Detection)        │
│  ├─ Feature Extraction                          │
│  └─ Flask API (/score, /batch, /metrics)        │
└────────────────────┬────────────────────────────┘
                     │
                Training Data
                     │
┌────────────────────▼────────────────────────────┐
│   Training Pipeline (BullMQ)                    │
│  ├─ Customer feedback is stored separately      │
│  └─ Model training/deployment is not automatic  │
└─────────────────────────────────────────────────┘
```

---

## 📊 Which ML Model We're Using

### **XGBoost classifier**

XGBoost is used in the prototype model path. The historical weight, tree count, latency, accuracy, and production-use claims below were not independently verified. Do not treat this guide as evidence of serving configuration or model quality.

**How it works:**
- Ensemble of 100 decision trees
- Each tree learns fraud patterns
- Combined voting = final fraud score
- Threshold at 0.6 for high-risk

### **Isolation Forest**
```
Why Isolation Forest?
✅ Detects anomalies (unusual transactions)
⚠️ Configuration and performance are not established by this guide
```

**How it works:**
- Creates random decision trees
- Anomalies get isolated faster than normal transactions
- Score: -1 (anomaly) to +1 (normal)
- Combined with XGBoost for better decisions

### **Score interpretation**

Serving scores and thresholds are uncalibrated risk indices, not probability guarantees or automatic authorization decisions. Review the current scoring code and policy before relying on any example below.

---

## 🔌 WebSocket Events

### **Real-Time Alert Flow**

```
1. User makes transaction
   ↓
2. Backend calls ML API (async)
   ↓
3. Risk score returned
   ↓
4. If suspicious (score > 0.6):
   ├─ Send WebSocket alert
   ├─ User receives notification
   ├─ User can approve/reject
   └─ Customer feedback is stored separately, not used as a model label
```

### **Frontend Implementation** (React)

```javascript
import { io } from 'socket.io-client';

// Connect to backend
const socket = io('http://localhost:5000', {
  auth: {
    userId: '123',
    token: 'jwt_token_here'
  }
});

// Listen for fraud alerts
socket.on('alert:fraud', (alert) => {
  console.log(`⚠️ Suspicious transaction: ${alert.transactionId}`);
  console.log(`Risk Score: ${alert.riskScore}`);
  console.log(`Reason: ${alert.reason}`);
  
  // Show UI alert to user
  showFraudAlert({
    title: 'Unusual Activity Detected',
    message: alert.reason,
    transactionId: alert.transactionId,
    riskScore: alert.riskScore,
    actions: ['Approve', 'Block', 'Call Support']
  });
});

// User approves transaction
function approveTransaction(transactionId) {
  socket.emit('transaction:approve', { transactionId });
}

// User rejects transaction
function rejectTransaction(transactionId) {
  socket.emit('transaction:reject', { transactionId });
}

// Subscribe to alerts
socket.emit('subscribe:fraudAlerts');
```

### **Backend WebSocket Events**

| Event | From | Direction | Purpose |
|-------|------|-----------|---------|
| `user:authenticate` | Client | → | Authenticate WebSocket connection |
| `transaction:verify` | Client | → | Request fraud check for transaction |
| `transaction:approve` | Client | → | Record customer approval as feedback |
| `transaction:reject` | Client | → | Record customer rejection as feedback |
| `subscribe:fraudAlerts` | Client | → | Listen for fraud notifications |
| `alert:fraud` | Backend | ← | Real-time fraud alert to user |
| `transaction:confirmed` | Backend | ← | Confirmation of user approval |
| `error:*` | Backend | ← | Error messages |

---

## 📐 Feature Engineering (15 Features)

The model uses these features from transactions:

| # | Feature | Example | Purpose |
|---|---------|---------|---------|
| 1 | **amount** | 500.00 | Transaction amount |
| 2 | **hour_of_day** | 14 | Hour (0-23) |
| 3 | **day_of_week** | 3 | Day (0=Mon, 6=Sun) |
| 4 | **is_weekend** | 0 | Boolean |
| 5 | **merchant_risk_score** | 0.3 | Historical merchant risk |
| 6 | **category_risk** | 0.4 | Category risk (shopping vs utilities) |
| 7 | **user_avg_amount** | 100.00 | User's average amount |
| 8 | **user_transaction_count** | 50 | How many txns user made |
| 9 | **user_days_active** | 30 | Days since first transaction |
| 10 | **user_failed_attempts** | 0 | Recent login failures |
| 11 | **location_change** | 0 | New location detected |
| 12 | **new_merchant** | 1 | Merchant never seen before |
| 13 | **new_device** | 0 | Device never used |
| 14 | **amount_deviation** | 4.0 | % different from average |
| 15 | **velocity_score** | 0.2 | Transaction velocity |

---

## 🚀 How to Start

### **1. Start the Backend (Node.js)**

```bash
# Terminal 1: Start API server with WebSocket
npm run start:cluster

# Or single-process for development
npm start
```

Output:
```
✅ Server running on port 5000
WebSocket enabled on port 5000
```

### **2. Start the Python ML Service**

```bash
# Terminal 2: Install Python packages (first time only)
pip install flask numpy scikit-learn xgboost pandas

# Then start the ML API server
cd ml_service
python -m api.py
```

Output:
```
🚀 Starting Fraud Detection ML API...
📊 Model: XGBoost + Isolation Forest
📍 Endpoints: /score, /score/batch, /metrics, /health
🌐 Running on http://localhost:5001
```

### **3. Start the Task Queue**

```bash
# Terminal 3: Background processing
npm run start:queue
```

Output:
```
🔄 Task Queue Worker started and listening for jobs...
Queues: email, fraudAlert, patternAnalysis, riskScoring
```

### **4. Connect Frontend**

Frontend connects via WebSocket:
```javascript
const socket = io('http://localhost:5000');
socket.emit('user:authenticate', { userId: '123', token: 'jwt' });
```

---

## 🧠 Model training boundary

Customer decisions are not ground-truth fraud labels. The WebSocket approve/reject handlers do not add records to a model-training dataset, alter a model score, or trigger retraining. Model updates must use a separately governed, verified-label process.

### **Retraining Manually**

```bash
# Python: Train with historical data
python ml_service/fraud_model.py --train

# Node: Trigger retraining via API
curl -X POST http://localhost:5000/api/fraud/retrain
```

---

## 📊 ML API Endpoints

### **Score Single Transaction**
```bash
POST http://localhost:5001/score

Request:
{
  "transactionId": "123",
  "userId": "456",
  "amount": 500,
  "merchant": "Amazon",
  "category": "SHOPPING",
  "user_avg_amount": 100,
  "user_transaction_count": 50,
  ...
}

Response:
{
  "transactionId": "123",
  "riskScore": 0.35,
  "isFraud": false,
  "confidence": 0.35,
  "explanation": "Amount 5x your average | New merchant",
  "recommendation": "APPROVE",
  "processingTime": 45
}
```

### **Score Multiple Transactions**
```bash
POST http://localhost:5001/score/batch

Request:
{
  "transactions": [
    {...tx1...},
    {...tx2...}
  ]
}

Response:
{
  "results": [
    {...prediction1...},
    {...prediction2...}
  ],
  "count": 2
}
```

### **Get Model Metrics**
```bash
GET http://localhost:5001/metrics

Response:
{
  "model": {
    "name": "XGBoost Fraud Detector",
    "version": "1.0",
    "features": 15,
    "estimators": 100
  },
  "performance": {
    "auc": 0.88,
    "precision": 0.85,
    "recall": 0.82
  }
}
```

### **Health Check**
```bash
GET http://localhost:5001/health

Response:
{
  "status": "healthy",
  "service": "fraud-detection-ml",
  "timestamp": "2024-01-15T10:30:00Z"
}
```

---

## 🔧 Configuration

### **Environment Variables**

```bash
# .env file

# Node Backend
PORT=5000
NODE_ENV=production
FRONTEND_URL=http://localhost:3000

# Python ML Service
ML_API_URL=http://localhost:5001
ML_API_TIMEOUT=10000

# Redis (cache & queue)
REDIS_HOST=localhost
REDIS_PORT=6379
```

### **Model Thresholds** (Tunable)

In `fraudService.js`:
```javascript
if (prediction.riskScore > 0.7) recommendation = 'BLOCK';
else if (prediction.riskScore > 0.5) recommendation = 'REVIEW';
else recommendation = 'APPROVE';
```

Adjust based on:
- Business requirements
- False positive tolerance
- Fraud rate
- User experience

---

## 📈 Expected Performance

### **Scoring Speed**
- Single transaction: 30-50ms
- Batch (100 txns): 500-700ms
- Throughput: 1000+ txns/sec

No latency, throughput, AUC, precision, recall, or F1 figures are independently verified by this guide. Do not treat historical estimates as model-performance evidence.

### **Resource Usage**
- Memory: 200-300 MB (ML model)
- CPU: 10-20% per ML score
- Latency p95: <100ms

---

## 🐛 Debugging

### **Test ML API**

```bash
# Manual score request
curl -X POST http://localhost:5001/score \
  -H "Content-Type: application/json" \
  -d '{
    "transactionId": "TEST-001",
    "amount": 500,
    "user_avg_amount": 100,
    ...
  }'
```

### **Check WebSocket Connection**

```javascript
// In browser console
socket.on('connect', () => {
  console.log('✅ Connected to backend');
});

socket.on('disconnect', () => {
  console.log('❌ Disconnected from backend');
});

socket.on('error', (error) => {
  console.log('⚠️ WebSocket error:', error);
});
```

### **Check Model Health**

```bash
curl http://localhost:5001/health
curl http://localhost:5001/metrics
```

### **Monitor Training**

```bash
# Check training data
SELECT COUNT(*) FROM TrainingData WHERE retrained = FALSE;

# Check model versions
SELECT * FROM ModelMetrics ORDER BY created_at DESC LIMIT 5;
```

---

## 🎯 Next Steps

1. **Train Initial Model**
   - Collect historical transaction data
   - Label as fraud/legitimate
   - Run training pipeline

2. **Connect Frontend**
   - Implement WebSocket client
   - Build alert UI
   - Add approval/rejection buttons

3. **Test Integration**
   - Send test transactions
   - Verify alerts arrive
   - Confirm user feedback flows work

4. **Monitor & Iterate**
   - Track model accuracy
   - Adjust thresholds
   - Collect more training data
   - Retrain as needed

---

## 📁 Files Created

**WebSocket:**
- ✅ `websocket/socketManager.js` - Real-time handler

**ML Service (Python):**
- ✅ `ml_service/fraud_model.py` - XGBoost + Isolation Forest
- ✅ `ml_service/api.py` - Flask API server

**Node Services:**
- ✅ `services/mlService.js` - Node → Python bridge
- ✅ `services/fraudService.js` - Updated with ML scoring

**Updated Files:**
- ✅ `server.js` - Added WebSocket initialization
- ✅ `package.json` - Added socket.io dependency

---

## 📞 Support

For issues:

1. **WebSocket not connecting?**
   - Check frontend URL in CORS config
   - Verify token/auth
   - Check browser console for errors

2. **ML API timeout?**
   - Start Python service (port 5001)
   - Check ML_API_URL in .env
   - Verify network connectivity

3. **Low accuracy?**
   - Collect more training data
   - Check feature values make sense
   - Retrain model with balanced dataset

4. **High latency?**
   - Check ML API response time
   - Profile XGBoost predictions
   - Consider caching predictions

---

**🎉 You now have a Sadapay-style AI fraud detection system!**

Real-time alerts + Smart learning + Accurate predictions = 🚀

