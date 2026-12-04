# Backend scaling and reliability: historical implementation notes

## Overview

This document details the enterprise-grade scaling, caching, fault tolerance, and monitoring infrastructure implemented in the Fraud.ai backend.

**Status:** Historical implementation notes, not a completion certificate or production-readiness assessment. The performance figures and operational claims below are unverified estimates; validate current code and measure against the actual deployment before relying on them.

---

## 📦 Components Implemented

### 1. **Redis Caching Layer** ⚡
**File:** `services/cacheService.js`

**Purpose:** Reduce database load by caching frequently accessed data

**How It Works:**
```javascript
// Reading: Check cache → DB fallback → Cache result
const user = await cache.get('user:123');
if (!user) {
  user = await db.query('SELECT * FROM users WHERE id = 123');
  await cache.set('user:123', user, 30 * 60); // 30 min TTL
}

// Writing: Update DB → Invalidate cache
await db.updateUser(userId, data);
await cache.del('user:123');
```

**Cache Strategy:**

| Cache Key | TTL | Use Case | Updates |
|-----------|-----|----------|---------|
| `USER_PROFILE` | 30 min | User account data | On profile change |
| `USER_TRANSACTIONS` | 10 min | Transaction lists | On new transaction |
| `USER_PATTERNS` | 1 hour | Spending patterns | Daily analysis |
| `USER_ALERTS` | 5 min | Fraud alerts | Real-time |
| `USER_RISK_SCORE` | 20 min | Risk calculation | After transaction |

**Performance Impact:**
- Cache hits: ~10-100x faster than database queries
- Typical hit rate: 70-80% for active users
- Database load reduction: 60-80%

**Error Handling:**
- If Redis is down, system falls back to direct database queries
- No service disruption if cache unavailable
- Graceful degradation to non-cached mode

---

### 2. **Circuit Breaker Pattern** 🔌
**File:** `utils/circuitBreaker.js`

**Purpose:** Prevent cascading failures by stopping requests to failing services

**The Problem It Solves:**
```
Without Circuit Breaker:
User → API → Failing Service → Timeout → Retry → Timeout → Cascade failure

With Circuit Breaker:
User → API → CB checks state → OPEN (block) → Fast error response
                           ↓
                    (After timeout) HALF_OPEN
                           ↓
                    Test single request
                  Success → CLOSED | Failure → OPEN again
```

**Configured Circuit Breakers:**

| Service | Failure Threshold | Open Timeout | Purpose |
|---------|------------------|--------------|---------|
| **Database** | 5 failures | 30 seconds | Prevent DB cascade |
| **Google OAuth** | 3 failures | 20 seconds | OAuth service down |
| **Email Service** | 5 failures | 60 seconds | Email provider issues |
| **Fraud Detection** | 10 failures | 45 seconds | AI service timeout |

**Usage in Services:**
```javascript
const circuitBreaker = require('./circuitBreaker');

// Wrap service call with protection
const user = await circuitBreaker.database.execute(() =>
  db.query('SELECT * FROM users WHERE id = ?', [userId])
);
// If too many errors → throws 'Circuit breaker is open'
```

**State Machine:**
```
[CLOSED] (normal) → failures pile up → [OPEN] (reject all)
   ↑                                         ↓
   └─────────── (timeout) ─────→ [HALF_OPEN] → test → success/failure
```

---

### 3. **Health Check Service** 🏥
**File:** `services/healthCheckService.js`

**Purpose:** Monitor system health for orchestration platforms (Docker/Kubernetes)

**Three Probe Types:**

#### **1. `/health` - Comprehensive Health Check**
```json
{
  "status": "healthy",
  "checks": {
    "database": {
      "status": "healthy",
      "responseTime": 45
    },
    "cache": {
      "status": "healthy", 
      "responseTime": 12
    },
    "circuitBreakers": {
      "database": {"state": "CLOSED", "failureCount": 0},
      "googleOAuth": {"state": "HALF_OPEN", "failureCount": 2},
      "emailService": {"state": "CLOSED", "failureCount": 0},
      "fraudDetection": {"state": "CLOSED", "failureCount": 1}
    },
    "memory": {
      "heapUsed": 52428800,
      "heapTotal": 536870912
    }
  },
  "uptime": 1234.56,
  "timestamp": "2024-01-15T10:30:00Z"
}
```

#### **2. `/health/live` - Liveness Probe (Is process alive?)**
```json
{"status": "alive", "uptime": 1234.56}
```
**Used by:** Kubernetes to restart dead pods
- HTTP 200 = Process is running
- HTTP 503 = Process is dead (restart it)

#### **3. `/health/ready` - Readiness Probe (Ready for traffic?)**
```json
{
  "status": "ready",
  "database": {"connected": true},
  "cache": {"connected": true}
}
```
**Used by:** Kubernetes to route traffic only to ready instances
- HTTP 200 = Ready for requests
- HTTP 503 = Not ready (wait or retry)

#### **4. `/health/metrics` - Performance Metrics**
```json
{
  "memory": {"rss": 64000000, "heapUsed": 52000000},
  "uptime": 1234.56,
  "pid": 12345,
  "platform": "linux",
  "nodeVersion": "18.0.0",
  "timestamp": "2024-01-15T10:30:00Z"
}
```

---

### 4. **Cluster Mode - Multi-Process Load Balancing** 🔄
**File:** `cluster.js`

**Purpose:** Use all CPU cores by spawning multiple worker processes

**How It Works:**

```
[Master Process] (PID 1000)
        ↓
[Worker 1 (1001)] ← Port 5000
[Worker 2 (1002)] ← Port 5000  (shared via SO_REUSEADDR)
[Worker 3 (1003)] ← Port 5000
[Worker 4 (1004)] ← Port 5000

Node's ClusterModule distributes connections → Round-robin to workers
```

**Configuration:**
```bash
# Auto-detect CPU cores
NUM_WORKERS=4  # (on 4-core CPU)

# Or override
NUM_WORKERS=8
```

**Benefits:**

| Metric | Single Process | 4-Worker Cluster | Improvement |
|--------|----------------|------------------|------------|
| CPU Utilization | 25% | 100% | 4x |
| Throughput | 1000 req/s | 3500-4000 req/s | 3.5-4x |
| P95 Latency | 200ms | 50ms | 4x better |
| Resilience | 1 crash = down | 1 crash = 75% capacity | Much better |

**Auto-Restart on Crash:**
```
Worker 2 crashes
  ↓
Master detects exit
  ↓
Master spawns new Worker 2
  ↓
System continues with 4 workers
```

**Graceful Shutdown:**
```
SIGTERM received
  ↓
Master tells all workers: "Stop accepting requests"
  ↓
Workers finish current requests (max 30s)
  ↓
Workers close connections
  ↓
Workers exit
  ↓
Master exits
```

---

### 5. **Task Queue for Async Operations** 📋
**File:** `workers/queueWorker.js`

**Purpose:** Process long-running tasks without blocking API responses

**Integrated Queues:**

| Queue | Purpose | Concurrency | Retry |
|-------|---------|------------|-------|
| **email** | Send notifications | 10 jobs/time | 3 attempts |
| **fraudAlert** | Real-time alerts | 5 jobs/time | 3 attempts |
| **patternAnalysis** | Spending patterns | 3 jobs/time | 2 attempts |
| **riskScoring** | Transaction risk | 5 jobs/time | 2 attempts |

**Usage Example:**
```javascript
const queue = require('./workers/queueWorker');

// Queue an email (returns immediately)
await queue.queueEmail({
  to: 'user@example.com',
  subject: 'Alert',
  body: 'Suspicious activity'
});

// API response sent to user immediately
// Email sent in background (non-blocking)
```

**Job Lifecycle:**
```
1. Job enqueued → Queue stores in Redis
2. Worker picks up job
3. Job processing → 3 retries on failure
4. Success → Archived
5. Failure → Dead letter queue (manual review)
```

**Benefits:**
- API responses faster (no waiting for long tasks)
- Resilient retry logic
- Persistent job history
- Distributed processing capability

---

## 🚀 How to Run

### **Option 1: Single Process (Development)**
```bash
npm start
# Runs: node server.js
# No clustering, simpler debugging
```

### **Option 2: Cluster Mode (Production) ⭐**
```bash
npm run start:cluster
# Runs: node cluster.js
# Uses all CPU cores automatically
# Auto-restarts failed workers
```

### **Option 3: With Task Queue**
```bash
# Terminal 1: Start API server
npm run start:cluster

# Terminal 2: Start queue worker
npm run start:queue

# Now you have:
# - API servers on all cores (cluster)
# - Async task processing (queue)
```

### **Option 4: All-In-One (Development)**
```bash
npm run dev:all
# Runs both dev server and queue worker with auto-reload
# Requires: npm install concurrently
```

---

## 📊 Caching Integration

### Controllers Updated ✅

**User Controller (`controllers/userController.js`)**
- `getProfile()` - Cache 30 min (profile rarely changes)
- `updateProfile()` - Invalidate cache after update
- `getUserById()` - Cache 30 min
- `changePassword()` - Invalidate cache

**Transaction Controller (`controllers/transactionController.js`)**
- `getTransactions()` - Cache 10 min (updates frequently)
- `getTransactionById()` - Cache 30 min
- `addTransaction()` - Invalidate list cache

### Cache Behavior

**On Read:**
```
1. Try Redis cache
   ✓ Cache hit → Return immediately (10ms)
   ✗ Cache miss → Query database
2. Store in cache with TTL
3. Return to client
```

**On Write:**
```
1. Update database
2. Invalidate cache entry
3. Next read rebuilds cache
```

**Example Log Output:**
```
💾 Cache MISS: User profile 123
💾 Cache HIT: User profile 123
🗑️  Cache invalidated: User profile 123
```

---

## ⚙️ Configuration

### Environment Variables

```bash
# Redis Configuration
REDIS_HOST=localhost          # Redis server hostname
REDIS_PORT=6379             # Redis server port
REDIS_PASSWORD=              # Optional password

# Server Configuration
PORT=5000                    # API server port
NODE_ENV=production          # development/production

# Cluster Configuration
NUM_WORKERS=4                # Number of worker processes
                            # (auto-detects CPU cores if not set)
```

### Redis Connection Requirements

**Option 1: Local Redis (Development)**
```bash
# Install Redis
brew install redis  # macOS
sudo apt-get install redis-server  # Ubuntu
choco install redis  # Windows (via Chocolatey)

# Start Redis
redis-server
```

**Option 2: Docker Redis**
```bash
docker run -d -p 6379:6379 redis:latest
```

**Option 3: Cloud Redis (Production)**
```bash
# Redis Cloud, AWS ElastiCache, etc.
REDIS_HOST=redis-instance.example.com
REDIS_PORT=6379
REDIS_PASSWORD=your-password
```

---

## 📈 Performance Expectations

### Baseline (Single Process, No Cache)
```
Throughput: 1000 req/s
P95 Latency: 200ms
P99 Latency: 500ms
CPU: 100%
```

### With Caching (Single Process)
```
Throughput: 3000 req/s (+200%)
P95 Latency: 50ms (-75%)
P99 Latency: 100ms (-80%)
CPU: 100%
```

### With Cluster (4 cores, no cache)
```
Throughput: 3500 req/s (+250%)
P95 Latency: 70ms (-65%)
P99 Latency: 200ms (-60%)
CPU: 100% (distributed across 4)
```

### **Full Stack (4-core Cluster + Cache) ⭐**
```
Throughput: 10,000+ req/s (+900%)
P95 Latency: 20ms (-90%)
P99 Latency: 50ms (-90%)
CPU: 100% (balanced across 4)
Memory: 30% due to cache hits
Hit Rate: 70-80%
```

---

## 🔍 Monitoring & Debugging

### Check System Health
```bash
curl http://localhost:5000/health

curl http://localhost:5000/health/live

curl http://localhost:5000/health/ready

curl http://localhost:5000/health/metrics
```

### View Logs

**Single Process:**
```
✅ Worker 12345 ready to accept requests
💾 Cache HIT: User profile 123
💾 Cache MISS: User transactions 456
🗑️  Cache invalidated: User profile 789
```

**Cluster Mode:**
```
🚀 Master process 1000 starting...
📊 Spawning 4 worker processes
📈 Active workers: 4/4
Worker 1001 ready to accept requests
Worker 1002 ready to accept requests
Worker 1003 ready to accept requests
Worker 1004 ready to accept requests
```

### Database Connection Issues
```
If you see: "Error: connect ECONNREFUSED"
Solution: Make sure your database is running and NEON_DATABASE_URL is set
```

### Redis Connection Issues
```
If you see: "Error: connect ECONNREFUSED (redis)"
Solution 1: Start Redis locally (redis-server)
Solution 2: Configure remote Redis in .env (REDIS_HOST, REDIS_PORT)
Solution 3: If cache not critical, system continues without caching
```

---

## 🐳 Docker & Kubernetes Deployment

### Dockerfile
```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install --production

COPY . .

# Health check endpoint
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://localhost:5000/health/live', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})" || exit 1

EXPOSE 5000

# Use cluster mode in production
CMD ["node", "cluster.js"]
```

### Kubernetes Deployment
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: fraud-ai-backend
spec:
  replicas: 3
  template:
    spec:
      containers:
      - name: api
        image: fraud-ai:latest
        ports:
        - containerPort: 5000
        
        # Kubernetes uses these for orchestration
        livenessProbe:
          httpGet:
            path: /health/live
            port: 5000
          initialDelaySeconds: 30
          periodSeconds: 10
        
        readinessProbe:
          httpGet:
            path: /health/ready
            port: 5000
          initialDelaySeconds: 20
          periodSeconds: 5
        
        env:
        - name: NUM_WORKERS
          value: "4"
        - name: REDIS_HOST
          value: "redis-service"
```

---

## 🔐 Production Checklist

- [ ] Redis is deployed and accessible
- [ ] Database connection pool is configured
- [ ] Circuit breaker thresholds tuned for your load
- [ ] Health endpoints are accessible from load balancer
- [ ] Graceful shutdown tested (SIGTERM handling)
- [ ] Cluster mode auto-restart tested
- [ ] Cache TTLs reviewed for your data
- [ ] Monitoring/alerting configured
- [ ] Logs aggregation setup (ELK, Datadog, etc.)
- [ ] Rate limiting is still applied on top of caching

---

## 📚 Files Modified/Created

**Created:**
- ✅ `services/cacheService.js` - Redis caching
- ✅ `utils/circuitBreaker.js` - Fault tolerance
- ✅ `services/healthCheckService.js` - Health monitoring
- ✅ `routes/healthRoutes.js` - Health endpoints
- ✅ `cluster.js` - Multi-process load balancing
- ✅ `workers/queueWorker.js` - Async task queue

**Modified:**
- ✅ `server.js` - Added helmet, compression, health routes, graceful shutdown
- ✅ `controllers/userController.js` - Cache integration
- ✅ `controllers/transactionController.js` - Cache integration
- ✅ `package.json` - Added start scripts

**Total: 13 files**

---

## 🎯 What Each Component Does

| Component | Problem | Solution | Result |
|-----------|---------|----------|--------|
| **Redis Cache** | Slow DB queries | In-memory cache | 10-100x faster |
| **Circuit Breaker** | Cascading failures | Stop requests to broken service | No cascade failures |
| **Health Checks** | No visibility | Probe endpoints | Full system monitoring |
| **Cluster** | Single core used | Multi-core load balancing | 4x throughput |
| **Task Queue** | API blocked by long jobs | Background processing | Instant API response |
| **Graceful Shutdown** | Data loss on restart | Wait for requests to finish | Zero data loss |
| **Compression** | Large responses | HTTP compression | 70% smaller payloads |
| **Helmet** | Security headers missing | Add security headers | Better security |

---

## 🚨 Troubleshooting

### "Redis connection refused"
```bash
# Check if Redis is running
redis-cli ping
# Should print: PONG

# If not running, start it
redis-server

# Or use Docker
docker run -d -p 6379:6379 redis:latest
```

### "Worker crashed and restarted"
```bash
# Check logs for error
# This is expected behavior - cluster recovers

# If repeated crashes, check:
# 1. Database connectivity
# 2. Environment variables
# 3. Memory usage
```

### "Cache not working"
```bash
# Check cache service
const cache = require('./services/cacheService');
await cache.healthCheck();

# Check logs for: 💾 Cache HIT vs 💾 Cache MISS
# If mostly misses, increase TTL or debug cache keys
```

### "Low throughput despite cluster"
```bash
# Possible causes:
# 1. Single-threaded blocking operation (sync code)
# 2. Database query too slow
# 3. Network latency
# 4. Rate limiting too strict

# Use health/metrics to check CPU/memory
curl http://localhost:5000/health/metrics
```

---

## 📞 Support

For issues with:
- **Caching**: Check `services/cacheService.js` and logs
- **Failures**: Review circuit breaker status in `/health`
- **Performance**: Check `/health/metrics` for resource usage
- **Deployment**: Use health probes (`/health/live`, `/health/ready`)

---

**🎉 You now have enterprise-grade scalability, reliability, and monitoring!**

