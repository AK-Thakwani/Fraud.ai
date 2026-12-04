import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { MaterialIcons } from '@expo/vector-icons';
import GlassCard from '../../components/common/GlassCard';
import Header from '../../components/common/Header';
import { aiAPI } from '../../api/services';
import { AuthContext } from '../../context/AuthContext';
import API from '../../api/config';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';

export default function ForensicScannerScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { token } = useContext(AuthContext);
  const [target, setTarget] = useState('');
  const [type, setType] = useState('account'); // account, card, url, crypto
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const handleScan = async () => {
    if (!target.trim()) {
      Alert.alert('Error', 'Please enter a value to scan.');
      return;
    }

    setLoading(true);
    setResult(null);
    try {
      let response;
      if (type === 'url') {
        const res = await fetch(`${API.API_BASE_URL}/api/ai/scan-url`, {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ url: target.trim() })
        });
        response = await res.json();
      } else if (type === 'message') {
        const res = await fetch(`${API.API_BASE_URL}/api/ai/scan-message`, {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ message: target.trim() })
        });
        response = await res.json();
      } else {
        response = await aiAPI.validateTarget(target.trim(), type);
      }

      if (response.success || response.riskScore !== undefined) {
        setResult(response.data || response.analysis || response);
      } else {
        Alert.alert('Error', response.message || 'Scan failed.');
      }
    } catch (err) {
      Alert.alert('Error', 'Connection failed. Please check your network.');
    } finally {
      setLoading(false);
    }
  };

  const getRiskColor = (rating: string) => {
    switch (rating) {
      case 'SAFE': return '#10B981';
      case 'SUSPICIOUS': return '#FFDD66';
      case 'DANGEROUS': return '#FF716C';
      default: return '#94A3B8';
    }
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#0F172A', '#1E293B']} style={styles.background} />
      <Header showBack onBack={() => navigation.goBack()} title="Forensic Labs" />
      
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.hero}>
          <MaterialIcons name="security" size={48} color="#00D9FF" />
          <Text style={styles.title}>Risk Signal Scanner</Text>
          <Text style={styles.subtitle}>Scan messages and URLs; account lookups are not verified</Text>
        </View>

        <GlassCard style={styles.inputCard}>
          <View style={styles.tabContainer}>
            {(['account', 'card', 'url', 'crypto', 'message'] as const).map((t) => (
              <TouchableOpacity 
                key={t}
                style={[styles.tabBtn, type === t && styles.activeTabBtn]}
                onPress={() => setType(t)}
              >
                <Text style={[styles.tabBtnText, type === t && styles.activeTabBtnText]}>
                  {t.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TextInput
            style={[styles.input, type === 'message' && { height: 120, textAlignVertical: 'top' }]}
            placeholder={type === 'message' ? "Paste full SMS or WhatsApp message..." : `Enter ${type} number or address...`}
            placeholderTextColor="#64748B"
            value={target}
            onChangeText={setTarget}
            autoCapitalize="none"
            multiline={type === 'message'}
          />

          <TouchableOpacity 
            style={styles.scanBtn} 
            onPress={handleScan}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#0F172A" />
            ) : (
              <>
                <MaterialIcons name="search" size={20} color="#0F172A" />
                <Text style={styles.scanBtnText}>RUN FORENSIC AUDIT</Text>
              </>
            )}
          </TouchableOpacity>
        </GlassCard>

        {result && (
          <GlassCard style={styles.resultCard}>
            <View style={styles.resultHeader}>
              <View style={[styles.statusBadge, { backgroundColor: getRiskColor(result.safetyRating) + '20', borderColor: getRiskColor(result.safetyRating) }]}>
                <Text style={[styles.statusText, { color: getRiskColor(result.safetyRating) }]}>
                  {result.safetyRating}
                </Text>
              </View>
              <Text style={styles.probText}>
                {result.riskScore !== null && result.riskScore !== undefined && Number.isFinite(Number(result.riskScore))
                  ? `${(Number(result.riskScore) * 100).toFixed(0)}% risk index`
                  : 'Not verified'}
              </Text>
            </View>

            <View style={styles.findingBox}>
              <Text style={styles.findingTitle}>SCAN FINDINGS</Text>
              <Text style={styles.findingBody}>{result.findings}</Text>
            </View>

            <View style={styles.recommendationBox}>
              <MaterialIcons name="info" size={16} color="#00D9FF" />
              <Text style={styles.recommendationText}>{result.recommendation}</Text>
            </View>

            {result.isMuleAccount && (
              <View style={styles.muleAlert}>
                <MaterialIcons name="warning" size={16} color="#FF716C" />
                <Text style={styles.muleAlertText}>POTENTIAL MULE ACCOUNT DETECTED</Text>
              </View>
            )}
          </GlassCard>
        )}

        <View style={styles.privacyNotice}>
          <MaterialIcons name="lock" size={12} color="#475569" />
          <Text style={styles.privacyText}>
            Account, card, and wallet targets are not checked against authoritative reputation sources in this prototype. Avoid entering sensitive values.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  background: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  scrollContent: { padding: 20 },
  hero: { alignItems: 'center', marginVertical: 30 },
  title: { fontSize: 24, fontWeight: '800', color: '#F8FAFC', marginTop: 16 },
  subtitle: { fontSize: 14, color: '#94A3B8', marginTop: 8 },
  inputCard: { padding: 20, borderRadius: 24 },
  tabContainer: { 
    flexDirection: 'row', 
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
    flexWrap: 'wrap',
    gap: 4,
  },
  tabBtn: { 
    flex: 1,
    minWidth: '30%',
    paddingVertical: 10, 
    borderRadius: 8, 
    alignItems: 'center', 
  },
  activeTabBtn: {
    backgroundColor: '#00D9FF',
  },
  tabBtnText: { 
    fontSize: 10, 
    fontWeight: '800', 
    color: '#64748B' 
  },
  activeTabBtnText: {
    color: '#0F172A',
  },
  input: { 
    backgroundColor: 'rgba(0,0,0,0.2)', 
    borderRadius: 12, 
    padding: 16, 
    color: '#F8FAFC', 
    fontSize: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    marginBottom: 20,
  },
  scanBtn: { 
    backgroundColor: '#00D9FF', 
    borderRadius: 12, 
    paddingVertical: 16, 
    flexDirection: 'row', 
    justifyContent: 'center', 
    alignItems: 'center',
    gap: 8,
  },
  scanBtnText: { color: '#0F172A', fontWeight: '900', fontSize: 14 },
  resultCard: { marginTop: 24, padding: 20, borderRadius: 24 },
  resultHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  statusBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  statusText: { fontSize: 12, fontWeight: '900' },
  probText: { fontSize: 12, color: '#94A3B8', fontWeight: 'bold' },
  findingBox: { marginBottom: 20 },
  findingTitle: { fontSize: 10, fontWeight: 'bold', color: '#64748B', marginBottom: 8, letterSpacing: 1 },
  findingBody: { fontSize: 14, color: '#CBD5E1', lineHeight: 20 },
  recommendationBox: { 
    flexDirection: 'row', 
    gap: 10, 
    backgroundColor: 'rgba(0,217,255,0.05)', 
    padding: 12, 
    borderRadius: 12,
    alignItems: 'center',
  },
  recommendationText: { fontSize: 13, color: '#00D9FF', flex: 1, fontWeight: '500' },
  muleAlert: { 
    flexDirection: 'row', 
    gap: 10, 
    backgroundColor: 'rgba(255,113,108,0.1)', 
    padding: 12, 
    borderRadius: 12,
    marginTop: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,113,108,0.3)',
  },
  muleAlertText: { fontSize: 11, color: '#FF716C', fontWeight: 'bold' },
  privacyNotice: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', marginTop: 30, opacity: 0.6 },
  privacyText: { fontSize: 10, color: '#475569', textAlign: 'center', maxWidth: '80%' },
});
