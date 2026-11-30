import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import * as Location from 'expo-location';
import Constants from 'expo-constants';
import axios from 'axios';
import { useVishingDetection } from '../hooks/useVishingDetection';
import { SHAPChart } from '../components/SHAPChart';

// Configure Axios with base URL from Expo constants (fallback to localhost)
const api = axios.create({
  baseURL: Constants.manifest?.extra?.API_URL || 'http://localhost:5000/api',
});

export const PaymentScreen = () => {
  const { isOnCall } = useVishingDetection();
  
  const [bin, setBin] = useState('');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [gpsCountry, setGpsCountry] = useState(null);
  
  // Risk result states
  const [riskResult, setRiskResult] = useState(null);

  // Ask for location permission on mount
  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location is required for secure payments.');
        return;
      }

      try {
        let location = await Location.getCurrentPositionAsync({});
        // Mocking reverse geocoding for simplicity in this PoC
        // In reality: await Location.reverseGeocodeAsync({ latitude, longitude });
        setGpsCountry('US'); 
      } catch (err) {
        console.warn('Location error', err);
      }
    })();
  }, []);

  const handleProcessPayment = async () => {
    // Basic validation
    if (bin.length < 6) {
      Alert.alert('Privacy Alert', 'Please enter at least the first 6 digits of your card (BIN). Do not enter the full card.');
      return;
    }
    if (!amount) return;

    setLoading(true);
    setRiskResult(null);

    // 1. Mock BIN lookup (Finding country from BIN)
    // Normally you'd hit an external BIN API. We mock it here.
    const binCountry = bin.startsWith('4') ? 'US' : 'RU'; // E.g., Visa starts with 4
    
    // 2. Cross-reference BIN_Country against Device_GPS_Country
    const locationMismatch = (binCountry !== gpsCountry);

      // Retrieve auth token from secure store
      const token = await SecureStore.getItemAsync('authToken');
      const authHeaders = token ? { 'Authorization': `Bearer ${token}` } : {};
      try {
        // 3. Send to Backend
      const response = await api.post('/transactions', {
        amount: parseFloat(amount),
        currency: 'USD',
        merchant_name: 'Example Store',
        category: 'Shopping',
        payment_type: 'Credit Card',
        is_on_call: isOnCall,
        location_mismatch: locationMismatch
      }, {
        headers: {
          ...authHeaders,
        }
      });

      // Assuming backend responds with a transaction object and AI risk score / SHAP data
      if (response.data) {
        setRiskResult({
          status: 'success',
          explanation: response.data.fraud_analysis?.shap_explanation || 'Transaction approved normally.',
          shapData: response.data.fraud_analysis?.shap_data || []
        });
        
        if (response.data.fraud_analysis?.is_fraud) {
          Alert.alert('🚨 SECURITY SHIELD', 'Transaction blocked due to high risk patterns.');
        } else {
          Alert.alert('✅ Success', 'Payment Processed Successfully');
        }
      }

    } catch (error) {
      Alert.alert('Error', 'Payment processing failed. Server might be unreachable.');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Secure Payment</Text>
      
      {isOnCall && (
        <View style={styles.warningBanner}>
          <Text style={styles.warningText}>⚠️ Vishing Shield Active: Unusual device tilt detected.</Text>
        </View>
      )}

      <View style={styles.cardBox}>
        <Text style={styles.label}>Privacy-First Card Scanner</Text>
        <Text style={styles.subtext}>Enter ONLY the first 6-8 digits (BIN)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. 411111"
          keyboardType="numeric"
          maxLength={8}
          secureTextEntry // Mask it for extra UI comfort
          value={bin}
          onChangeText={setBin}
        />

        <Text style={styles.label}>Amount (USD)</Text>
        <TextInput
          style={styles.input}
          placeholder="0.00"
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={setAmount}
        />

        <TouchableOpacity 
          style={styles.payButton} 
          onPress={handleProcessPayment}
          disabled={loading}
        >
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.payText}>Process Secure Payment</Text>}
        </TouchableOpacity>
      </View>

      {/* AI Explainability UI */}
      {riskResult && riskResult.shapData && riskResult.shapData.length > 0 && (
        <SHAPChart 
          shapData={riskResult.shapData} 
          explainabilityText={riskResult.explanation} 
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    backgroundColor: '#fff',
    paddingTop: 50
  },
  header: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center'
  },
  warningBanner: {
    backgroundColor: '#ffebee',
    padding: 10,
    borderRadius: 8,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#ef5350'
  },
  warningText: {
    color: '#c62828',
    fontWeight: '600'
  },
  cardBox: {
    backgroundColor: '#f5f5f5',
    padding: 20,
    borderRadius: 12,
  },
  label: {
    fontWeight: 'bold',
    marginTop: 10,
    fontSize: 16
  },
  subtext: {
    fontSize: 12,
    color: '#666',
    marginBottom: 10
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    padding: 12,
    borderRadius: 8,
    fontSize: 18,
    marginBottom: 15
  },
  payButton: {
    backgroundColor: '#2e7d32',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10
  },
  payText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 18
  }
});
