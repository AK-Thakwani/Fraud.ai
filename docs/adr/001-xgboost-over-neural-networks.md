# ADR-001: Why XGBoost Over Neural Networks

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
