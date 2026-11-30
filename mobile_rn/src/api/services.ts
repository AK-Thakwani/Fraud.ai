import AsyncStorage from '@react-native-async-storage/async-storage';
import API_CONFIG from './config';

const apiCall = async (endpoint: string, method = 'GET', body = null) => {
  const token = await AsyncStorage.getItem('userToken');
  const headers: any = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(`${API_CONFIG.API_BASE_URL}/api${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null,
    });
    
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'API Error');
    return data.data || data; // Return nested data if exists, otherwise whole object
  } catch (err) {
    console.error(`API Error [${endpoint}]:`, err);
    throw err;
  }
};

const mapTransaction = (tx: any) => {
  const riskScore = tx.riskScore !== undefined ? parseFloat(tx.riskScore) : 0.1;
  let risk: 'VERIFIED' | 'REVIEW' | 'HIGH' = 'VERIFIED';
  
  if (riskScore >= 0.7 || tx.isFraud) risk = 'HIGH';
  else if (riskScore >= 0.3) risk = 'REVIEW';

  return {
    ...tx,
    merchant: tx.merchant_name || tx.merchant || 'Unknown',
    time: tx.created_at ? new Date(tx.created_at).toLocaleString() : (tx.time || 'Recent'),
    amount: parseFloat(tx.amount) || 0,
    risk: tx.risk || risk,
    riskScore,
  };
};

export const transactionAPI = {
  getTransactions: async (limit = 20, offset = 0, filter = 'All', search = '') => {
    const data = await apiCall(`/transactions?limit=${limit}&offset=${offset}&filter=${filter}&search=${search}`);
    if (data && data.transactions) {
      data.transactions = data.transactions.map(mapTransaction);
    }
    return data;
  },
  addTransaction: (data: { 
    amount: number, 
    merchant_name: string, 
    category: string, 
    paymentMethod?: string,
    is_on_call?: boolean,
    is_in_contacts?: boolean,
    is_vpn?: boolean,
    contextUrl?: string,
    contextMessage?: string
  }) =>
    apiCall('/transactions', 'POST', data),
  getTransactionById: async (id: string) => {
    const data = await apiCall(`/transactions/${id}`);
    return data ? mapTransaction(data) : data;
  },
  deleteTransaction: (id: string) => apiCall(`/transactions/${id}`, 'DELETE'),
};

export const fraudAPI = {
  getAlerts: () => apiCall('/fraud/alerts'),
  getMerchantTrust: () => apiCall('/fraud/merchants/trust'),
  verifyTransaction: (transactionId: string, reason?: string) => apiCall('/ai/verify-transaction', 'POST', { transactionId, reason }),
  blockTarget: (data: { type: 'merchant' | 'account' | 'card' | 'crypto', identifier: string, reason?: string, transactionId?: string }) => 
    apiCall('/ai/block-target', 'POST', data),
};

export const aiAPI = {
  getMetrics: () => apiCall('/ai/metrics'),
  chat: (messages: any[], stream = false) => apiCall('/ai/chat', 'POST', { messages, stream }),
  validateTarget: (target: string, type: string) => apiCall('/ai/validate-target', 'POST', { target, type }),
};
