import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import DashboardScreen from '../screens/dashboard/DashboardScreen';
import TransactionsScreen from '../screens/transactions/TransactionsScreen';
import RiskAnalysisScreen from '../screens/analysis/RiskAnalysisScreen';
import ForensicScannerScreen from '../screens/forensic/ForensicScannerScreen';
import SecurityRulesScreen from '../screens/settings/SecurityRulesScreen';
import ProfileScreen from '../screens/settings/ProfileScreen';
import SupportScreen from '../screens/support/SupportScreen';
import { MaterialIcons } from '@expo/vector-icons';

const Tab = createBottomTabNavigator();

export default function BottomTabs() {
  return (
    <Tab.Navigator
      screenOptions={{ 
        headerShown: false, 
        tabBarActiveTintColor: '#00D9FF',
        tabBarInactiveTintColor: '#64748B',
        tabBarStyle: {
          backgroundColor: 'rgba(15, 23, 42, 0.95)',
          borderTopColor: 'rgba(255, 255, 255, 0.05)',
          height: 85,
          paddingBottom: 25,
          paddingTop: 12,
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          elevation: 0,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '700',
          textTransform: 'none',
          letterSpacing: 0,
          marginTop: 2,
        },
        tabBarButton: (props) => (
          <TouchableOpacity 
            {...props} 
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} 
          />
        )
      }}
    >
      <Tab.Screen
        name="Home"
        component={DashboardScreen}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="dashboard" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Transactions"
        component={TransactionsScreen}
        options={{
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="account-balance-wallet" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Scanner"
        component={ForensicScannerScreen}
        options={{
          tabBarLabel: 'Scanner',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="document-scanner" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Analysis"
        component={RiskAnalysisScreen}
        options={{
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="security" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Support"
        component={SupportScreen}
        options={{
          tabBarLabel: 'AI Coach',
          tabBarStyle: { display: 'none' }, // Still hidden for chat
          tabBarIcon: ({ color, size }) => (
            <View style={styles.supportIconContainer}>
               <MaterialIcons name="smart-toy" size={size} color={color} />
            </View>
          ),
        }}
      />
      <Tab.Screen
        name="Settings"
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Settings',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="person" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Rules"
        component={SecurityRulesScreen}
        options={{
          tabBarButton: () => null, // Hidden but reachable
        }}
      />
    </Tab.Navigator>
  );
}

import { StyleSheet, TouchableOpacity, View } from 'react-native';
const styles = StyleSheet.create({
  supportIconContainer: {
    padding: 4,
    borderRadius: 8,
  }
});

