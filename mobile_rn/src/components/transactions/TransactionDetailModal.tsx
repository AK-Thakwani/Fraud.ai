import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Platform,
  Alert
} from 'react-native';
import { MaterialIcons, Ionicons, FontAwesome5, MaterialCommunityIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { TextInput, Dimensions } from 'react-native';
import { transactionAPI, fraudAPI } from '../../api/services';
import GlassCard from '../common/GlassCard';
import { WebSocketContext } from '../../context/WebSocketContext';
import { useSecurity } from '../../context/SecurityContext';
import { SecurityService } from '../../services/SecurityService';
import { useContext } from 'react';

interface TransactionDetailModalProps {
  visible: boolean;
  transactionId: string | null;
  initialData?: any;
  onClose: () => void;
  onRefresh?: () => void;
}

export default function TransactionDetailModal({ visible, transactionId, initialData, onClose, onRefresh }: TransactionDetailModalProps) {
  const { emit } = useContext(WebSocketContext);
  const { isBiometricEnabled } = useSecurity();
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState<any>(null);
  const [feedbackGiven, setFeedbackGiven] = useState(false);
  
  const [isBlocking, setIsBlocking] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackType, setFeedbackType] = useState<'BLOCK' | 'VERIFY' | null>(null);
  const [feedbackReason, setFeedbackReason] = useState('');

  const PREDEFINED_REASONS = {
    BLOCK: ['Unauthorized', 'I suspect fraud', 'Merchant suspicious', 'Wrong amount', 'Scam call'],
    VERIFY: ['I authorized this', 'Trusted merchant', 'Regular purchase', 'Travel expense']
  };

  useEffect(() => {
    if (visible) {
      setFeedbackGiven(false);
      if (initialData) {
        setDetails(initialData);
      }
      if (transactionId) {
        fetchDetails();
      }
    } else {
      setDetails(null);
    }
  }, [visible, transactionId, initialData]);

  const handleAction = async (type: 'BLOCK' | 'VERIFY' | 'DELETE') => {
    // Biometric gate for high-risk actions
    if (isBiometricEnabled && (type === 'DELETE' || type === 'BLOCK')) {
      const success = await SecurityService.authenticate(`Confirm identity to ${type.toLowerCase()} record`);
      if (!success) return;
    }

    if (type === 'DELETE') {
      Alert.alert(
        'Delete Record',
        'Permanently remove this from history?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: performDelete }
        ]
      );
      return;
    }
    setFeedbackType(type);
    setShowFeedbackModal(true);
  };

  const performDelete = async () => {
    if (!transactionId) return;
    setIsDeleting(true);
    try {
      await transactionAPI.deleteTransaction(transactionId);
      if (onRefresh) onRefresh();
      onClose();
    } catch (error) {
      Alert.alert('Error', 'Failed to delete record');
    } finally {
      setIsDeleting(false);
    }
  };

  const submitFeedback = async () => {
    if (!transactionId) return;
    try {
      if (feedbackType === 'BLOCK') {
        setIsBlocking(true);
        await fraudAPI.blockTarget({
          type: 'merchant',
          identifier: details.merchant_name || details.merchant,
          transactionId,
          reason: feedbackReason || 'Manually blocked by user'
        });
      } else {
        setIsVerifying(true);
        await fraudAPI.verifyTransaction(transactionId, feedbackReason || 'Manually verified');
      }
      
      setFeedbackGiven(true);
      setShowFeedbackModal(false);
      setFeedbackReason('');
      if (onRefresh) onRefresh();
      
      // Update local state for immediate feedback
      setDetails((prev: any) => ({
        ...prev,
        risk: feedbackType === 'BLOCK' ? 'HIGH' : 'VERIFIED',
        riskScore: feedbackType === 'BLOCK' ? 1.0 : 0.0,
        explanation: feedbackType === 'BLOCK' 
          ? `Merchant blacklisted. Reason: ${feedbackReason || 'Reported as fraud'}`
          : `Verified as safe. Reason: ${feedbackReason || 'User trusted'}`
      }));

    } catch (error) {
      Alert.alert('Error', 'Failed to save feedback');
    } finally {
      setIsBlocking(false);
      setIsVerifying(false);
    }
  };

  const fetchDetails = async () => {
    setLoading(true);
    try {
      const response = await transactionAPI.getTransactionById(transactionId!);
      setDetails(response.data || response); // Handle both wrapped and unwrapped data
    } catch (error) {
      console.warn('API fetch failed, falling back to initial data', error);
      // Don't alert if we already have initial data to show
      if (!initialData) {
        Alert.alert('Analysis Pending', 'Full forensic audit is still being processed. Basic data is visible.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (!visible) return null;

  const getRiskColor = (score: number, label?: string) => {
    const l = label?.toUpperCase();
    if (l === 'HIGH' || l === 'FLAGGED' || l === 'BLOCK' || l === 'DECLINE' || l === 'DANGEROUS' || l === 'PHISHING' || l === 'MALWARE') return '#FF716C';
    if (l === 'REVIEW' || l === 'SUSPICIOUS' || l === 'CAUTION' || l === 'UNCERTAIN') return '#FFDD66';
    if (l === 'VERIFIED' || l === 'SAFE' || l === 'APPROVE') return '#10B981';
    
    if (score >= 0.7) return '#FF716C';
    if (score >= 0.3) return '#FFDD66';
    return '#10B981';
  };

  const getRiskLabel = (score: number, currentLabel?: string) => {
    if (currentLabel) return currentLabel;
    if (score >= 0.7) return 'High risk index';
    if (score >= 0.3) return 'Review Needed';
    return 'Low risk index';
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={true}
      onRequestClose={onClose}
    >
      <BlurView intensity={30} tint="dark" style={styles.overlay}>
        <View style={styles.container}>
          <GlassCard style={styles.modalCard} intensity={20}>
            <View style={styles.header}>
              <View>
                <Text style={styles.auditTitle}>Audit Forensic Details</Text>
                <Text style={styles.auditId}>TX REF: {transactionId ? String(transactionId).slice(0, 8).toUpperCase() : 'LOCAL_SCAN'}</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <MaterialIcons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            {loading ? (
              <View style={styles.loaderContainer}>
                <ActivityIndicator size="large" color="#4C51F7" />
                <Text style={styles.loaderText}>Loading transaction analysis...</Text>
              </View>
            ) : details ? (
              <ScrollView 
                showsVerticalScrollIndicator={false} 
                contentContainerStyle={{ paddingBottom: 40 }}
                style={{ flexShrink: 1 }}
              >

                {/* Main Transaction Info */}
                <View style={styles.mainInfo}>
                  <Text style={styles.merchantName}>{details.merchant_name || details.merchant}</Text>
                  <Text style={styles.amountLarge}>${Number(details.amount).toFixed(2)}</Text>
                  <View style={[styles.probabilityBadge, { marginTop: 12 }]}>
                    <Text style={styles.probabilityValue}>
                      {getRiskLabel(details.riskScore ?? 0, details.risk || details.recommendation)} {details.riskScore !== undefined ? `(${(details.riskScore * 100).toFixed(0)}% index)` : ''}
                    </Text>
                  </View>
                </View>



                {/* Details Grid */}
                <View style={styles.detailGrid}>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Category</Text>
                    <Text style={styles.detailValue}>{details.category}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Date</Text>
                    <Text style={styles.detailValue}>{new Date(details.created_at || Date.now()).toLocaleDateString()}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Location</Text>
                    <Text style={styles.detailValue}>{details.location || 'Online'}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Method</Text>
                    <Text style={styles.detailValue}>{details.payment_type || 'Credit Card'}</Text>
                  </View>
                </View>

                {/* AI Explanation Section */}
                <View style={styles.aiSection}>
                  <View style={styles.aiHeader}>
                    <FontAwesome5 name="brain" size={16} color="#00D9FF" />
                    <Text style={styles.aiTitle}>Neural Audit Summary</Text>
                    {details.risk_score !== undefined && (
                      <View style={styles.probabilityBadge}>
                        <Text style={styles.probabilityValue}>{Math.round(details.risk_score * 100)}% risk index</Text>
                      </View>
                    )}
                  </View>
                  <View style={styles.explanationBox}>
                    <Text style={styles.explanationText}>
                      {details.explanation ? details.explanation.replace(/\*\*/g, '') : "Analyzing transaction pattern..."}
                    </Text>
                  </View>

                  {!feedbackGiven && (
                    <View style={styles.forensicActions}>
                      <TouchableOpacity 
                        style={[styles.actionBtn, styles.verifyBtnPop]} 
                        onPress={() => handleAction('VERIFY')}
                        disabled={isVerifying}
                      >
                        <FontAwesome5 name="check-circle" size={14} color="#001A2C" />
                        <Text style={styles.verifyBtnText}>MARK AS SAFE</Text>
                      </TouchableOpacity>

                      <TouchableOpacity 
                        style={[styles.actionBtn, styles.blockBtnPop]} 
                        onPress={() => handleAction('BLOCK')}
                        disabled={isBlocking}
                      >
                        <FontAwesome5 name="shield-alt" size={14} color="#FFF" />
                        <Text style={styles.blockBtnTextPop}>BLOCK FRAUD</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  
                  {details.riskFactors && (
                    <View style={styles.factorsList}>
                    {(() => {
                      const factors = Array.isArray(details.riskFactors) 
                        ? details.riskFactors 
                        : Object.entries(details.riskFactors || {}).map(([k, v]) => ({ name: k, weight: v }));

                      return factors.map((factor: any, index: number) => {
                        const isObject = typeof factor === 'object' && factor !== null;
                        
                        // Extract Name
                        let name = '';
                        const FEATURE_MAP: Record<string, string> = {
                          '0': 'Transaction Amount', '1': 'Time of Day', '2': 'Day of Week', '3': 'Weekend Pattern',
                          '4': 'Merchant Risk', '5': 'Web Trust Level', '6': 'Category Risk', '7': 'User Spend Avg',
                          '8': 'Tx Frequency', '9': 'Account Age', '10': 'Failed Logins', '11': 'Location Shift',
                          '12': 'New Merchant', '13': 'Device ID Shift', '14': 'Amount Deviation', '15': 'Velocity Score',
                          'amount': 'Transaction Amount', 'hour_of_day': 'Time of Day', 'location_change': 'Location Shift'
                        };

                        if (isObject) {
                          // Try all known name keys including 'description'
                          name = factor.feature || factor.name || factor.factor || factor.label || factor.key || factor.description;
                          
                          if (!name) {
                            // Deep scan: find any string value longer than 3 chars (likely the name)
                            const possibleName = Object.values(factor).find(v => typeof v === 'string' && v.length > 3);
                            if (possibleName) name = String(possibleName);
                            else {
                              const ignoredKeys = ['weight', 'impact', 'score', 'value', 'feature', 'label', 'impactLabel'];
                              const keys = Object.keys(factor).filter(k => !ignoredKeys.includes(k));
                              name = keys[0] || `Pattern ${index + 1}`;
                            }
                          }
                        } else {
                          name = String(factor);
                        }

                        // Translate ID or internal name
                        if (FEATURE_MAP[name]) {
                          name = FEATURE_MAP[name];
                        }

                        // Extract Weight/Impact
                        const weight = isObject
                          ? (typeof factor.impact === 'number'
                            ? factor.impact
                            : (typeof factor[name] === 'number' ? factor[name] : (factor.weight || factor.score || 0.5)))
                          : 0.5;
                        const isLogOdds = isObject && factor.impactUnit === 'log_odds';
                        const impact = isLogOdds
                          ? `${weight > 0 ? '+' : ''}${weight.toFixed(2)} LOG-ODDS`
                          : (isObject ? (factor.impactLabel || (Math.abs(weight) > 0.4 ? 'HIGH IMPACT' : 'MODERATE')) : 'DETECTED');
                        const color = weight > 0 ? '#FF716C' : '#00D9FF';

                        return (
                          <View key={index} style={styles.factorItem}>
                            <View style={[styles.factorDot, { backgroundColor: color }]} />
                            <Text style={styles.factorName}>{name.replace(/_/g, ' ')}</Text>
                            <Text style={[styles.factorValue, { color }]}>{impact}</Text>
                          </View>
                        );
                      });
                    })()}
                  </View>
                  )}
                </View>

                {/* Dangerous Action Zone */}
                <View style={styles.dangerZone}>
                  <TouchableOpacity 
                    style={styles.deleteButtonFull} 
                    onPress={() => handleAction('DELETE')}
                    disabled={isDeleting}
                  >
                    {isDeleting ? <ActivityIndicator color="#FF716C" /> : (
                      <>
                        <MaterialCommunityIcons name="trash-can-outline" size={20} color="#FF716C" />
                        <Text style={styles.deleteButtonText}>Delete Transaction</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </ScrollView>
            ) : null}
          </GlassCard>
        </View>

        {/* Feedback Modal */}
        <Modal
          visible={showFeedbackModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowFeedbackModal(false)}
        >
          <View style={styles.feedbackOverlay}>
            <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
            <View style={styles.feedbackContainer}>
              <View style={styles.feedbackHeader}>
                <View style={[styles.feedbackIcon, { backgroundColor: feedbackType === 'BLOCK' ? 'rgba(255, 113, 108, 0.1)' : 'rgba(0, 217, 255, 0.1)' }]}>
                  <FontAwesome5 
                    name={feedbackType === 'BLOCK' ? 'shield-alt' : 'check-circle'} 
                    size={24} 
                    color={feedbackType === 'BLOCK' ? '#FF716C' : '#00D9FF'} 
                  />
                </View>
                <Text style={styles.feedbackTitle}>
                  {feedbackType === 'BLOCK' ? 'Block Merchant' : 'Verify Safe'}
                </Text>
                <Text style={styles.feedbackSubtitle}>
                  This helps our AI model learn. Providing a reason is optional.
                </Text>
              </View>

              <View style={styles.chipsContainer}>
                {(feedbackType === 'BLOCK' ? PREDEFINED_REASONS.BLOCK : PREDEFINED_REASONS.VERIFY).map((reason) => (
                  <TouchableOpacity
                    key={reason}
                    style={[styles.chip, feedbackReason === reason && styles.activeChip]}
                    onPress={() => setFeedbackReason(reason)}
                  >
                    <Text style={[styles.chipText, feedbackReason === reason && styles.activeChipText]}>{reason}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput
                style={styles.feedbackInput}
                placeholder="Type a reason (optional)..."
                placeholderTextColor="#64748B"
                value={feedbackReason}
                onChangeText={setFeedbackReason}
                multiline
              />

              <View style={styles.feedbackActions}>
                <TouchableOpacity 
                  style={styles.skipBtn}
                  onPress={submitFeedback}
                >
                  <Text style={styles.skipBtnText}>Skip</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={[styles.submitBtn, { backgroundColor: feedbackType === 'BLOCK' ? '#FF716C' : '#00D9FF' }]}
                  onPress={submitFeedback}
                >
                  <Text style={styles.submitBtnText}>Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </BlurView>

    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  container: {
    width: '100%',
    maxWidth: 420,
  },
  modalCard: {
    padding: 24,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(15, 23, 42, 0.98)',
    maxHeight: '88%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.5,
    shadowRadius: 30,
    elevation: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  auditTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: -0.5,
  },
  auditId: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '700',
    marginTop: 2,
    letterSpacing: 0.5,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  loaderContainer: {
    padding: 40,
    alignItems: 'center',
  },
  loaderText: {
    color: '#64748B',
    marginTop: 16,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  mainInfo: {
    alignItems: 'center',
    marginBottom: 32,
  },
  merchantName: {
    fontSize: 26,
    fontWeight: '900',
    color: '#F8FAFC',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  amountLarge: {
    fontSize: 42,
    fontWeight: '900',
    color: '#F8FAFC',
    marginTop: 8,
    letterSpacing: -1,
  },
  detailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.04)',
    marginBottom: 24,
  },
  detailItem: {
    width: '50%',
    padding: 12,
  },
  detailLabel: {
    fontSize: 9,
    fontWeight: '900',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  detailValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  aiSection: {
    marginBottom: 24,
  },
  aiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 10,
  },
  aiTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: '#00D9FF',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    flex: 1,
  },
  explanationBox: {
    backgroundColor: 'rgba(0, 217, 255, 0.03)',
    padding: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.1)',
  },
  explanationText: {
    color: '#F8FAFC',
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '500',
  },
  factorsList: {
    marginTop: 20,
    gap: 10,
  },
  factorItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    padding: 12,
    borderRadius: 14,
  },
  factorName: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '600',
  },
  factorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 4,
  },
  factorValue: {
    fontSize: 12,
    fontWeight: '900',
  },
  probabilityBadge: {
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.2)',
  },
  probabilityValue: {
    color: '#00D9FF',
    fontSize: 11,
    fontWeight: '900',
  },
  forensicActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 24,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    borderRadius: 16,
    gap: 10,
  },
  verifyBtnPop: {
    backgroundColor: '#00D9FF',
  },
  blockBtnPop: {
    backgroundColor: '#FF716C',
  },
  blockBtnTextPop: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '900',
  },
  verifyBtnText: {
    color: '#001A2C',
    fontSize: 13,
    fontWeight: '900',
  },
  dangerZone: {
    marginTop: 10,
    paddingTop: 24,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  deleteButtonFull: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 113, 108, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 113, 108, 0.15)',
    gap: 12,
  },
  deleteButtonText: {
    color: '#FF716C',
    fontSize: 15,
    fontWeight: '800',
  },
  feedbackOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  feedbackContainer: {
    width: '100%',
    backgroundColor: '#0F172A',
    borderRadius: 28,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  feedbackHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  feedbackIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  feedbackTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#F8FAFC',
    marginBottom: 8,
  },
  feedbackSubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  chipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  chip: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  activeChip: {
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    borderColor: '#00D9FF',
  },
  chipText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
  },
  activeChipText: {
    color: '#00D9FF',
    fontWeight: '700',
  },
  feedbackInput: {
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 16,
    padding: 16,
    color: '#F8FAFC',
    fontSize: 14,
    height: 100,
    textAlignVertical: 'top',
    marginBottom: 24,
  },
  feedbackActions: {
    flexDirection: 'row',
    gap: 12,
  },
  skipBtn: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtnText: {
    color: '#64748B',
    fontSize: 15,
    fontWeight: '700',
  },
  submitBtn: {
    flex: 2,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: '#001A2C',
    fontSize: 15,
    fontWeight: '900',
  },
});
