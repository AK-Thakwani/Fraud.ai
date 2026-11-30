/**
 * Application Constants
 * Centralized configuration values
 */

const RISK_LEVELS = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
};

const ALERT_TYPES = {
  HIGH_PROBABILITY: 'HIGH_PROBABILITY',
  UNUSUAL_LOCATION: 'UNUSUAL_LOCATION',
  VELOCITY_CHECK: 'VELOCITY_CHECK',
  UNUSUAL_AMOUNT: 'UNUSUAL_AMOUNT',
  BRUTE_FORCE: 'BRUTE_FORCE',
};

const ALERT_SEVERITY = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
};

const TRANSACTION_CATEGORIES = {
  GROCERIES: 'Groceries',
  GAS: 'Gas',
  ENTERTAINMENT: 'Entertainment',
  HEALTH: 'Health',
  SHOPPING: 'Shopping',
  UTILITIES: 'Utilities',
  RESTAURANT: 'Restaurant',
  OTHER: 'Other',
};

const PAYMENT_TYPES = {
  CREDIT_CARD: 'Credit Card',
  DEBIT_CARD: 'Debit Card',
  PAYPAL: 'PayPal',
  BANK_TRANSFER: 'Bank Transfer',
  MOBILE_PAYMENT: 'Mobile Payment',
};

const JWT_EXPIRY = '5h';
const PASSWORD_SALT_ROUNDS = 10;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_TIME = 15 * 60 * 1000; // 15 minutes

module.exports = {
  RISK_LEVELS,
  ALERT_TYPES,
  ALERT_SEVERITY,
  TRANSACTION_CATEGORIES,
  PAYMENT_TYPES,
  JWT_EXPIRY,
  PASSWORD_SALT_ROUNDS,
  MAX_LOGIN_ATTEMPTS,
  LOCK_TIME,
};
