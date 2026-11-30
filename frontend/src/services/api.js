/**
 * API Service
 * Centralized API communication with the backend
 */

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

// Get token from localStorage
const getToken = () => localStorage.getItem('token');

// Make API call with auth
const apiCall = async (endpoint, method = 'GET', body = null) => {
  const headers = {
    'Content-Type': 'application/json',
  };

  const token = getToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const config = {
      method,
      headers,
    };

    if (body) {
      config.body = JSON.stringify(body);
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, config);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'API call failed');
    }

    return data;
  } catch (error) {
    throw error;
  }
};

// Auth endpoints
export const authAPI = {
  register: (name, email, password) =>
    apiCall('/auth/register', 'POST', { name, email, password }),
  login: (email, password) =>
    apiCall('/auth/login', 'POST', { email, password }),
};

// Transaction endpoints
export const transactionAPI = {
  createTransaction: (data) =>
    apiCall('/transactions', 'POST', { 
      amount: data.amount, 
      merchant_name: data.merchant, 
      category: data.category, 
      payment_type: data.paymentType || 'Credit Card', 
      location: data.location || 'SYSTEM', 
      currency: 'USD',
      ip_address: '127.0.0.1', 
      device_id: 'web-browser' 
    }),
  getTransactions: (page = 1, limit = 50, filter = 'All', search = '', sort = 'date_desc') => {
    const offset = (page - 1) * limit;
    return apiCall(`/transactions?limit=${limit}&offset=${offset}&filter=${filter}&search=${encodeURIComponent(search)}&sort=${sort}`, 'GET');
  },
  getTransaction: (id) =>
    apiCall(`/transactions/${id}`, 'GET'),
  deleteTransaction: (id) =>
    apiCall(`/transactions/${id}`, 'DELETE'),
};

// Fraud endpoints
export const fraudAPI = {
  getAlerts: () =>
    apiCall('/fraud/alerts', 'GET'),
  getAllAlerts: () =>
    apiCall('/fraud/alerts/all', 'GET'),
  resolveAlert: (id) =>
    apiCall(`/fraud/alerts/${id}`, 'PUT', {}),
  getTransactionAnalysis: (transactionId) =>
    apiCall(`/fraud/analysis/${transactionId}`, 'GET'),
  getUserRiskScore: () =>
    apiCall('/fraud/risk-score', 'GET'),
  getMerchantTrust: () =>
    apiCall('/fraud/merchants/trust', 'GET'),
};

// User endpoints
export const userAPI = {
  getProfile: () =>
    apiCall('/users/profile', 'GET'),
  updateProfile: (userData) =>
    apiCall('/users/profile', 'PUT', userData),
  getUserById: (id) =>
    apiCall(`/users/${id}`, 'GET'),
  changePassword: (passwords) =>
    apiCall('/users/password/change', 'PUT', passwords),
};

// Patterns endpoints
export const patternsAPI = {
  getSpendingPatterns: () =>
    apiCall('/patterns', 'GET'),
  getSpendingAnalytics: (timeframe) =>
    apiCall(`/patterns/analytics${timeframe ? `?timeframe=${timeframe}` : ''}`, 'GET'),
  getTopCategories: () =>
    apiCall('/patterns/top', 'GET'),
  createPattern: (patternData) =>
    apiCall('/patterns', 'POST', patternData),
  getPatternByCategory: (category) =>
    apiCall(`/patterns/${category}`, 'GET'),
};

// AI endpoints
export const aiAPI = {
  verifyMerchant: (merchantName) =>
    apiCall(`/ai/verify-merchant/${encodeURIComponent(merchantName)}`, 'GET'),
};

export default apiCall;
