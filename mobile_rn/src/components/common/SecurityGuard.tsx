import React from 'react';
import { useSecurity } from '../../context/SecurityContext';
import LockScreen from '../../screens/auth/LockScreen';

interface SecurityGuardProps {
  children: React.ReactNode;
}

export const SecurityGuard: React.FC<SecurityGuardProps> = ({ children }) => {
  const { isLocked } = useSecurity();

  if (isLocked) {
    return <LockScreen />;
  }

  return <>{children}</>;
};
