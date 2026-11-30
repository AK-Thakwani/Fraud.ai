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
