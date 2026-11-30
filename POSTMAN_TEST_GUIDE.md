# Postman API Testing Guide for Fraud.ai

## Base URL
```
http://localhost:5000
```

## 1. Authentication Tests

### Test 1.1: Register User (Public)
**Method:** POST  
**URL:** `http://localhost:5000/api/auth/register`  
**Headers:**
```
Content-Type: application/json
```
**Body (raw JSON):**
```json
{
  "name": "Test User",
  "email": "testuser@fraud.ai",
  "password": "TestPass123"
}
```
**Expected Response:** 201 Created
```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": 1,
      "name": "Test User",
      "email": "testuser@fraud.ai"
    }
  }
}
```

---

### Test 1.2: Login User (Public)
**Method:** POST  
**URL:** `http://localhost:5000/api/auth/login`  
**Headers:**
```
Content-Type: application/json
```
**Body (raw JSON):**
```json
{
  "email": "testuser@fraud.ai",
  "password": "TestPass123"
}
```
**Expected Response:** 200 OK
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": 1,
      "name": "Test User",
      "email": "testuser@fraud.ai"
    }
  }
}
```

💡 **Save the token** from this response to use in protected endpoints!

---

## 2. Protected Endpoints Tests (Transaction Routes)

> ⚠️ All transaction endpoints require a valid JWT token in the Authorization header

### Test 2.1: Get All Transactions (With Valid Token) ✅
**Method:** GET  
**URL:** `http://localhost:5000/api/transactions`  
**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```
**Expected Response:** 200 OK
```json
{
  "success": true,
  "message": "Transactions retrieved",
  "data": [
    {
      "id": 1,
      "amount": 1500.50,
      "description": "Test transaction",
      "status": "pending",
      "user_id": 1,
      "created_at": "2026-03-16T18:39:00.000Z"
    }
  ]
}
```

---

### Test 2.2: Get All Transactions (Without Token) ❌
**Method:** GET  
**URL:** `http://localhost:5000/api/transactions`  
**Headers:** (NONE - no Authorization header)

**Expected Response:** 401 Unauthorized
```json
{
  "success": false,
  "message": "Authorization header missing"
}
```
✅ **Auth Middleware Test:** Confirms middleware correctly rejects requests without token

---

### Test 2.3: Get All Transactions (With Invalid Token) ❌
**Method:** GET  
**URL:** `http://localhost:5000/api/transactions`  
**Headers:**
```
Authorization: Bearer invalid_token_this_is_not_valid
```
**Expected Response:** 401 Unauthorized
```json
{
  "success": false,
  "message": "Token is not valid"
}
```
✅ **Auth Middleware Test:** Confirms middleware correctly validates JWT signature

---

### Test 2.4: Get All Transactions (With Expired Token) ❌
**Method:** GET  
**URL:** `http://localhost:5000/api/transactions`  
**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9eyJleHAiOjE2NDMwMDAwMDB9...
```
(Use an expired token if you have one)

**Expected Response:** 401 Unauthorized
```json
{
  "success": false,
  "message": "Token has expired"
}
```
✅ **Auth Middleware Test:** Confirms middleware correctly detects expired tokens

---

### Test 2.5: Get All Transactions (Wrong Bearer Format) ❌
**Method:** GET  
**URL:** `http://localhost:5000/api/transactions`  
**Headers:**
```
Authorization: InvalidTokenWithoutBearer
```

**Expected Response:** 401 Unauthorized
```json
{
  "success": false,
  "message": "No token, authorization denied"
}
```
✅ **Auth Middleware Test:** Confirms middleware validates "Bearer " prefix

---

### Test 2.6: Add Transaction (With Valid Token) ✅
**Method:** POST  
**URL:** `http://localhost:5000/api/transactions`  
**Headers:**
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```
**Body (raw JSON):**
```json
{
  "amount": 2500.75,
  "description": "Fraudulent activity detected",
  "status": "flagged"
}
```
**Expected Response:** 201 Created
```json
{
  "success": true,
  "message": "Transaction added",
  "data": {
    "id": 2,
    "user_id": 1,
    "amount": 2500.75,
    "description": "Fraudulent activity detected",
    "status": "flagged",
    "created_at": "2026-03-16T18:40:00.000Z"
  }
}
```

---

### Test 2.7: Add Transaction (Without Token) ❌
**Method:** POST  
**URL:** `http://localhost:5000/api/transactions`  
**Headers:**
```
Content-Type: application/json
```
**Body (raw JSON):**
```json
{
  "amount": 2500.75,
  "description": "Fraudulent activity detected",
  "status": "flagged"
}
```
**Expected Response:** 401 Unauthorized
```json
{
  "success": false,
  "message": "Authorization header missing"
}
```

---

### Test 2.8: Get Transaction by ID (With Valid Token) ✅
**Method:** GET  
**URL:** `http://localhost:5000/api/transactions/1`  
**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```
**Expected Response:** 200 OK
```json
{
  "success": true,
  "message": "Transaction retrieved",
  "data": {
    "id": 1,
    "user_id": 1,
    "amount": 1500.50,
    "description": "Test transaction",
    "status": "pending",
    "created_at": "2026-03-16T18:39:00.000Z"
  }
}
```

---

## 3. Authentication Middleware Test Summary

The following tests verify that the refactored `authMiddleware.js` is working correctly:

| Test | Scenario | Expected Status | Expected Message |
|------|----------|-----------------|------------------|
| 2.1 | Valid token | 200 ✅ | (Success response) |
| 2.2 | No Authorization header | 401 ❌ | "Authorization header missing" |
| 2.3 | Invalid token signature | 401 ❌ | "Token is not valid" |
| 2.4 | Expired token | 401 ❌ | "Token has expired" |
| 2.5 | Wrong Bearer format | 401 ❌ | "No token, authorization denied" |

---

## Testing Steps

### Step 1: Register
1. Open Postman
2. Send Test 1.1 (Register User)
3. Copy the `token` from the response

### Step 2: Login (Alternative)
1. Send Test 1.2 (Login User)
2. Copy the `token` from the response

### Step 3: Test Protected Endpoints
1. Use the token in all subsequent requests
2. Run Tests 2.1 through 2.8
3. **Expected behavior:** 
   - ✅ Tests with valid token → 200/201 (Success)
   - ❌ Tests without token or with invalid token → 401 (Unauthorized)

### Step 4: Verify Auth Middleware
- ✅ Test 2.1 should pass (middleware accepts valid token)
- ❌ Test 2.2 should fail (middleware rejects missing header)
- ❌ Test 2.3 should fail (middleware rejects invalid token)
- ❌ Test 2.5 should fail (middleware validates Bearer prefix)

---

## Token Format

All protected endpoints require the Authorization header in this format:
```
Authorization: Bearer <YOUR_JWT_TOKEN>
```

Example:
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyIjp7ImlkIjoxfSwiaWF0IjoxNjQ2NDA0NDAwfQ.abc123xyz
```

---

## Error Codes & Auth Middleware Responses

| Status | Error Message | Cause |
|--------|---------------|-------|
| 401 | "Authorization header missing" | No Authorization header provided |
| 401 | "No token, authorization denied" | Authorization header exists but lacks "Bearer " prefix |
| 401 | "Token is not valid" | Token signature is invalid (JWT verification failed) |
| 401 | "Token has expired" | Token is expired (TokenExpiredError) |
| 401 | "Authorization failed" | Other authentication errors |

---

## Quick Test: Run All Auth Middleware Tests

Execute these requests in order to comprehensively test the authentication middleware:

1. ✅ **Test 2.1** - Should PASS (middleware allows valid tokens)
2. ❌ **Test 2.2** - Should FAIL with "Authorization header missing"
3. ❌ **Test 2.3** - Should FAIL with "Token is not valid"
4. ❌ **Test 2.5** - Should FAIL with "No token, authorization denied"

If all tests pass/fail as expected, the authentication middleware is working correctly! ✅
