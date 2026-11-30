import React, { createContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import axios from 'axios';

type User = {
  id: string;
  email: string;
  fullName?: string;
  name?: string;
};

type AuthContextType = {
  token: string | null;
  user: User | null;
  setToken: (token: string | null, user?: User | null) => void;
  saveCredentials: (email: string, password: string) => Promise<void>;
  getStoredEmail: () => Promise<string | null>;
  biometricLogin: (email: string, password: string) => Promise<boolean>;
  logout: () => void;
  isLoading: boolean;
};

const CRED_KEY = 'fraud_ai_creds';

export const AuthContext = createContext<AuthContextType>({
  token: null,
  user: null,
  setToken: () => {},
  saveCredentials: async () => {},
  getStoredEmail: async () => null,
  biometricLogin: async () => false,
  logout: () => {},
  isLoading: true,
});

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [token, setTokenState] = useState<string | null>(null);
  const [user, setUserState] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const setToken = async (newToken: string | null, newUser: User | null = null) => {
    try {
      if (newToken) {
        await AsyncStorage.setItem('userToken', newToken);
        if (newUser) {
          await AsyncStorage.setItem('userData', JSON.stringify(newUser));
        }
      } else {
        await AsyncStorage.removeItem('userToken');
        await AsyncStorage.removeItem('userData');
      }
      setTokenState(newToken);
      setUserState(newUser);
    } catch (e) {
      console.error('Failed to save auth data', e);
    }
  };

  const saveCredentials = async (email: string, password: string) => {
    try {
      await SecureStore.setItemAsync(CRED_KEY, JSON.stringify({ email, password }));
    } catch (e) {
      console.error('Failed to save secure credentials', e);
    }
  };

  const getStoredEmail = async () => {
    try {
      const creds = await SecureStore.getItemAsync(CRED_KEY);
      if (creds) {
        return JSON.parse(creds).email;
      }
    } catch (e) {
      console.error('Failed to get stored email', e);
    }
    return null;
  };

  const biometricLogin = async (email: string, password: string): Promise<boolean> => {
    // This is a bridge for the LoginScreen to trigger a real login attempt
    // using the credentials retrieved from SecureStore
    return true; // Actual login logic will be handled in LoginScreen.tsx using the returned creds
  };

  const logout = async () => {
    try {
      await AsyncStorage.removeItem('userToken');
      await AsyncStorage.removeItem('userData');
      setTokenState(null);
      setUserState(null);
    } catch (e) {
      console.error('Failed to logout', e);
    }
  };

  // Load token on startup
  useEffect(() => {
    const loadAuthData = async () => {
      try {
        const storedToken = await AsyncStorage.getItem('userToken');
        const storedUser = await AsyncStorage.getItem('userData');
        if (storedToken) setTokenState(storedToken);
        if (storedUser) setUserState(JSON.parse(storedUser));
      } catch (e) {
        console.error('Failed to load auth data', e);
      } finally {
        setIsLoading(false);
      }
    };
    loadAuthData();
  }, []);

  // Add axios interceptor to handle 401
  useEffect(() => {
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401) {
          logout();
        }
        return Promise.reject(error);
      }
    );
    return () => axios.interceptors.response.eject(interceptor);
  }, []);

  return (
    <AuthContext.Provider value={{ token, user, setToken, saveCredentials, getStoredEmail, biometricLogin, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};
