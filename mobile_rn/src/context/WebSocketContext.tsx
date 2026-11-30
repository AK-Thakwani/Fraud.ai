import React, { createContext, useEffect, useState, ReactNode, useContext } from 'react';
import { io, Socket } from 'socket.io-client';
import { Transaction } from '../types/transaction';
import API_CONFIG from '../api/config';
import { AuthContext } from './AuthContext';

type WebSocketContextType = {
  transactions: Transaction[];
  deletedTransactionIds: Set<string>;
  updatedTransactions: Map<string, Partial<Transaction>>;
  isConnected: boolean;
  emit: (event: string, data: any) => void;
};

export const WebSocketContext = createContext<WebSocketContextType>({ 
  transactions: [],
  deletedTransactionIds: new Set(),
  updatedTransactions: new Map(),
  isConnected: false,
  emit: () => {}
});

export const WebSocketProvider = ({ children }: { children: ReactNode }) => {
  const { token, user } = useContext(AuthContext);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [deletedTransactionIds, setDeletedTransactionIds] = useState<Set<string>>(new Set());
  const [updatedTransactions, setUpdatedTransactions] = useState<Map<string, Partial<Transaction>>>(new Map());
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  const emit = (event: string, data: any) => {
    if (socket && isConnected) {
      socket.emit(event, data);
    }
  };

  useEffect(() => {
    if (!token || !user) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
        setIsConnected(false);
      }
      setTransactions([]);
      setDeletedTransactionIds(new Set());
      setUpdatedTransactions(new Map());
      return;
    }

    const s = io(API_CONFIG.API_BASE_URL, { 
      transports: ['websocket'],
      reconnection: true
    });

    s.on('connect', () => {
      setIsConnected(true);
      s.emit('user:authenticate', { userId: user.id, token });
      s.emit('subscribe:transactions');
      s.emit('subscribe:fraudAlerts');
    });

    s.on('disconnect', () => {
      setIsConnected(false);
    });

    s.on('transaction:new', (data: any) => {
      const tx: Transaction = {
        id: data.id || data.transactionId,
        merchant: data.merchant_name ?? 'Unknown',
        category: data.category ?? '',
        time: new Date().toISOString(),
        amount: Number(data.amount) ?? 0,
        risk: data.risk ?? 'SAFE',
        cardNumber: data.card_number,
        icon: 'store',
        explanation: data.explanation,
        riskScore: data.riskScore,
      };
      setTransactions(prev => [tx, ...prev]);
    });

    s.on('transaction:updated', (data: any) => {
      const id = data.transactionId;
      setUpdatedTransactions(prev => {
        const next = new Map(prev);
        next.set(id, {
          risk: data.risk,
          isFraud: data.isFraud,
          riskScore: data.riskScore,
          explanation: data.explanation
        });
        return next;
      });
      
      setTransactions(prev => prev.map(tx => {
        if (tx.id === id) {
          return { ...tx, ...data };
        }
        return tx;
      }));
    });

    s.on('transaction:deleted', (data: any) => {
      const id = String(data.transactionId);
      setDeletedTransactionIds(prev => new Set(prev).add(id));
      setTransactions(prev => prev.filter(tx => String(tx.id) !== id));
    });

    setSocket(s);

    return () => {
      s.disconnect();
    };
  }, [token, user]);

  return (
    <WebSocketContext.Provider value={{ 
      transactions, 
      deletedTransactionIds, 
      updatedTransactions,
      isConnected, 
      emit 
    }}>
      {children}
    </WebSocketContext.Provider>
  );
};
