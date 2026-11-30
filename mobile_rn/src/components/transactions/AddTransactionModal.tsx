import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  ScrollView
} from 'react-native';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { transactionAPI } from '../../api/services';
import DeviceMotion from 'expo-sensors/build/DeviceMotion';
import { useEffect } from 'react';

interface AddTransactionModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function AddTransactionModal({ visible, onClose, onSuccess }: AddTransactionModalProps) {
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState('Shopping');
  const [isOnCall, setIsOnCall] = useState(false);
  const [isNotInContacts, setIsNotInContacts] = useState(false);
  const [isVPN, setIsVPN] = useState(false);
  const [loading, setLoading] = useState(false);
  
  // Context fields
  const [showContext, setShowContext] = useState(false);
  const [contextUrl, setContextUrl] = useState('');
  const [contextMessage, setContextMessage] = useState('');
  const [isAutoCallDetected, setIsAutoCallDetected] = useState(false);

  useEffect(() => {
    let subscription: any;

    if (visible) {
      subscription = DeviceMotion.addListener((data) => {
        const { rotation } = data;
        if (rotation) {
          // beta: rotation around the x-axis [-180, 180]
          // gamma: rotation around the y-axis [-90, 90]
          // When holding phone to ear, pitch (beta) is usually near 90 or -90 deg (approx 1.5 rad)
          // and roll (gamma) is relatively small.
          const pitch = Math.abs(rotation.beta);
          const roll = Math.abs(rotation.gamma);
          
          // Heuristic for "held to ear" position: 
          // Pitch > 70 degrees (1.22 rad) and Roll < 40 degrees (0.7 rad)
          const isHeldUp = pitch > 1.2 && roll < 0.8;
          
          if (isHeldUp !== isAutoCallDetected) {
            setIsAutoCallDetected(isHeldUp);
            // Only auto-enable if not manually toggled or if it's a new state
            if (isHeldUp) setIsOnCall(true);
          }
        }
      });
      DeviceMotion.setUpdateInterval(500);
    }

    return () => {
      if (subscription) subscription.remove();
    };
  }, [visible, isAutoCallDetected]);

  const categories = ['Shopping', 'Food', 'Travel', 'Technology', 'Entertainment', 'Finance', 'Other'];

  const [scanStep, setScanStep] = useState(0);
  const [scanProgress, setScanProgress] = useState(0);

  const scanSteps = [
    "Initializing Neural Sentinel...",
    "Analyzing Spend Patterns...",
    "Checking Forensic Markers...",
    "Social Engineering Audit...",
    "Finalizing Security Verdict..."
  ];

  const handleSubmit = async () => {
    if (!amount || !merchant) {
      Alert.alert('Error', 'Please fill in all required fields');
      return;
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      Alert.alert('Error', 'Please enter a valid amount');
      return;
    }

    setLoading(true);
    setScanStep(0);
    setScanProgress(0);

    // Simulate progress while waiting for API
    const progressInterval = setInterval(() => {
      setScanProgress(prev => {
        const next = prev + 2;
        if (next >= 100) return 99;
        // Update step based on progress
        setScanStep(Math.min(Math.floor(next / 20), scanSteps.length - 1));
        return next;
      });
    }, 100);

    try {
      const result = await transactionAPI.addTransaction({
        amount: numAmount,
        merchant_name: merchant.trim(),
        category,
        paymentMethod: 'Credit Card',
        is_on_call: isOnCall,
        is_in_contacts: !isNotInContacts,
        is_vpn: isVPN,
        contextUrl: contextUrl.trim() || undefined,
        contextMessage: contextMessage.trim() || undefined
      });
      
      clearInterval(progressInterval);
      setScanProgress(100);
      
      const txData = result.data || result;
      const riskScore = txData.riskScore !== undefined ? txData.riskScore : null;
      const risk = riskScore !== null ? (riskScore * 100).toFixed(1) : 'N/A';
      const explanation = txData.explanation || 'Analysis complete.';
      
      Alert.alert(
        'Transaction Analyzed',
        `Risk Score: ${risk}%\n\n${explanation}`,
        [{ text: 'OK' }]
      );
      setAmount('');
      setMerchant('');
      setCategory('Shopping');
      setContextUrl('');
      setContextMessage('');
      setShowContext(false);
      onSuccess();
      onClose();
    } catch (error: any) {
      clearInterval(progressInterval);
      console.error(error);
      Alert.alert('Failed', error.message || 'Could not add transaction');
    } finally {
      setLoading(false);
      setScanProgress(0);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <BlurView intensity={20} tint="dark" style={styles.overlay}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.container}
        >
          <View style={styles.modalCard}>
            <View style={styles.header}>
              <Text style={styles.title}>Add Transaction</Text>
              <TouchableOpacity onPress={onClose} style={styles.closeButton}>
                <MaterialIcons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <ScrollView 
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 40 }}
            >
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Merchant Name</Text>
                <View style={styles.inputWrapper}>
                  <MaterialIcons name="store" size={20} color="#64748B" />
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Amazon, Starbucks"
                    placeholderTextColor="#64748B"
                    value={merchant}
                    onChangeText={setMerchant}
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Amount ($)</Text>
                <View style={styles.inputWrapper}>
                  <MaterialIcons name="attach-money" size={20} color="#64748B" />
                  <TextInput
                    style={styles.input}
                    placeholder="0.00"
                    placeholderTextColor="#64748B"
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Category</Text>
                <View style={styles.categoryRow}>
                  {categories.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setCategory(cat)}
                      style={[
                        styles.categoryChip,
                        category === cat && styles.categoryChipActive
                      ]}
                    >
                      <Text style={[
                        styles.categoryText,
                        category === cat && styles.categoryTextActive
                      ]}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.inputGroup}>
                <TouchableOpacity 
                  style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}
                  onPress={() => setShowContext(!showContext)}
                >
                  <Text style={styles.label}>AI EVIDENCE SCANNER (OPTIONAL) </Text>
                  <Ionicons name={showContext ? "chevron-up" : "chevron-down"} size={16} color="#94A3B8" />
                </TouchableOpacity>
                
                {showContext && (
                  <>
                    <Text style={{ fontSize: 12, color: '#64748B', marginBottom: 12 }}>
                      Did you receive a suspicious link or text message before making this payment? The AI will analyze it along with the transaction.
                    </Text>
                    
                    <View style={[styles.inputWrapper, { marginBottom: 12 }]}>
                      <Ionicons name="link" size={20} color="#94A3B8" style={styles.inputIcon} />
                      <TextInput
                        style={styles.input}
                        placeholder="Paste suspicious URL..."
                        placeholderTextColor="#64748B"
                        value={contextUrl}
                        onChangeText={setContextUrl}
                        autoCapitalize="none"
                      />
                    </View>
                    
                    <View style={[styles.inputWrapper, { height: 80, alignItems: 'flex-start', paddingTop: 12 }]}>
                      <MaterialIcons name="message" size={20} color="#94A3B8" style={styles.inputIcon} />
                      <TextInput
                        style={[styles.input, { height: 60, textAlignVertical: 'top' }]}
                        placeholder="Paste suspicious SMS or WhatsApp message..."
                        placeholderTextColor="#64748B"
                        value={contextMessage}
                        onChangeText={setContextMessage}
                        multiline={true}
                      />
                    </View>
                  </>
                )}
              </View>

              <View style={styles.scenarioSection}>
                <Text style={styles.label}>RISK SCENARIO SIMULATION</Text>
                <View style={styles.switchGroup}>
                  <View style={styles.switchItem}>
                    <View>
                      <Text style={styles.switchText}>Active Phone Call</Text>
                      {isAutoCallDetected && <Text style={styles.autoDetectLabel}>Auto-detected via orientation</Text>}
                    </View>
                    <TouchableOpacity 
                      onPress={() => setIsOnCall(!isOnCall)}
                      style={[styles.toggle, isOnCall && styles.toggleActive]}
                    />
                  </View>
                  <View style={styles.switchItem}>
                    <Text style={styles.switchText}>Not in Contacts</Text>
                    <TouchableOpacity 
                      onPress={() => setIsNotInContacts(!isNotInContacts)}
                      style={[styles.toggle, isNotInContacts && styles.toggleActive]}
                    />
                  </View>
                  <View style={styles.switchItem}>
                    <Text style={styles.switchText}>Using VPN/Proxy</Text>
                    <TouchableOpacity 
                      onPress={() => setIsVPN(!isVPN)}
                      style={[styles.toggle, isVPN && styles.toggleActive]}
                    />
                  </View>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.submitButton, loading && styles.buttonDisabled]}
                onPress={handleSubmit}
                disabled={loading}
              >
                {loading ? (
                  <View style={styles.scanningContainer}>
                    <View style={styles.scanningHeader}>
                      <Text style={styles.scanningText}>{scanSteps[scanStep]}</Text>
                      <Text style={styles.scanningPercentage}>{scanProgress}%</Text>
                    </View>
                    <View style={styles.progressBarBg}>
                      <View style={[styles.progressBarFill, { width: `${scanProgress}%` }]} />
                    </View>
                  </View>
                ) : (
                  <>
                    <Text style={styles.submitText}>Analyze Transaction</Text>
                    <MaterialIcons name="analytics" size={20} color="#fff" style={{ marginLeft: 8 }} />
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </BlurView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  container: {
    width: '100%',
  },
  modalCard: {
    backgroundColor: '#0F172A',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    padding: 24,
    minHeight: 500,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  closeButton: {
    padding: 4,
  },
  inputGroup: {
    marginBottom: 24,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#94A3B8',
    marginBottom: 12,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 41, 59, 0.5)',
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 56,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  input: {
    flex: 1,
    marginLeft: 12,
    fontSize: 16,
    color: '#F8FAFC',
  },
  inputIcon: {
    marginRight: 0,
  },
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  categoryChipActive: {
    backgroundColor: 'rgba(76, 81, 247, 0.2)',
    borderColor: '#4C51F7',
  },
  categoryText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  categoryTextActive: {
    color: '#4C51F7',
  },
  submitButton: {
    backgroundColor: '#4C51F7',
    minHeight: 56,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 20,
    shadowColor: '#4C51F7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
    paddingHorizontal: 20,
  },
  buttonDisabled: {
    opacity: 0.9,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  scanningContainer: {
    width: '100%',
    paddingVertical: 10,
  },
  scanningHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  scanningText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
    fontStyle: 'italic',
  },
  scanningPercentage: {
    color: '#00D9FF',
    fontSize: 12,
    fontWeight: '900',
  },
  progressBarBg: {
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#00D9FF',
  },
  scenarioSection: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  switchGroup: {
    gap: 12,
  },
  switchItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '500',
  },
  toggle: {
    width: 44,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#334155',
    padding: 2,
  },
  toggleActive: {
    backgroundColor: '#00D9FF',
  },
  autoDetectLabel: {
    fontSize: 9,
    color: '#00D9FF',
    fontStyle: 'italic',
    marginTop: 2,
  },
});
