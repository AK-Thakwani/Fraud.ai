import React, { useContext } from 'react';
import { View, ScrollView, Text, StyleSheet, StatusBar, RefreshControl } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import Header from '../../components/common/Header';
import StatCard from '../../components/common/StatCard';
import NeuralChart from '../../components/dashboard/NeuralChart';
import TransactionItem from '../../components/dashboard/TransactionItem';
import TransactionDetailModal from '../../components/transactions/TransactionDetailModal';
import { WebSocketContext } from '../../context/WebSocketContext';
import { LinearGradient } from 'expo-linear-gradient';

import { Transaction } from '../../types/transaction';
import { transactionAPI, aiAPI } from '../../api/services';

export default function DashboardScreen() {
  const { colors, spacing } = useTheme();
  const { 
    transactions: liveTransactions,
    deletedTransactionIds,
    updatedTransactions
  } = useContext(WebSocketContext);
  
  const [dbTransactions, setDbTransactions] = React.useState<Transaction[]>([]);
  const [metrics, setMetrics] = React.useState<any>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [detailVisible, setDetailVisible] = React.useState(false);
  const [selectedTx, setSelectedTx] = React.useState<Transaction | null>(null);

  const fetchData = React.useCallback(async () => {
    try {
      const txResponse = await transactionAPI.getTransactions(5);
      setDbTransactions(txResponse.transactions || []);
      
      const metricsResponse = await aiAPI.getMetrics();
      if (metricsResponse.success) {
        setMetrics(metricsResponse.data);
      }
    } catch (err) {
      console.error('Failed to fetch dashboard data', err);
    }
  }, []);

  React.useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // Combine live transactions with database transactions, removing duplicates by ID
  const allTransactions = React.useMemo(() => {
    // 1. Filter out deleted
    const filteredDb = dbTransactions.filter(tx => !deletedTransactionIds.has(String(tx.id)));
    const filteredLive = liveTransactions.filter(tx => !deletedTransactionIds.has(String(tx.id)));

    const combined = [...filteredLive, ...filteredDb];
    const uniqueMap = new Map();
    combined.forEach(tx => {
      const key = tx.id || `${tx.merchant}_${tx.amount}_${tx.time}`;
      if (!uniqueMap.has(key)) {
        // Apply updates
        const updates = updatedTransactions.get(String(tx.id));
        uniqueMap.set(key, updates ? { ...tx, ...updates } : tx);
      }
    });
    return Array.from(uniqueMap.values()).slice(0, 5);
  }, [liveTransactions, dbTransactions, deletedTransactionIds, updatedTransactions]);

  return (
    <View style={[styles.container, {backgroundColor: colors.surface}]}>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#0F172A', '#1E293B']}
        style={styles.background}
      />
      <Header />
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#00D9FF" />
        }
      >
        <View style={styles.statsGrid}>
          <View style={styles.row}>
            <StatCard 
              title="Avg Latency" 
              value={metrics?.performance?.latency ? `${metrics.performance.latency}ms` : 'Unavailable'}
              trend="Metric service"
              positive={false}
              icon="speed"
            />
            <StatCard 
              title="Model Metrics"
              value={metrics ? 'Available' : 'Unavailable'}
              trend="Not a health verdict"
              positive={Boolean(metrics)}
              icon="security"
            />
          </View>
          <View style={styles.row}>
            <StatCard 
              title="Analyzed" 
              value={metrics?.performance?.total_transactions ?? 'Unavailable'}
              trend="Reported metric"
              positive={true} 
              icon="payments"
            />
            <StatCard 
              title="Calibration"
              value="Not validated"
              trend="Prototype scores"
              positive={false}
              icon="query-stats" 
            />
          </View>
          <View style={styles.row}>
            <StatCard 
              title="Throughput" 
              value={metrics?.capacity?.current_throughput ?? 'Unavailable'}
              trend="Reported metric"
              positive={true} 
              icon="lan"
            />
            <StatCard 
              title="System Load" 
              value={metrics?.capacity?.system_headroom ? `${metrics.capacity.system_headroom} Free` : 'Unavailable'}
              trend="Reported metric"
              positive={true} 
              icon="memory"
            />
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Neural Analysis Feed</Text>
          <Text style={styles.sectionSubtitle}>Prototype risk indices; scores are uncalibrated</Text>
        </View>
        
        <NeuralChart 
          points={allTransactions.length > 0 
            ? allTransactions.map(tx => (tx.riskScore || 0.1) * 100).reverse().slice(-6) 
            : []
          } 
        />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Real-time Stream</Text>
          <Text style={styles.liveBadge}>LIVE</Text>
        </View>

        {allTransactions.length > 0 ? (
          allTransactions.map((tx, i) => (
            <TransactionItem 
              key={i} 
              transaction={tx} 
              onPress={() => {
                setSelectedTx(tx);
                setDetailVisible(true);
              }}
            />
          ))
        ) : (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No transaction data is currently available.</Text>
          </View>
        )}
      </ScrollView>

      <TransactionDetailModal 
        visible={detailVisible}
        transactionId={selectedTx?.id || null}
        initialData={selectedTx}
        onClose={() => setDetailVisible(false)}
        onRefresh={fetchData}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  background: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  scrollContent: { 
    paddingHorizontal: 16, 
    paddingBottom: 40 
  },
  statsGrid: {
    gap: 12,
    marginBottom: 24,
    marginTop: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 32,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  sectionTitle: { 
    fontSize: 24, 
    fontWeight: '900', 
    color: '#F8FAFC',
    letterSpacing: -0.8,
  },
  sectionSubtitle: {
    fontSize: 10,
    color: '#00D9FF',
    textTransform: 'uppercase',
    letterSpacing: 2,
    fontWeight: '900',
    opacity: 0.8,
  },
  liveBadge: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FF716C',
    backgroundColor: 'rgba(255, 113, 108, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 113, 108, 0.2)',
    letterSpacing: 1.5,
    overflow: 'hidden',
  },
  emptyContainer: {
    padding: 60,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 24,
    marginTop: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    borderStyle: 'dashed',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 14,
    fontStyle: 'italic',
    textAlign: 'center',
    lineHeight: 22,
  },
});

