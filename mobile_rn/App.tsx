import React, { useContext } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { ThemeProvider } from './src/theme/ThemeProvider';
import BottomTabs from './src/navigation/BottomTabs';
import LoginScreen from './src/screens/auth/LoginScreen';
import SignupScreen from './src/screens/auth/SignupScreen';
import ForgotPasswordScreen from './src/screens/auth/ForgotPasswordScreen';
import { AuthProvider, AuthContext } from './src/context/AuthContext';
import { WebSocketProvider } from './src/context/WebSocketContext';
import { SecurityProvider } from './src/context/SecurityContext';
import { SecurityGuard } from './src/components/common/SecurityGuard';
import AppNavigator from './src/navigation/AppNavigator';
import { View, ActivityIndicator } from 'react-native';

function RootNavigation() {
  const { token, isLoading } = useContext(AuthContext);
  const [authView, setAuthView] = React.useState<'login' | 'signup' | 'forgot'>('login');

  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#020617' }}>
        <ActivityIndicator size="large" color="#00D9FF" />
      </View>
    );
  }

  if (token) {
    return (
      <WebSocketProvider>
        <AppNavigator />
      </WebSocketProvider>
    );
  }

  return (
    <NavigationContainer>
      {authView === 'login' ? (
        <LoginScreen 
          onSignup={() => setAuthView('signup')} 
          onForgotPassword={() => setAuthView('forgot')}
        />
      ) : authView === 'signup' ? (
        <SignupScreen onBack={() => setAuthView('login')} />
      ) : (
        <ForgotPasswordScreen onBack={() => setAuthView('login')} />
      )}
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SecurityProvider>
          <RootNavigation />
        </SecurityProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
