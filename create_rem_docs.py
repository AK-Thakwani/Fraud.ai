import os

base_path = r"e:\Fraud.ai"

docs_data = {
    r"docs\DEPLOYMENT.md": """# Deployment Guides

## Docker
(Instructions for Docker deployment go here)

## Kubernetes
(Instructions for Kubernetes deployment go here)

## AWS
(Instructions for AWS deployment go here)

## Vercel (Frontend)
(Instructions for Vercel deployment go here)

## Heroku
(Instructions for Heroku deployment go here)
""",
    r"ROADMAP.md": """# Fraud.ai Roadmap

## Phase 1: MVP & Core System (COMPLETE)
- XGBoost fraud detection
- Real-time alerts
- SHAP explainability
- React dashboard
- PostgreSQL backend

## Phase 2: Behavioral Biometrics (Q2 2026)
- Typing pattern analysis
- Mouse movement tracking
- Device fingerprinting
- Session anomaly detection
""",
    r"docs\TROUBLESHOOTING.md": """# Troubleshooting Guide

## Common Issues

### PostgreSQL Connection Errors
- Ensure PostgreSQL is running.
- Verify credentials in `.env`.

### Redis Connection Issues
- Ensure Redis is running locally or connection string is correct.

### AI Engine Not Responding
- Make sure Python environment is activated and dependencies are installed.
- Check if port 5001 is accessible.

### WebSocket Connection Failures
- Ensure frontend `VITE_WS_URL` is correctly configured.

### Authentication Failures
- Verify `JWT_SECRET` is set in `.env`.
""",
    r"docs\adr\001-xgboost-over-neural-networks.md": """# ADR-001: Why XGBoost Over Neural Networks

## Status
Accepted

## Context
Need fraud detection model that is:
- Fast (<50ms inference)
- Explainable (SHAP integration)
- Accurate (85%+ AUC)

## Decision
XGBoost was chosen because:
1. 10x faster inference than neural networks
2. SHAP explainability built-in
3. Excellent accuracy on tabular data
4. Better resource utilization

## Consequences
- Limited on image/text data (but not needed)
- Requires hyperparameter tuning
+ Excellent for financial fraud detection
"""
}

for rel_path, content in docs_data.items():
    full_path = os.path.join(base_path, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content)

print("Remaining documentation stubs created.")
