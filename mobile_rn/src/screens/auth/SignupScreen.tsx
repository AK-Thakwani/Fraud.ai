import React, { useState, useContext } from 'react';
import { StyleSheet, View, Text, TextInput, TouchableOpacity, Dimensions, KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Alert, ImageBackground } from 'react-native';
import { AuthContext } from '../../context/AuthContext';
import { MaterialIcons, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import axios from 'axios';
import API from '../../api/config';

export default function SignupScreen({ onBack }: { onBack: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const { setToken } = useContext(AuthContext);

  const handleSignup = async () => {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPassword = password.trim();
    const trimmedCompany = company.trim();

    if (!trimmedName || !trimmedEmail || !trimmedPassword) {
      Alert.alert('Error', 'Please fill in all required fields');
      return;
    }
    if (!agreeTerms) {
      Alert.alert('Terms', 'Please agree to the Terms and Conditions');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(API.ENDPOINTS.REGISTER, { 
        name: trimmedName, 
        email: trimmedEmail, 
        password: trimmedPassword,
        company: trimmedCompany // Optional in backend but added here for UI
      });
      
      // The backend wraps response data in { success, message, data: { token, user } }
      if (response.data?.data?.token) {
        setToken(response.data.data.token);
      } else if (response.data?.token) {
        // Fallback in case the backend format changes
        setToken(response.data.token);
      } else {
        Alert.alert('Success', 'Account created! Please sign in.');
        onBack();
      }
    } catch (error: any) {
      console.error('Signup Error:', error);
      const msg = error.response?.data?.message || 'Registration failed';
      Alert.alert('Error', msg);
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
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          
          {/* Header Branding */}
          <View style={styles.navHeader}>
            <View style={styles.logoRow}>
              <MaterialIcons name="shield" size={24} color="#4648D4" />
              <Text style={styles.brandName}>Fraud.ai</Text>
            </View>
          </View>

          {/* Illustration Card */}
          <View style={styles.illustrationCard}>
            <ImageBackground 
              source={{ uri: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&q=80&w=800' }}
              style={styles.imageBg}
              imageStyle={{ borderRadius: 20 }}
            >
              <View style={styles.imageOverlay}>
                <Text style={styles.imageText}>Protecting every transaction with precision.</Text>
              </View>
            </ImageBackground>
          </View>

          <View style={styles.titleSection}>
            <Text style={styles.welcomeText}>Join Fraud.ai</Text>
            <Text style={styles.subtitle}>Empower your business with real-time AI fraud detection.</Text>
          </View>

          <View style={styles.card}>
            {/* Full Name */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Full Name</Text>
              <View style={styles.inputWrapper}>
                <MaterialIcons name="person-outline" size={22} color="#767586" />
                <TextInput
                  style={styles.input}
                  placeholder="John Doe"
                  placeholderTextColor="rgba(118, 117, 134, 0.5)"
                  value={name}
                  onChangeText={setName}
                />
              </View>
            </View>

            {/* Work Email */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Work Email</Text>
              <View style={styles.inputWrapper}>
                <MaterialIcons name="mail-outline" size={22} color="#767586" />
                <TextInput
                  style={styles.input}
                  placeholder="john@company.com"
                  placeholderTextColor="rgba(118, 117, 134, 0.5)"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>
            </View>

            {/* Company Name */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Company Name</Text>
              <View style={styles.inputWrapper}>
                <MaterialIcons name="business" size={22} color="#767586" />
                <TextInput
                  style={styles.input}
                  placeholder="Acme Corp"
                  placeholderTextColor="rgba(118, 117, 134, 0.5)"
                  value={company}
                  onChangeText={setCompany}
                />
              </View>
            </View>

            {/* Password */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.inputWrapper}>
                <MaterialIcons name="lock-outline" size={22} color="#767586" />
                <TextInput
                  style={styles.input}
                  placeholder="••••••••"
                  placeholderTextColor="rgba(118, 117, 134, 0.5)"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                  <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color="#767586" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Terms Checkbox */}
            <TouchableOpacity 
              style={styles.termsRow} 
              onPress={() => setAgreeTerms(!agreeTerms)}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons 
                name={agreeTerms ? "checkbox-marked" : "checkbox-blank-outline"} 
                size={24} 
                color={agreeTerms ? "#4648D4" : "#C7C4D7"} 
              />
              <Text style={styles.termsText}>
                I agree to the <Text style={styles.linkText}>Terms of Service</Text> and <Text style={styles.linkText}>Privacy Policy</Text>
              </Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.signUpButton, (loading || !agreeTerms) && styles.buttonDisabled]} 
              onPress={handleSignup}
              disabled={loading || !agreeTerms}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.signUpText}>Create Account</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <Text style={styles.noAccountText}>Already have an account? </Text>
            <TouchableOpacity onPress={onBack}>
              <Text style={styles.loginLink}>Log In</Text>
            </TouchableOpacity>
          </View>

          {/* Social Proof */}
          <View style={styles.socialProof}>
            <Text style={styles.socialTitle}>TRUSTED BY INNOVATIVE TEAMS</Text>
            <View style={styles.socialIcons}>
              <MaterialCommunityIcons name="alpha-p-circle-outline" size={32} color="#767586" style={{ opacity: 0.5 }} />
              <MaterialCommunityIcons name="rocket-launch-outline" size={32} color="#767586" style={{ opacity: 0.5 }} />
              <MaterialCommunityIcons name="shield-check-outline" size={32} color="#767586" style={{ opacity: 0.5 }} />
            </View>
          </View>

          <Text style={styles.copyright}>© 2024 Fraud.ai Systems Inc. Secure connection enabled.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCF8FF',
  },
  content: {
    flex: 1,
  },
  scroll: {
    paddingBottom: 40,
    alignItems: 'center',
  },
  navHeader: {
    width: '100%',
    height: 64,
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(199, 196, 215, 0.2)',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FCF8FF',
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#4648D4',
    marginLeft: 8,
  },
  illustrationCard: {
    width: Dimensions.get('window').width - 48,
    height: 160,
    marginTop: 32,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#4648D4',
  },
  imageBg: {
    width: '100%',
    height: '100%',
  },
  imageOverlay: {
    flex: 1,
    backgroundColor: 'rgba(70, 72, 212, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  imageText: {
    fontSize: 24,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 30,
  },
  titleSection: {
    width: '100%',
    paddingHorizontal: 24,
    marginTop: 32,
    marginBottom: 32,
  },
  welcomeText: {
    fontSize: 32,
    fontWeight: '700',
    color: '#1B1B23',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#464554',
    lineHeight: 24,
  },
  card: {
    width: '100%',
    paddingHorizontal: 24,
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#464554',
    marginBottom: 8,
    marginLeft: 4,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F2FE',
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 56,
  },
  input: {
    flex: 1,
    marginLeft: 12,
    fontSize: 16,
    color: '#1B1B23',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  termsText: {
    flex: 1,
    fontSize: 13,
    color: '#464554',
    marginLeft: 12,
    lineHeight: 18,
  },
  linkText: {
    color: '#4648D4',
    fontWeight: '600',
  },
  signUpButton: {
    backgroundColor: '#4648D4',
    height: 60,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4648D4',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 5,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  signUpText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    marginTop: 32,
    marginBottom: 48,
  },
  noAccountText: {
    fontSize: 16,
    color: '#464554',
  },
  loginLink: {
    fontSize: 16,
    fontWeight: '700',
    color: '#4648D4',
  },
  socialProof: {
    width: '100%',
    paddingTop: 32,
    borderTopWidth: 1,
    borderTopColor: 'rgba(199, 196, 215, 0.2)',
    alignItems: 'center',
  },
  socialTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#767586',
    letterSpacing: 1,
    marginBottom: 16,
  },
  socialIcons: {
    flexDirection: 'row',
    gap: 32,
    marginBottom: 32,
  },
  copyright: {
    fontSize: 12,
    color: '#C7C4D7',
    textAlign: 'center',
    paddingHorizontal: 24,
  },
});
