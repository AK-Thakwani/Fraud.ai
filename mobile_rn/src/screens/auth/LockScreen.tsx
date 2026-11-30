import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSecurity } from '../../context/SecurityContext';

export default function LockScreen() {
  const { unlockApp } = useSecurity();

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#0F172A', '#020617']}
        style={styles.background}
      />
      
      <View style={styles.content}>
        <View style={styles.vaultIconContainer}>
          <View style={styles.pulseInner} />
          <View style={styles.pulseOuter} />
          <MaterialCommunityIcons name="shield-lock-outline" size={80} color="#00D9FF" />
        </View>

        <Text style={styles.title}>FRAUD.AI VAULT</Text>
        <Text style={styles.subtitle}>Identity verification required to access forensic data</Text>

        <TouchableOpacity style={styles.unlockButton} onPress={unlockApp}>
          <LinearGradient
            colors={['#00D9FF', '#38BDF8']}
            style={styles.buttonGradient}
          >
            <MaterialCommunityIcons name="fingerprint" size={24} color="#020617" />
            <Text style={styles.buttonText}>UNLOCK VAULT</Text>
          </LinearGradient>
        </TouchableOpacity>

        <Text style={styles.footer}>BIOMETRIC ENCRYPTION ACTIVE</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  background: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  vaultIconContainer: {
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 40,
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.2)',
  },
  pulseInner: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
  },
  pulseOuter: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(0, 217, 255, 0.02)',
  },
  title: {
    fontSize: 28,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: 4,
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 60,
  },
  unlockButton: {
    width: '100%',
    height: 64,
    borderRadius: 32,
    overflow: 'hidden',
    shadowColor: '#00D9FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 5,
  },
  buttonGradient: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  buttonText: {
    color: '#020617',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 2,
  },
  footer: {
    position: 'absolute',
    bottom: 40,
    color: '#334155',
    fontSize: 10,
    fontWeight: 'bold',
    letterSpacing: 2,
  }
});
