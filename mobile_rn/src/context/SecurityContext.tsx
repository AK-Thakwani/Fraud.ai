import React, { createContext, useState, useEffect, useContext } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SecurityService } from '../services/SecurityService';

interface SecurityContextType {
  isBiometricEnabled: boolean;
  isLocked: boolean;
  setBiometricEnabled: (enabled: boolean) => Promise<void>;
  unlockApp: () => Promise<boolean>;
  lockApp: () => void;
  hasBiometrics: boolean;
}

const SecurityContext = createContext<SecurityContextType | undefined>(undefined);

const STORAGE_KEY = '@fraud_ai_biometrics_enabled';

export const SecurityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isBiometricEnabled, setIsBiometricEnabled] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [hasBiometrics, setHasBiometrics] = useState(false);

  useEffect(() => {
    loadSettings();
    checkHardware();
  }, []);

  const checkHardware = async () => {
    const hardware = await SecurityService.hasHardware();
    const enrolled = await SecurityService.isEnrolled();
    setHasBiometrics(hardware && enrolled);
  };

  const loadSettings = async () => {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved !== null) {
        const enabled = JSON.parse(saved);
        setIsBiometricEnabled(enabled);
        if (enabled) {
          setIsLocked(true); // Lock app on launch if biometrics enabled
        }
      }
    } catch (error) {
      console.error('Failed to load security settings', error);
    }
  };

  const setBiometricEnabled = async (enabled: boolean) => {
    try {
      // If enabling, verify identity first
      if (enabled) {
        const success = await SecurityService.authenticate('Enable biometric security');
        if (!success) return;
      }

      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(enabled));
      setIsBiometricEnabled(enabled);
    } catch (error) {
      console.error('Failed to save security settings', error);
    }
  };

  const unlockApp = async (): Promise<boolean> => {
    if (!isBiometricEnabled) {
      setIsLocked(false);
      return true;
    }

    const success = await SecurityService.authenticate('Unlock Fraud.ai');
    if (success) {
      setIsLocked(false);
    }
    return success;
  };

  const lockApp = () => {
    if (isBiometricEnabled) {
      setIsLocked(true);
    }
  };

  return (
    <SecurityContext.Provider value={{ 
      isBiometricEnabled, 
      isLocked, 
      setBiometricEnabled, 
      unlockApp, 
      lockApp,
      hasBiometrics
    }}>
      {children}
    </SecurityContext.Provider>
  );
};

export const useSecurity = () => {
  const context = useContext(SecurityContext);
  if (context === undefined) {
    throw new Error('useSecurity must be used within a SecurityProvider');
  }
  return context;
};
