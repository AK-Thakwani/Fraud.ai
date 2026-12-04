import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch, TouchableOpacity, StatusBar, Platform } from 'react-native';
import Header from '../../components/common/Header';
import { LinearGradient } from 'expo-linear-gradient';
import GlassCard from '../../components/common/GlassCard';
import { MaterialIcons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { AuthContext } from '../../context/AuthContext';
import axios from 'axios';
import API from '../../api/config';
import { useNavigation } from '@react-navigation/native';

const ModelToggle = ({ name, version, active, onToggle }: { name: string, version: string, active: boolean, onToggle: (v: boolean) => void }) => (
  <View style={styles.modelItem}>
    <View style={styles.modelInfo}>
      <MaterialIcons name={active ? "check-circle" : "power-settings-new"} size={20} color={active ? "#4ADE80" : "#64748B"} />
      <View style={styles.modelText}>
        <Text style={styles.modelName}>{name}</Text>
        <Text style={styles.modelVersion}>{version}</Text>
      </View>
    </View>
    <Switch
      value={active}
      onValueChange={onToggle}
      trackColor={{ false: "#334155", true: "rgba(0, 217, 255, 0.5)" }}
      thumbColor={active ? "#00D9FF" : "#94A3B8"}
    />
  </View>
);

export default function SecurityRulesScreen() {
  const navigation = useNavigation();
  const { token } = useContext(AuthContext);
  const [loading, setLoading] = React.useState(true);
  const [threshold, setThreshold] = useState(70);
  const [models, setModels] = useState([
    { id: 1, name: 'XGBoost + Isolation Forest', version: 'Prototype transaction scorer • calibration pending', active: true },
    { id: 2, name: 'Mule / URL / Message models', version: 'Prototype classifiers • validation pending', active: true },
  ]);

  React.useEffect(() => {
    fetchSecurityConfig();
  }, []);

  const fetchSecurityConfig = async () => {
    try {
      const response = await axios.get(`${API.API_BASE_URL}/api/ai/metrics`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) {
        const data = response.data.data;
        if (data.model) {
          setThreshold((data.model.threshold || 0.7) * 100);
          if (data.model.active_models) {
            setModels(data.model.active_models);
          }
        }
      }
    } catch (err) {
      console.error('Failed to fetch security config', err);
    } finally {
      setLoading(false);
    }
  };

  const toggleModel = (id: number) => {
    setModels(prev => prev.map(m => m.id === id ? { ...m, active: !m.active } : m));
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#0F172A', '#1E293B']}
        style={styles.background}
      />
      <Header showBack onBack={() => navigation.goBack()} title="Security Config" />
      
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.headerSection}>
          <Text style={styles.mainTitle}>Security <Text style={styles.italic}>Rules</Text></Text>
          <View style={styles.dividerRow}>
            <View style={styles.accentLine} />
            <Text style={styles.subtitle}>Prototype settings mock</Text>
          </View>
          <Text style={styles.subtitle}>These controls do not update backend configuration. Scores are not calibrated probabilities.</Text>
        </View>

        <GlassCard style={styles.card}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.cardTitle}>Base Risk Threshold</Text>
              <Text style={styles.cardSubtitle}>Transactions exceeding this score trigger review</Text>
            </View>
            <View style={styles.scoreBadge}>
              <Text style={styles.scoreText}>{Math.floor(threshold)}</Text>
            </View>
          </View>
          
          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={100}
            value={threshold}
            onValueChange={setThreshold}
            minimumTrackTintColor="#00D9FF"
            maximumTrackTintColor="#334155"
            thumbTintColor="#00D9FF"
          />
          <View style={styles.sliderLabels}>
            <Text style={styles.label}>0 (Lenient)</Text>
            <Text style={styles.label}>100 (Strict)</Text>
          </View>
        </GlassCard>

        <GlassCard style={styles.card}>
          <Text style={styles.sectionTitle}>Prototype model toggles (local only)</Text>
          <View style={styles.modelsList}>
            {models.map(model => (
              <ModelToggle 
                key={model.id} 
                {...model} 
                onToggle={() => toggleModel(model.id)} 
              />
            ))}
          </View>
        </GlassCard>

        <GlassCard style={styles.autoBlockCard}>
          <View style={styles.autoBlockHeader}>
            <MaterialIcons name="shield" size={24} color="#00D9FF" />
            <Text style={styles.autoBlockTitle}>AI Auto-Block</Text>
          </View>
          <Text style={styles.autoBlockDesc}>
            No live auto-block policy is configured here. Current thresholds are uncalibrated score-index cutoffs.
          </Text>
          <TouchableOpacity style={styles.policyButton}>
            <Text style={styles.policyButtonText}>Configure Policy</Text>
          </TouchableOpacity>
        </GlassCard>

        <TouchableOpacity style={styles.saveButton} disabled>
          <Text style={styles.saveButtonText}>Backend configuration unavailable</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  background: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  headerSection: {
    marginBottom: 24,
  },
  mainTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#F8FAFC',
  },
  italic: {
    fontStyle: 'italic',
    color: '#00D9FF',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  accentLine: {
    width: 40,
    height: 1,
    backgroundColor: '#00D9FF',
  },
  subtitle: {
    fontSize: 10,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  card: {
    padding: 20,
    backgroundColor: 'rgba(30, 41, 59, 0.4)',
    marginBottom: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#F8FAFC',
  },
  cardSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  scoreBadge: {
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.2)',
  },
  scoreText: {
    color: '#00D9FF',
    fontSize: 18,
    fontWeight: 'bold',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  slider: {
    width: '100%',
    height: 40,
  },
  sliderLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  label: {
    fontSize: 10,
    color: '#64748B',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#F8FAFC',
    marginBottom: 20,
  },
  modelsList: {
    gap: 12,
  },
  modelItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.3)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  modelInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modelText: {
    flex: 1,
  },
  modelName: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#F8FAFC',
  },
  modelVersion: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  autoBlockCard: {
    padding: 20,
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
    borderColor: 'rgba(0, 217, 255, 0.1)',
  },
  autoBlockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  autoBlockTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#00D9FF',
  },
  autoBlockDesc: {
    fontSize: 13,
    color: '#94A3B8',
    lineHeight: 18,
    marginBottom: 20,
  },
  policyButton: {
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.3)',
    borderStyle: 'dashed',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  policyButtonText: {
    color: '#00D9FF',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  saveButton: {
    backgroundColor: '#00D9FF',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 12,
    shadowColor: '#00D9FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  saveButtonText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 2,
  }
});
