#!/bin/bash
# Test script for new endpoints

TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyIjp7ImlkIjo1fSwiaWF0IjoxNzczNjg2NzU3LCJleHAiOjE3NzM3MDQ3NTd9.WPZMjJy8RDWycZdkEqzJCca9EsXq1rNvqa0zRoqoMik"

echo "Testing new routes..."
echo ""

# Test User Profile
echo "1. GET /api/users/profile"
curl -s -X GET http://localhost:5000/api/users/profile \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" | jq .

echo ""
echo "2. GET /api/fraud/alerts/all"
curl -s -X GET "http://localhost:5000/api/fraud/alerts/all?status=unresolved" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" | jq .

echo ""
echo "3. GET /api/patterns"
curl -s -X GET http://localhost:5000/api/patterns \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" | jq .

echo ""
echo "Tests completed!"
