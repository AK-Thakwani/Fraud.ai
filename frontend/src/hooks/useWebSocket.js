import { useEffect, useRef, useCallback } from 'react';
import io from 'socket.io-client';

const SOCKET_URL = process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000';

export const useWebSocket = (onAlert, onTransaction) => {
  const socketRef = useRef(null);

  useEffect(() => {
    // Connect to WebSocket server
    socketRef.current = io(SOCKET_URL, {
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5,
      transports: ['websocket', 'polling'],
    });

    // Listen for fraud alerts
    socketRef.current.on('fraud:alert', (data) => {
      if (onAlert) {
        onAlert(data);
      }
    });

    // Listen for new transactions
    socketRef.current.on('transaction:new', (data) => {
      if (onTransaction) {
        onTransaction(data);
      }
    });

    // Handle connection
    socketRef.current.on('connect', () => {
      console.log('WebSocket connected');
    });

    // Handle disconnection
    socketRef.current.on('disconnect', () => {
      console.log('WebSocket disconnected');
    });

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, [onAlert, onTransaction]);

  const emit = useCallback((event, data) => {
    if (socketRef.current) {
      socketRef.current.emit(event, data);
    }
  }, []);

  return {
    socket: socketRef.current,
    emit,
  };
};
