import React, { useState, useContext, useEffect } from 'react';
import { StyleSheet, View, Text, TextInput, TouchableOpacity, Dimensions, KeyboardAvoidingView, Platform, Image, ActivityIndicator, Alert } from 'react-native';
import { AuthContext } from '../../context/AuthContext';
import { useSecurity } from '../../context/SecurityContext';
import { SecurityService } from '../../services/SecurityService';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import axios from 'axios';
import API from '../../api/config';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as AuthSession from 'expo-auth-session';
import AsyncStorage from '@react-native-async-storage/async-storage';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen({ onSignup, onForgotPassword }: { onSignup: () => void, onForgotPassword: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { setToken, saveCredentials, getStoredEmail } = useContext(AuthContext);
  const { hasBiometrics, isBiometricEnabled } = useSecurity();
  const [hasStoredCreds, setHasStoredCreds] = useState(false);

  useEffect(() => {
    checkStoredCreds();
  }, []);

  const handleBiometricLogin = async () => {
    const success = await SecurityService.authenticate('Log in to Fraud.ai');
    if (!success) return;

    setLoading(true);
    try {
      const credsString = await SecureStore.getItemAsync('fraud_ai_creds');
      if (credsString) {
        const { email: storedEmail, password: storedPassword } = JSON.parse(credsString);
        const response = await axios.post(API.ENDPOINTS.LOGIN, { email: storedEmail, password: storedPassword });
        
        if (response.data?.data?.token) {
          setToken(response.data.data.token, response.data.data.user);
        } else if (response.data?.token) {
          setToken(response.data.token, response.data.user);
        }
      }
    } catch (error: any) {
      console.error('Biometric Login Error:', error);
      Alert.alert('Login Failed', 'Could not authenticate with stored credentials. Please log in manually.');
    } finally {
      setLoading(false);
    }
  };

  const checkStoredCreds = async () => {
    const storedEmail = await getStoredEmail();
    if (storedEmail) {
      setHasStoredCreds(true);
      setEmail(storedEmail); // Pre-fill email for convenience
      
      // Auto-trigger biometric login safely
      const hardwareReady = await SecurityService.hasHardware();
      const enrolled = await SecurityService.isEnrolled();
      const prefSaved = await AsyncStorage.getItem('@fraud_ai_biometrics_enabled');
      const isEnabledPref = prefSaved ? JSON.parse(prefSaved) : false;
      
      if (hardwareReady && enrolled && isEnabledPref) {
        handleBiometricLogin();
      }
    }
  };

  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: "303737498767-5rn2gui28fem37spm0ca5k3i2h30g7ie.apps.googleusercontent.com",
    iosClientId: "1067432310555-h7shfor8e1iv1qfio6gb81ec8a1tp1ke.apps.googleusercontent.com",
    webClientId: "403089340369-83rgg58uv643v28t4mdfv47741144k3j.apps.googleusercontent.com",
  });

  useEffect(() => {
    if (request) {
      console.log("👉 Authorized Redirect URI to add to Google Console:", request.redirectUri);
    }
  }, [request]);

  useEffect(() => {
    if (response?.type === 'success') {
      const { authentication } = response;
      handleGoogleLogin(authentication?.accessToken);
    }
  }, [response]);

  const handleGoogleLogin = async (accessToken: string | undefined) => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await axios.post(`${API.API_BASE_URL}/api/auth/google`, { token: accessToken });
      if (res.data.token) {
        setToken(res.data.token, res.data.user);
      }
    } catch (error) {
      console.error('Google Login Error:', error);
      const msg = error.response?.data?.message || 'Connection to server failed';
      Alert.alert('Google Login Failed', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {

    const trimmedEmail = email.trim();
    const trimmedPassword = password.trim();

    if (!trimmedEmail || !trimmedPassword) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(API.ENDPOINTS.LOGIN, { email: trimmedEmail, password: trimmedPassword });
      
      // The backend wraps response data in { success, message, data: { token, user } }
      if (response.data?.data?.token) {
        setToken(response.data.data.token, response.data.data.user);
        await saveCredentials(trimmedEmail, trimmedPassword);
      } else if (response.data?.token) {
        setToken(response.data.token, response.data.user);
        await saveCredentials(trimmedEmail, trimmedPassword);
      }
    } catch (error: any) {
      console.error('Login Error:', error);
      const msg = error.response?.data?.message || 'Connection to server failed';
      Alert.alert('Login Failed', msg);
    } finally {
      setLoading(false);
    }
  };


  return (
    <View style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.content}
      >
        <View style={styles.header}>
          <View style={styles.logoContainer}>
            <MaterialIcons name="security" size={40} color="#fff" />
          </View>
          <Text style={styles.brandName}>Fraud.ai</Text>
          <Text style={styles.welcomeText}>Welcome Back</Text>
          <Text style={styles.subtitle}>Enter your details to protect your assets.</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email Address</Text>
            <View style={styles.inputWrapper}>
              <MaterialIcons name="mail-outline" size={22} color="#9DA1AC" />
              <TextInput
                style={styles.input}
                placeholder="name@company.com"
                placeholderTextColor="#9DA1AC"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Password</Text>
              <TouchableOpacity onPress={onForgotPassword} accessible accessibilityLabel="Forgot Password">
                <Text style={styles.forgotText}>Forgot Password?</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.inputWrapper}>
              <MaterialIcons name="lock-outline" size={22} color="#9DA1AC" />
              <TextInput
                style={styles.input}
                placeholder="••••••••"
                placeholderTextColor="#9DA1AC"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
              />
              <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                <Ionicons
                  name={showPassword ? "eye-off-outline" : "eye-outline"}
                  size={22}
                  color="#9DA1AC"
                />
              </TouchableOpacity>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 12 }}>
            <TouchableOpacity
              accessible
              accessibilityLabel="Sign In"
              style={[styles.signInButton, { flex: 1 }, loading && styles.buttonDisabled]}
              onPress={() => handleLogin()}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.signInText}>Sign In</Text>
              )}
            </TouchableOpacity>

            {hasBiometrics && hasStoredCreds && isBiometricEnabled && (
              <TouchableOpacity
                style={styles.biometricButton}
                onPress={handleBiometricLogin}
                disabled={loading}
              >
                <MaterialIcons name="fingerprint" size={32} color="#4C51F7" />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.dividerRow}>
            <View style={styles.line} />
            <Text style={styles.dividerText}>OR CONTINUE WITH</Text>
            <View style={styles.line} />
          </View>

          <TouchableOpacity
            accessible
            accessibilityLabel="Sign In with Google"
            style={[styles.googleButton, !request && styles.buttonDisabled]}
            onPress={() => promptAsync()}
            disabled={!request && loading}
          >
            <Ionicons name="logo-google" size={20} color="#000" style={{ marginRight: 10 }} />
            <Text style={styles.googleText}>Google</Text>
          </TouchableOpacity>

        </View>

        <View style={styles.footer}>
          <Text style={styles.noAccountText}>Don't have an account? </Text>
          <TouchableOpacity
  accessible
  accessibilityLabel="Sign Up"
  onPress={onSignup}
>
            <Text style={styles.signUpLink}>Sign Up</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.encryptionFooter}>
          <MaterialIcons name="verified-user" size={14} color="#9DA1AC" />
          <Text style={styles.encryptionText}> BANK-GRADE ENCRYPTION</Text>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FE',
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  logoContainer: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#4C51F7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#4C51F7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  brandName: {
    fontSize: 22,
    fontWeight: '700',
    color: '#4C51F7',
    marginBottom: 4,
  },
  welcomeText: {
    fontSize: 32,
    fontWeight: '800',
    color: '#1A1D2E',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#64748B',
    textAlign: 'center',
  },
  card: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 32,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 2,
  },
  inputGroup: {
    marginBottom: 20,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  forgotText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4C51F7',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 56,
  },
  input: {
    flex: 1,
    marginLeft: 12,
    fontSize: 16,
    color: '#1E293B',
  },
  signInButton: {
    backgroundColor: '#4C51F7',
    height: 56,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    shadowColor: '#4C51F7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  signInText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 24,
  },
  line: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  dividerText: {
    paddingHorizontal: 12,
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  googleButton: {
    flexDirection: 'row',
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  googleText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1E293B',
  },
  footer: {
    flexDirection: 'row',
    marginTop: 32,
  },
  noAccountText: {
    fontSize: 16,
    color: '#64748B',
  },
  signUpLink: {
    fontSize: 16,
    fontWeight: '700',
    color: '#4C51F7',
  },
  encryptionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 40,
    opacity: 0.6,
  },
  encryptionText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 1,
  },
  biometricButton: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: 'rgba(76, 81, 247, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(76, 81, 247, 0.2)',
  },
});
