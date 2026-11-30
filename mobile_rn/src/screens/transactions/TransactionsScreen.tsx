import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, StatusBar } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import Header from '../../components/common/Header';
import TransactionItem from '../../components/dashboard/TransactionItem';
import { transactionAPI } from '../../api/services';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import GlassCard from '../../components/common/GlassCard';
import { Transaction } from '../../types/transaction';
import AddTransactionModal from '../../components/transactions/AddTransactionModal';
import TransactionDetailModal from '../../components/transactions/TransactionDetailModal';
import { WebSocketContext } from '../../context/WebSocketContext';
import { useContext } from 'react';
const TypedFlashList = FlashList as any;

export default function TransactionsScreen() {
  const navigation = useNavigation();
  const { 
    transactions: liveTransactions, 
    deletedTransactionIds,
    updatedTransactions 
  } = useContext(WebSocketContext);
  
  const [dbTransactions, setDbTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [modalVisible, setModalVisible] = useState(false);
  const [detailVisible, setDetailVisible] = useState(false);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  const fetchTransactions = useCallback(async () => {
    try {
      setLoading(true);
      const response = await transactionAPI.getTransactions(20, 0, filter, search);
      setDbTransactions(response.transactions || []);
    } catch (err) {
      console.error(err);
      setDbTransactions([]);
    } finally {
      setLoading(false);
    }
  }, [filter, search]);


  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const allTransactions = React.useMemo(() => {
    // 1. Filter out deleted transactions from both lists
    const filteredDb = dbTransactions.filter(tx => !deletedTransactionIds.has(String(tx.id)));
    const filteredLive = liveTransactions.filter(tx => !deletedTransactionIds.has(String(tx.id)));

    // 2. Combine and handle updates
    const combined = [...filteredLive, ...filteredDb];
    const uniqueMap = new Map();
    
    combined.forEach(tx => {
      const key = tx.id || `${tx.merchant}_${tx.amount}_${tx.time}`;
      if (!uniqueMap.has(key)) {
        // Apply live updates to DB records if they exist
        const updates = updatedTransactions.get(String(tx.id));
        uniqueMap.set(key, updates ? { ...tx, ...updates } : tx);
      }
    });
    return Array.from(uniqueMap.values());
  }, [liveTransactions, dbTransactions, deletedTransactionIds, updatedTransactions]);

  const filteredTransactions = allTransactions.filter(t => {
    const merchantName = t.merchant || t.merchant_name || '';
    const matchesSearch = merchantName.toLowerCase().includes(search.toLowerCase());
    
    // Map UI filters to transaction risk values
    let matchesFilter = filter === 'All';
    if (filter === 'VERIFIED') {
      matchesFilter = t.risk === 'SAFE' || t.risk === 'VERIFIED';
    } else if (filter === 'HIGH') {
      matchesFilter = t.risk === 'HIGH' || t.risk === 'DANGEROUS' || t.risk === 'PHISHING' || t.risk === 'MALWARE' || t.risk === 'BLOCKED';
    } else if (filter === 'REVIEW') {
      matchesFilter = t.risk === 'SUSPICIOUS' || t.risk === 'REVIEW';
    }
    
    return matchesSearch && matchesFilter;
  });

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#0F172A', '#1E293B']}
        style={styles.background}
      />
      <Header showBack onBack={() => navigation.goBack()} />

      <View style={styles.content}>
        <View style={styles.searchContainer}>
          <MaterialIcons name="search" size={20} color="#64748B" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search merchants..."
            placeholderTextColor="#64748B"
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <View style={styles.filterRow}>
          {['All', 'VERIFIED', 'REVIEW', 'HIGH'].map((f) => (
            <TouchableOpacity
              key={f}
              onPress={() => setFilter(f)}
              style={[styles.filterChip, filter === f && styles.filterChipActive]}
            >
              <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
                {f === 'HIGH' ? 'Blocked' : f === 'VERIFIED' ? 'Verified' : f}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.listContainer}>
          <TypedFlashList
            data={filteredTransactions}
            keyExtractor={(item: Transaction) => item.id || item.merchant + item.time}
            renderItem={({ item }: { item: Transaction }) => (
              <TransactionItem 
                transaction={item} 
                onPress={() => {
                  setSelectedTx(item);
                  setDetailVisible(true);
                }}
              />
            )}
            contentContainerStyle={styles.listContent}
            estimatedItemSize={100}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconCircle}>
                   <MaterialIcons name="search-off" size={48} color="#00D9FF" />
                </View>
                <Text style={styles.emptyTitle}>No Transactions Found</Text>
                <Text style={styles.emptyText}>Adjust your filters or try a different search term.</Text>
                <TouchableOpacity style={styles.resetButton} onPress={() => {setSearch(''); setFilter('All');}}>
                  <Text style={styles.resetButtonText}>Reset Filters</Text>
                </TouchableOpacity>
              </View>
            }
          />
        </View>
      </View>

      <TouchableOpacity
        style={styles.fab}
        onPress={() => setModalVisible(true)}
      >
        <Ionicons name="add" size={32} color="#fff" />
      </TouchableOpacity>

      <AddTransactionModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onSuccess={fetchTransactions}
      />

      <TransactionDetailModal
        visible={detailVisible}
        transactionId={selectedTx?.id || null}
        initialData={selectedTx}
        onClose={() => setDetailVisible(false)}
        onRefresh={fetchTransactions}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  background: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  content: { flex: 1, paddingHorizontal: 16 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    borderRadius: 20,
    paddingHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginTop: 10,
    height: 52,
  },
  searchIcon: { marginRight: 10 },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '500',
  },
  listContainer: {
    flex: 1,
    marginTop: 8,
  },
  filterRow: {
    flexDirection: 'row',
    marginBottom: 20,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  filterChipActive: {
    backgroundColor: 'rgba(0, 217, 255, 0.12)',
    borderColor: 'rgba(0, 217, 255, 0.4)',
  },
  filterText: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  filterTextActive: {
    color: '#00D9FF',
  },
  listContent: { paddingBottom: 120 },
  emptyContainer: {
    padding: 60,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 40,
  },
  emptyIconCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(0, 217, 255, 0.04)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.1)',
  },
  emptyTitle: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 28,
  },
  resetButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 217, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.3)',
  },
  resetButtonText: {
    color: '#00D9FF',
    fontWeight: '800',
    fontSize: 14,
  },
  fab: {
    position: 'absolute',
    bottom: 90,
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#4C51F7',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4C51F7',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 15,
    elevation: 10,
  },
});
