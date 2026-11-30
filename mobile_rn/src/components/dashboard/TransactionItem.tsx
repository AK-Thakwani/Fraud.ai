import React from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import RiskTag from '../common/RiskTag';
import { Transaction } from '../../types/transaction';
import { MaterialIcons } from '@expo/vector-icons';
import GlassCard from '../common/GlassCard';
import { TouchableOpacity, Alert } from 'react-native';
import { fraudAPI } from '../../api/services';
import { FontAwesome5 } from '@expo/vector-icons';

export default function TransactionItem({ 
  transaction, 
  onPress 
}: { 
  transaction: Transaction, 
  onPress?: () => void 
}) {
  const { merchant, time, amount, risk, cardNumber, explanation } = transaction;
  const riskScore = transaction.riskScore ?? (transaction as any).risk_score;
  const [expanded, setExpanded] = React.useState(false);
  
  const formatTime = (timeStr: string) => {
    if (!timeStr) return '';
    if (timeStr === 'Just now') return 'Just now';
    try {
      const date = new Date(timeStr);
      if (isNaN(date.getTime())) return timeStr;
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return timeStr;
    }
  };

  const handlePress = () => {
    if (onPress) {
      onPress();
    } else {
      setExpanded(!expanded);
    }
  };

  const handleQuickAction = async (type: 'BLOCK' | 'VERIFY') => {
    if (!transaction.id) {
      Alert.alert('Error', 'Transaction ID missing');
      return;
    }
    try {
      if (type === 'BLOCK') {
        await fraudAPI.blockTarget({
          type: 'merchant',
          identifier: merchant,
          transactionId: transaction.id,
          reason: 'Quick block from feed'
        });
        Alert.alert('Blocked', `${merchant} has been blacklisted.`);
      } else {
        await fraudAPI.verifyTransaction(transaction.id, 'Quick verification from feed');
        Alert.alert('Verified', 'Transaction marked as safe.');
      }
      setExpanded(false);
    } catch (err) {
      Alert.alert('Error', 'Action failed');
    }
  };

  const getRiskColor = (risk: string) => {
    const r = risk?.toUpperCase();
    if (r === 'HIGH' || r === 'FLAGGED' || r === 'BLOCK' || r === 'DECLINE' || r === 'DANGEROUS' || r === 'PHISHING' || r === 'MALWARE') {
      return '#FF716C';
    }
    if (r === 'REVIEW' || r === 'SUSPICIOUS' || r === 'CAUTION' || r === 'UNCERTAIN') {
      return '#FFDD66';
    }
    if (r === 'VERIFIED' || r === 'SAFE' || r === 'APPROVE') {
      return '#10B981';
    }
    return '#00D9FF'; // Default Cyan
  };

  const riskColor = getRiskColor(risk);

  const lastSix = cardNumber ? String(cardNumber).slice(-6) : null;

  return (
    <TouchableOpacity onPress={handlePress} activeOpacity={0.7}>
      <GlassCard style={styles.container} intensity={10}>
        <View style={styles.mainRow}>
          <View style={[styles.iconBox, { backgroundColor: `${riskColor}20` }]}>
            <MaterialIcons name="store" size={20} color={riskColor} />
          </View>
          <View style={styles.info}>
            <Text style={styles.merchant} numberOfLines={1}>
              {merchant === 'Unknow' ? 'Unknown Merchant' : merchant}
            </Text>
            <View style={styles.subInfo}>
              {lastSix && <Text style={styles.card}>••••••{lastSix}</Text>}
              <Text style={styles.dot}>•</Text>
              <Text style={styles.time}>{formatTime(time)}</Text>
            </View>
          </View>
          <View style={styles.rightSide}>
            <Text style={styles.amount}>${Number(amount || 0).toFixed(2)}</Text>
            <View style={styles.riskContainer}>
              <Text style={[styles.riskText, { color: riskColor }]}>
                {risk === 'HIGH' ? 'BLOCKED' : risk}
              </Text>
              {riskScore !== undefined && (
                <View style={styles.riskBadge}>
                  <Text style={styles.riskPercentage}>{Math.round(riskScore * 100)}%</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        {expanded && (
          <View style={styles.expansionArea}>
            
            {explanation && (
              <View style={styles.explanationBubble}>
                <View style={styles.statusRow}>
                  <View style={[styles.statusIndicator, { backgroundColor: riskColor }]} />
                  <Text style={[styles.statusText, { color: riskColor }]}>
                    {riskScore !== undefined && riskScore > 0.6 ? 'DANGEROUS PATTERN' : 'SAFE PROFILE'}
                  </Text>
                </View>
                <Text style={styles.explanationBody} numberOfLines={3}>
                  {explanation ? explanation.replace(/\*\*/g, '') : `Autonomous forensic audit confirms this transaction is ${riskScore !== undefined && riskScore > 0.6 ? 'HIGH RISK' : 'LOW RISK'}.`}
                </Text>
              </View>
            )}

            <View style={styles.quickActionsRow}>
              <TouchableOpacity 
                style={[styles.quickActionBtn, styles.quickVerify]}
                onPress={() => handleQuickAction('VERIFY')}
              >
                <FontAwesome5 name="check" size={12} color="#10B981" />
                <Text style={styles.quickVerifyText}>Mark Safe</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={[styles.quickActionBtn, styles.quickBlock]}
                onPress={() => handleQuickAction('BLOCK')}
              >
                <FontAwesome5 name="shield-alt" size={12} color="#FF716C" />
                <Text style={styles.quickBlockText}>Block</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </GlassCard>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
    padding: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    backgroundColor: 'rgba(30, 41, 59, 0.3)',
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 50,
    height: 50,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  info: {
    flex: 1,
  },
  merchant: {
    fontSize: 17,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: -0.2,
  },
  subInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  time: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  card: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  dot: {
    color: '#334155',
    marginHorizontal: 8,
    fontSize: 10,
  },
  rightSide: {
    alignItems: 'flex-end',
  },
  amount: {
    fontSize: 18,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: -0.5,
  },
  riskContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  riskText: {
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  riskBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  riskPercentage: {
    fontSize: 9,
    fontWeight: '900',
    color: '#64748B',
  },
  expansionArea: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  explanationBubble: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    padding: 16,
    borderRadius: 20,
    borderLeftWidth: 3,
    borderLeftColor: '#00D9FF',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 8,
  },
  statusIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  explanationBody: {
    fontSize: 13,
    color: '#94A3B8',
    lineHeight: 20,
    fontStyle: 'italic',
  },
  quickActionsRow: {
    flexDirection: 'row',
    marginTop: 20,
    gap: 12,
  },
  quickActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  quickVerify: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  quickVerifyText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '800',
  },
  quickBlock: {
    backgroundColor: 'rgba(255, 113, 108, 0.08)',
    borderColor: 'rgba(255, 113, 108, 0.2)',
  },
  quickBlockText: {
    color: '#FF716C',
    fontSize: 12,
    fontWeight: '800',
  },
});

