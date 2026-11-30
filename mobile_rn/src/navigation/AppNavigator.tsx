import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import BottomTabs from './BottomTabs';
import { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function AppNavigator() {
  const linking: any = {
    prefixes: ['myapp://'],
    config: {
      screens: {
        Main: {
          screens: {
            Home: 'dashboard',
            Transactions: 'transactions',
            Analysis: 'analysis',
            Rules: 'rules',
            Support: 'support',
          },
        },
      },
    },
  };

  return (
    <NavigationContainer linking={linking} fallback={<></>}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Main" component={BottomTabs} />
        {/* Add modal screens here */}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
