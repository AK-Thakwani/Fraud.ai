# 📋 Fraud.ai Documentation Templates & Boilerplate

Ready-to-use markdown templates and code snippets you can copy directly into your project.

---

## 1. docs/API_DOCS.md

```markdown
# 🌐 Fraud.ai API Documentation

**Base URL**: `http://localhost:5000/api`  
**Version**: v1.0  
**Authentication**: JWT Bearer Token  
**Response Format**: JSON

---

## Authentication Endpoints

### Register (Email/Password)

**Request**
```http
POST /auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePass123!",
  "name": "John Doe"
}
```

**Response (201 Created)**
```json
{
  "success": true,
  "message": "Registration successful",
  "user": {
    "id": "usr_123",
    "email": "user@example.com",
    "name": "John Doe"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Error Response (400)**
```json
{
  "success": false,
  "error": "Email already exists"
}
```

**Validation Rules**
- Email: Valid email format
- Password: 8+ chars, uppercase, lowercase, number, special char
- Name: 2-50 characters

---

### Login (Email/Password)

**Request**
```http
POST /auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePass123!"
}
```

**Response (200 OK)**
```json
{
  "success": true,
  "user": {
    "id": "usr_123",
    "email": "user@example.com",
    "name": "John Doe"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

---

### Verify OTP

**Request**
```http
POST /auth/verify-otp
Content-Type: application/json

{
  "email": "user@example.com",
  "otp": "123456"
}
```

**Response (200 OK)**
```json
{
  "success": true,
  "message": "OTP verified",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

---

### Forgot Password

**Request**
```http
POST /auth/forgot-password
Content-Type: application/json

{
  "email": "user@example.com"
}
```

**Response (200 OK)**
```json
{
  "success": true,
  "message": "Password reset email sent",
  "resetTokenExpiresIn": "30 minutes"
}
```

---

### Reset Password

**Request**
```http
POST /auth/reset-password
Content-Type: application/json

{
  "token": "reset_token_from_email",
  "newPassword": "NewSecurePass123!"
}
```

---

### Change Password (Auth Required)

**Request**
```http
POST /auth/change-password
Authorization: Bearer YOUR_JWT_TOKEN
Content-Type: application/json

{
  "currentPassword": "OldPass123!",
  "newPassword": "NewPass123!"
}
```

---

## User Endpoints

### Get Profile (Auth Required)

**Request**
```http
GET /users/profile
Authorization: Bearer YOUR_JWT_TOKEN
```

**Response (200 OK)**
```json
{
  "success": true,
  "user": {
    "id": "usr_123",
    "email": "user@example.com",
    "name": "John Doe",
    "riskScore": 0.15,
    "createdAt": "2026-04-17T10:30:00Z",
    "emailVerified": true
  }
}
```

---

### Update Profile (Auth Required)

**Request**
```http
PUT /users/profile
Authorization: Bearer YOUR_JWT_TOKEN
Content-Type: application/json

{
  "name": "John Smith",
  "phone": "+1234567890"
}
```

---

## Transaction Endpoints

### Create Transaction (Auth Required)

**Request**
```http
POST /transactions
Authorization: Bearer YOUR_JWT_TOKEN
Content-Type: application/json

{
  "amount": 500.00,
  "merchantName": "Amazon",
  "category": "Shopping",
  "paymentType": "Credit Card",
  "currency": "USD",
  "description": "Electronics purchase"
}
```

**Response (201 Created)**
```json
{
  "success": true,
  "transaction": {
    "id": "txn_456",
    "userId": "usr_123",
    "amount": 500.00,
    "merchantName": "Amazon",
    "category": "Shopping",
    "fraudScore": 0.23,
    "riskLevel": "LOW",
    "status": "APPROVED",
    "createdAt": "2026-04-17T14:30:00Z"
  }
}
```

---

### List Transactions (Auth Required)

**Request**
```http
GET /transactions?page=1&limit=10&sortBy=date&order=desc
Authorization: Bearer YOUR_JWT_TOKEN
```

**Response (200 OK)**
```json
{
  "success": true,
  "transactions": [
    {
      "id": "txn_456",
      "amount": 500.00,
      "merchantName": "Amazon",
      "fraudScore": 0.23,
      "riskLevel": "LOW",
      "createdAt": "2026-04-17T14:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 145,
    "pages": 15
  }
}
```

---

## Fraud Detection Endpoints

### Analyze Transaction for Fraud

**Request**
```http
POST /fraud/analyze
Content-Type: application/json

{
  "userId": "usr_123",
  "amount": 2500.00,
  "merchantName": "Unknown Merchant",
  "category": "Electronics",
  "location": {
    "latitude": 40.7128,
    "longitude": -74.0060
  },
  "deviceInfo": {
    "userAgent": "Mozilla/5.0...",
    "ipAddress": "192.168.1.1"
  }
}
```

**Response (200 OK)**
```json
{
  "success": true,
  "analysis": {
    "fraudProbability": 0.87,
    "riskLevel": "HIGH",
    "recommendation": "REVIEW",
    "factors": [
      {
        "factor": "new_device",
        "impact": 0.20,
        "description": "New device detected"
      },
      {
        "factor": "location_change",
        "impact": 0.18,
        "description": "Unusual location"
      },
      {
        "factor": "amount_deviation",
        "impact": 0.15,
        "description": "Amount 5x user average"
      }
    ],
    "shap_explanation": {
      "baseValue": 0.025,
      "featureContributions": {...}
    }
  }
}
```

---

### Get Fraud Alerts (Auth Required)

**Request**
```http
GET /fraud/alerts?status=UNREVIEWED&limit=20
Authorization: Bearer YOUR_JWT_TOKEN
```

**Response (200 OK)**
```json
{
  "success": true,
  "alerts": [
    {
      "id": "alert_789",
      "transactionId": "txn_456",
      "fraudScore": 0.87,
      "riskLevel": "HIGH",
      "status": "UNREVIEWED",
      "createdAt": "2026-04-17T14:35:00Z",
      "explanation": {...}
    }
  ]
}
```

---

### Report Fraud (Auth Required)

**Request**
```http
POST /fraud/report
Authorization: Bearer YOUR_JWT_TOKEN
Content-Type: application/json

{
  "transactionId": "txn_456",
  "fraudType": "UNAUTHORIZED_CHARGE",
  "description": "I did not make this purchase"
}
```

**Response (201 Created)**
```json
{
  "success": true,
  "report": {
    "id": "report_111",
    "transactionId": "txn_456",
    "fraudType": "UNAUTHORIZED_CHARGE",
    "status": "OPEN",
    "createdAt": "2026-04-17T14:40:00Z"
  }
}
```

---

## Pattern & Analytics Endpoints

### Get Spending Patterns (Auth Required)

**Request**
```http
GET /patterns/spending?days=30
Authorization: Bearer YOUR_JWT_TOKEN
```

**Response (200 OK)**
```json
{
  "success": true,
  "patterns": {
    "averageDailySpend": 125.50,
    "averageTransactionAmount": 45.30,
    "topMerchants": [
      {
        "name": "Amazon",
        "count": 15,
        "totalSpend": 850.00
      }
    ],
    "spendingByCategory": {
      "Shopping": 2150.00,
      "Groceries": 890.00,
      "Gas": 340.00
    },
    "weeklyTrend": [125, 140, 132, 145, 160, 155, 150]
  }
}
```

---

### Get Anomalies (Auth Required)

**Request**
```http
GET /patterns/anomalies?days=7
Authorization: Bearer YOUR_JWT_TOKEN
```

**Response (200 OK)**
```json
{
  "success": true,
  "anomalies": [
    {
      "transactionId": "txn_789",
      "anomalyScore": 0.92,
      "reason": "Amount 8x above average",
      "detectedAt": "2026-04-17T14:30:00Z"
    }
  ]
}
```

---

## Health & Monitoring Endpoints

### System Health

**Request**
```http
GET /health
```

**Response (200 OK)**
```json
{
  "status": "healthy",
  "timestamp": "2026-04-17T15:00:00Z",
  "services": {
    "database": "healthy",
    "redis": "healthy",
    "aiEngine": "healthy"
  },
  "metrics": {
    "uptime": 86400,
    "requestsPerSecond": 250,
    "averageLatency": 45,
    "errorRate": 0.001
  }
}
```

---

## Rate Limiting

| Endpoint | Limit | Window |
|----------|-------|--------|
| POST /auth/login | 5 attempts | 15 minutes |
| POST /auth/register | 5 accounts | 1 hour |
| POST /auth/verify-otp | 5 attempts | 10 minutes |
| POST /auth/forgot-password | 3 requests | 1 hour |
| POST /transactions | 50 | 1 hour |
| GET /fraud/alerts | 100 | 1 hour |

---

## Error Codes

| Code | Status | Meaning |
|------|--------|---------|
| 200 | OK | Success |
| 201 | Created | Resource created |
| 400 | Bad Request | Invalid input |
| 401 | Unauthorized | No/invalid token |
| 403 | Forbidden | No permission |
| 404 | Not Found | Resource not found |
| 429 | Too Many Requests | Rate limited |
| 500 | Server Error | Internal error |

---

## Authentication

All protected endpoints require:

```
Authorization: Bearer YOUR_JWT_TOKEN
```

### Getting a Token

1. Register or login
2. Save the returned `token`
3. Include in `Authorization` header

### Token Expiry

Tokens expire after **24 hours**. Re-login to get a new token.

---

## Pagination

Endpoints that return lists support pagination:

```
GET /transactions?page=2&limit=25

Response:
{
  "data": [...],
  "pagination": {
    "page": 2,
    "limit": 25,
    "total": 150,
    "pages": 6,
    "hasMore": true
  }
}
```

---

## Filtering & Sorting

### Common Filter Parameters

```
?status=HIGH
?riskLevel=MEDIUM
?fraudType=UNAUTHORIZED
?startDate=2026-04-01
?endDate=2026-04-17
```

### Common Sort Parameters

```
?sortBy=createdAt&order=desc
?sortBy=amount&order=asc
?sortBy=fraudScore&order=desc
```

---
```

---

## 2. docs/SECURITY.md

```markdown
# 🔐 Security & Compliance

## Security Grade: A+

Fraud.ai implements enterprise-grade security measures across all layers.

---

## Authentication & Authorization

### JWT (JSON Web Tokens)
- **Expiry**: 24 hours
- **Signing Algorithm**: HS256
- **Secret**: Securely stored in environment variables
- **Payload**: User ID, email, role

```javascript
// JWT Structure
Header: { "alg": "HS256", "typ": "JWT" }
Payload: { "userId": "usr_123", "email": "user@example.com", "iat": 1234567890, "exp": 1234567890 }
Signature: HMACSHA256(header.payload, secret)
```

### Password Security
- **Hashing**: Bcrypt with 10 salt rounds
- **Validation**: 8+ chars, uppercase, lowercase, number, special char
- **Never Stored**: Plaintext passwords never logged
- **Reset Flow**: Email verification required

### OAuth 2.0 (Google)
- Token verification with Google servers
- Auto-user creation on first login
- Account linking for existing users
- Secure redirect URIs

---

## Encryption

### In Transit
- **HTTPS/TLS 1.3** - All traffic encrypted
- **HSTS Headers** - Force HTTPS
- **Certificate Pinning** - (Optional for mobile)

### At Rest
- **Database**: PostgreSQL native encryption
- **Passwords**: Bcrypt hashing
- **Sensitive Data**: Encrypted fields (if needed)
- **Backups**: Encrypted storage

---

## Rate Limiting & DDoS Protection

### Rate Limits

**Authentication Endpoints**
```
POST /auth/login           5 attempts / 15 minutes
POST /auth/register        5 new accounts / 1 hour
POST /auth/verify-otp      5 attempts / 10 minutes
POST /auth/forgot-password 3 requests / 1 hour
```

**API Endpoints**
```
GET /transactions          100 requests / 1 hour
POST /transactions         50 requests / 1 hour
GET /fraud/alerts          100 requests / 1 hour
POST /fraud/report         10 requests / 1 hour
```

### DDoS Protection
- Cloudflare or similar CDN recommended
- WAF (Web Application Firewall) ready
- Circuit breaker for downstream services

---

## Input Validation

### Validators in Place

```
validateEmail()           - RFC 5322 compliant
validatePassword()        - Strength requirements
validateAmount()          - Positive numbers only
validateIPAddress()       - IPv4/IPv6 format
validatePhoneNumber()     - International format
validateCategory()        - Whitelist of allowed values
validateTransactionData() - Full transaction schema
```

### SQL Injection Prevention
- All queries use parameterized statements
- No string concatenation in SQL
- ORM validation (if applicable)

### XSS Protection
- React escapes HTML by default
- Content-Security-Policy headers
- Input sanitization on backend

### CSRF Protection
- Same-origin policy enforced
- SameSite cookies
- CORS whitelisting

---

## API Security

### Helmet Security Headers
```javascript
{
  'Content-Security-Policy': "default-src 'self'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
}
```

### CORS Configuration
```javascript
{
  origin: ['https://yourdomain.com', 'https://app.yourdomain.com'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}
```

---

## Data Protection

### Personally Identifiable Information (PII)
- Not logged in debug outputs
- Masked in error messages
- Encrypted in transit
- Minimal retention (30 days after account deletion)

### Payment Information
- **Card data**: Not stored (use Stripe/similar)
- **Bank details**: Encrypted if stored
- **PCI DSS**: Compliance-ready

### Audit Logs
- Every fraud decision logged
- Every API call logged
- User action logged
- 90-day retention

---

## Database Security

### PostgreSQL
- **SSL Connections**: Required for production
- **Least Privilege**: Minimal user permissions
- **Backups**: Encrypted, off-site
- **Monitoring**: Query performance, slow logs

### Credentials
- Never commit to Git
- Use `.env` files (excluded from version control)
- Environment variables in production
- Rotate credentials quarterly

---

## Compliance

### GDPR (EU Data Protection)
- ✅ Data access on demand
- ✅ Right to delete (account deletion)
- ✅ Data portability
- ✅ Privacy by design
- ✅ Privacy policy documentation

### PCI DSS (Payment Card Industry)
- ✅ No card data storage
- ✅ Secure transmission
- ✅ Access controls
- ✅ Regular audits

### HIPAA (Health Insurance Portability)
- ✅ Encryption standards
- ✅ Access controls
- ✅ Audit logs
- ✅ Business Associate Agreement

### SOC 2 Type II
- ✅ Security controls
- ✅ Availability
- ✅ Processing integrity
- ✅ Confidentiality
- ✅ Privacy

---

## Threat Monitoring

### Suspicious Activity Detection
- Multiple failed login attempts → Lock account
- Unusual transaction patterns → Flag for review
- Geographic anomalies → Require verification
- Rapid API calls → Rate limit + block

### Security Alerts
- Failed login from new location
- Password change request
- Account access from unusual IP
- Large transaction attempt

---

## Incident Response

### If Breach Suspected

1. **Immediate** (0-1 hour)
   - Isolate affected systems
   - Stop data access
   - Preserve logs

2. **Short-term** (1-24 hours)
   - Investigate scope
   - Notify affected users
   - Enable backup authentication

3. **Medium-term** (1-7 days)
   - Full forensic analysis
   - Patch vulnerabilities
   - Audit all access

4. **Long-term**
   - Communicate findings
   - Implement preventative measures
   - Update security policies

---

## Security Best Practices

### For Developers
- [ ] Use HTTPS in development (ngrok)
- [ ] Never commit secrets
- [ ] Regular dependency updates
- [ ] Code review process
- [ ] Security testing (OWASP Top 10)

### For Operations
- [ ] Regular backups (daily)
- [ ] Database encryption
- [ ] Access logging
- [ ] Security monitoring
- [ ] Incident response plan

### For Users
- [ ] Use strong passwords
- [ ] Enable 2FA (when available)
- [ ] Don't share tokens
- [ ] Report suspicious activity
- [ ] Update password periodically

---

## Dependency Management

### Node.js Dependencies
```bash
# Check for vulnerabilities
npm audit

# Fix vulnerabilities
npm audit fix

# Update dependencies safely
npm update --save
```

### Python Dependencies
```bash
# Check for vulnerabilities
pip check

# Update dependencies
pip install --upgrade -r requirements.txt
```

---

## SSL/TLS Certificates

### Let's Encrypt (Free)
```bash
# Install Certbot
sudo apt-get install certbot python3-certbot-nginx

# Generate certificate
sudo certbot certonly --standalone -d yourdomain.com

# Auto-renewal
sudo systemctl enable certbot.timer
```

### Certificate Pinning (Mobile Apps)
```javascript
// Pin certificate for extra security
const cert = fs.readFileSync('certificate.pem');
const agent = new https.Agent({ ca: cert });
```

---

## Summary

| Layer | Protection |
|-------|-----------|
| **Network** | HTTPS/TLS, WAF, DDoS |
| **Application** | Input validation, rate limiting, helmet |
| **Authentication** | JWT, Bcrypt, OAuth 2.0 |
| **Database** | Encryption, parameterized queries |
| **Data** | PII protection, audit logs |
| **Compliance** | GDPR, PCI DSS, SOC 2 ready |

---
```

---

## 3. docs/SETUP.md

```markdown
# 🚀 Setup Guide

Get Fraud.ai running locally in 15 minutes.

---

## Prerequisites

### Minimum Requirements
- Node.js 18+ LTS
- Python 3.9+
- PostgreSQL 14+
- Redis 6+
- Git
- 4GB RAM, 2GB disk space

### Optional (Recommended)
- Docker & Docker Compose
- VS Code (IDE)
- Postman (API testing)
- Git GUI (GitKraken)

---

## Option 1: Local Development (Recommended)

### Step 1: Clone Repository

```bash
git clone https://github.com/yourusername/fraud-ai.git
cd fraud-ai
```

### Step 2: Setup Backend

```bash
cd backend

# Install dependencies
npm install

# Create environment file
cp .env.example .env

# Edit .env with your values
nano .env
```

**.env Template**
```env
# Server
NODE_ENV=development
PORT=5000

# Database
PG_URI=postgresql://user:password@localhost:5432/fraudai

# Authentication
JWT_SECRET=your-super-secret-jwt-key-at-least-32-chars
JWT_EXPIRY=24h

# Google OAuth
GOOGLE_CLIENT_ID=YOUR_CLIENT_ID.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=YOUR_CLIENT_SECRET

# Redis
REDIS_URL=redis://localhost:6379

# Email (Optional)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password

# Logging
LOG_LEVEL=info
```

**Getting Google OAuth Credentials**
1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create new project
3. Enable Google+ API
4. Create OAuth 2.0 credentials (Web application)
5. Add `http://localhost:5000` as authorized origin
6. Add `http://localhost:5000/api/auth/google/callback` as redirect URI
7. Copy Client ID & Secret

**Setup Database**
```bash
# If PostgreSQL installed locally:
psql -U postgres -h localhost -c "CREATE DATABASE fraudai;"

# Or use Neon Cloud:
# 1. Create account at https://neon.tech
# 2. Create database
# 3. Copy connection string to PG_URI in .env
```

**Setup Redis**
```bash
# macOS
brew install redis
brew services start redis

# Linux
sudo apt-get install redis-server
sudo systemctl start redis-server

# Windows (use WSL)
wsl
sudo apt-get install redis-server
sudo systemctl start redis-server

# Or use cloud Redis (Redis Cloud)
```

**Initialize Database**
```bash
# Run migrations
npm run db:init

# Seed sample data (optional)
npm run db:seed
```

**Start Backend**
```bash
# Development mode (auto-reload)
npm run dev

# Or production simulation with clustering
npm run start:cluster
```

Expected output:
```
✅ Express server running on port 5000
✅ PostgreSQL connected to fraudai
✅ Redis connected
✅ WebSocket ready
```

### Step 3: Setup AI Engine

```bash
cd ../ai-engine

# Create virtual environment
python -m venv venv

# Activate venv
source venv/bin/activate  # Linux/macOS
# or
venv\Scripts\activate     # Windows

# Install dependencies
pip install -r requirements.txt

# Train models on sample data
python train_advanced.py

# Start Flask API
python api.py
```

Expected output:
```
 * Running on http://127.0.0.1:5001
 * Model loaded: XGBoost (fraud_model.joblib)
 * SHAP Explainer initialized
```

### Step 4: Setup Frontend

```bash
cd ../frontend

# Install dependencies
npm install

# Create environment file
cp .env.local.example .env.local
```

**.env.local Template**
```env
VITE_API_URL=http://localhost:5000/api
VITE_WS_URL=ws://localhost:5000
VITE_GOOGLE_CLIENT_ID=YOUR_CLIENT_ID.apps.googleusercontent.com
```

**Start Frontend**
```bash
npm run dev
```

Expected output:
```
  VITE v5.0.0 ready in 234 ms

  ➜  Local:   http://localhost:5173/
  ➜  press h to show help
```

### Step 5: Test Everything Works

**Test Backend API**
```bash
# Health check
curl http://localhost:5000/health

# Expected response
{
  "status": "healthy",
  "services": {
    "database": "healthy",
    "redis": "healthy",
    "aiEngine": "healthy"
  }
}
```

**Test AI Engine**
```bash
curl -X POST http://localhost:5001/score \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 500,
    "hour_of_day": 14,
    "is_weekend": false,
    "merchant_risk_score": 0.2
  }'
```

**Test Frontend**
- Visit `http://localhost:5173`
- You should see login page

### Step 6: Create Test Account

```bash
# Register via API
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "TestPassword123!",
    "name": "Test User"
  }'

# Or use the frontend login page
# Click "Don't have an account?"
```

**Test Account Credentials**
```
Email: test@example.com
Password: TestPassword123!
```

---

## Option 2: Docker Setup (Production-Like)

### Prerequisites
- Docker installed
- Docker Compose installed

### Quick Start

```bash
# From root directory
docker-compose up --build

# Watch logs
docker-compose logs -f

# Stop services
docker-compose down
```

### Verify Services

```bash
# Backend
curl http://localhost:5000/health

# AI Engine
curl http://localhost:5001/health

# Frontend
curl http://localhost:5173
```

### Docker Compose File

```yaml
version: '3.9'

services:
  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: fraudai
      POSTGRES_USER: user
      POSTGRES_PASSWORD: password
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

  backend:
    build:
      context: .
      dockerfile: Dockerfile.backend
    ports:
      - "5000:5000"
    environment:
      PG_URI: postgresql://user:password@postgres:5432/fraudai
      REDIS_URL: redis://redis:6379
      JWT_SECRET: dev-secret-key
    depends_on:
      - postgres
      - redis
      - ai-engine

  ai-engine:
    build:
      context: ./ai-engine
      dockerfile: Dockerfile
    ports:
      - "5001:5001"

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    ports:
      - "5173:5173"

volumes:
  postgres_data:
```

---

## Troubleshooting

### Backend won't start

**Error**: `ECONNREFUSED` on PostgreSQL

```bash
# Check if PostgreSQL is running
psql -U postgres -h localhost

# If not:
# macOS
brew services start postgresql

# Linux
sudo systemctl start postgresql

# Windows
# Start PostgreSQL service in Services
```

**Error**: `ECONNREFUSED` on Redis

```bash
# Check if Redis is running
redis-cli ping

# If not:
# macOS
brew services start redis

# Linux
sudo systemctl start redis-server
```

### AI Engine won't start

**Error**: `ModuleNotFoundError: No module named 'xgboost'`

```bash
# Activate venv and reinstall
source venv/bin/activate
pip install -r requirements.txt --upgrade
python api.py
```

### Frontend won't connect

**Error**: `WebSocket connection failed`

```bash
# Make sure backend is running
curl http://localhost:5000/health

# Check .env.local is correct
cat .env.local

# Clear browser cache
# Hard refresh: Ctrl+Shift+R (Windows/Linux)
#              Cmd+Shift+R (Mac)
```

### Port already in use

```bash
# Find process using port
lsof -i :5000  # macOS/Linux
netstat -ano | findstr :5000  # Windows

# Kill process
kill -9 <PID>  # macOS/Linux
taskkill /PID <PID> /F  # Windows
```

---

## Verify Installation

### Checklist

- [ ] `npm run dev` works in backend
- [ ] `python api.py` works in ai-engine
- [ ] `npm run dev` works in frontend
- [ ] Can visit http://localhost:5173
- [ ] Can register new account
- [ ] Can login with credentials
- [ ] Dashboard loads (real-time may not work until connected)
- [ ] Can add a transaction

---

## Next Steps

1. **Explore the Code**
   - Check `/backend/server.js` for entry point
   - Review `/frontend/src/pages` for UI
   - Look at `/ai-engine/api.py` for ML

2. **Read Documentation**
   - API_DOCS.md for endpoint reference
   - ARCHITECTURE.md for system design
   - SECURITY.md for safety info

3. **Run Tests**
   ```bash
   cd backend
   npm test
   
   cd ../ai-engine
   python -m pytest
   ```

4. **Deploy**
   - Follow docs/DEPLOYMENT.md
   - Choose AWS/GCP/Azure/Heroku
   - Set environment variables

5. **Customize**
   - Adjust fraud detection thresholds
   - Add custom features
   - Train with your own data

---

## Getting Help

- 📖 [Full Documentation](../README.md)
- 💬 [Discord Community](https://discord.gg/yourserver)
- 🐛 [Report Issues](https://github.com/yourrepo/issues)
- 📧 [Email Support](support@fraud-ai.dev)

---
```

---

## 4. CONTRIBUTING.md

```markdown
# 🤝 Contributing to Fraud.ai

We love contributions! Whether it's bug reports, feature requests, or code, all help is appreciated.

---

## Getting Started

### 1. Fork & Clone

```bash
# Fork on GitHub, then:
git clone https://github.com/YOUR_USERNAME/fraud-ai.git
cd fraud-ai
git remote add upstream https://github.com/ORIGINAL_OWNER/fraud-ai.git
```

### 2. Setup Development Environment

Follow [SETUP.md](./docs/SETUP.md)

### 3. Create Feature Branch

```bash
git checkout -b feature/amazing-feature
```

---

## Development Workflow

### Before Coding

- Check open issues/PRs to avoid duplicates
- Open issue for your feature
- Wait for maintainer feedback

### Code Style

**JavaScript/React**
```bash
# Format code
npm run format

# Lint code
npm run lint

# Fix linting issues
npm run lint:fix
```

**Python**
```bash
# Format
black ai-engine/

# Lint
pylint ai-engine/

# Type check
mypy ai-engine/
```

### Commit Messages

```
feat: add fraud ring detection
fix: resolve WebSocket memory leak
docs: update API documentation
style: format code with prettier
test: add unit tests for SHAP explainer
refactor: simplify transaction router
```

### Testing

```bash
# Backend tests
cd backend
npm test

# Frontend tests
cd frontend
npm test

# AI Engine tests
cd ai-engine
python -m pytest
```

### Submitting PR

1. Update documentation
2. Add tests for new features
3. Ensure all tests pass
4. Create descriptive PR with context

---

## Types of Contributions

### 🐛 Bug Reports
- Describe the bug
- Steps to reproduce
- Expected behavior
- Screenshots if applicable

### ✨ Features
- Description of feature
- Use cases
- API changes (if any)
- Example usage

### 📚 Documentation
- README improvements
- Code comments
- Architecture docs
- Troubleshooting guides

### 🧪 Tests
- Unit tests
- Integration tests
- Performance tests
- Security tests

---

## Code Review Process

1. PR reviewed by maintainers
2. Changes requested (if needed)
3. Approve & merge
4. Feature released in next version

---
```

---

## 5. .github/ISSUE_TEMPLATE/feature_request.md

```markdown
---
name: Feature Request
about: Suggest a feature for Fraud.ai
labels: enhancement
---

## Description
Clear description of feature

## Use Case
Why do you need this feature?

## Proposed Solution
How should this work?

## Alternative Solutions
Any alternatives you considered?

## Additional Context
Any other information?
```

---

## 6. Deployment Scripts

**deploy.sh**
```bash
#!/bin/bash

# Fraud.ai Deployment Script

set -e

echo "🚀 Fraud.ai Deployment Started..."

# Build
echo "📦 Building application..."
npm run build

# Test
echo "🧪 Running tests..."
npm test

# Deploy
echo "☁️ Deploying to production..."
npm run deploy

# Verify
echo "✅ Verifying deployment..."
curl https://yourdomain.com/health

echo "🎉 Deployment complete!"
```

**docker-build.sh**
```bash
#!/bin/bash

# Build Docker images
docker build -t fraud-ai-backend:latest -f Dockerfile.backend .
docker build -t fraud-ai-frontend:latest -f Dockerfile.frontend .
docker build -t fraud-ai-ml:latest -f ai-engine/Dockerfile .

# Tag for registry
docker tag fraud-ai-backend:latest your-registry/fraud-ai-backend:latest
docker tag fraud-ai-frontend:latest your-registry/fraud-ai-frontend:latest
docker tag fraud-ai-ml:latest your-registry/fraud-ai-ml:latest

# Push
docker push your-registry/fraud-ai-backend:latest
docker push your-registry/fraud-ai-frontend:latest
docker push your-registry/fraud-ai-ml:latest

echo "✅ Docker images pushed"
```

---

These templates are ready to copy-paste into your project. Start with the high-priority ones (API_DOCS, SECURITY, SETUP) this week!
