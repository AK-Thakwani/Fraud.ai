import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useWebSocket } from '../hooks/useWebSocket';
import { transactionAPI, fraudAPI } from '../services/api';
import { FraudAlertModal } from '../components/FraudAlertModal';
import { InvestigativeReportModal } from '../components/InvestigativeReportModal';
import { AIChatAssistant } from '../components/AIChatAssistant';
import { Layout } from '../components/Layout';

// Modular Components
import StatCard from '../components/dashboard/StatCard';
import NeuralAnalysisChart from '../components/dashboard/NeuralAnalysisChart';
import TransactionTable from '../components/dashboard/TransactionTable';

export function DashboardPage() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [currentAlert, setCurrentAlert] = useState(null);
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [expandedRow, setExpandedRow] = useState(null);
  const [selectedReportTxn, setSelectedReportTxn] = useState(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [chatContext, setChatContext] = useState(null);
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [totalTransactions, setTotalTransactions] = useState(0);
  const PAGESIZE = 10;

  // Memoize fetch function
  const fetchDashboardData = useCallback(async (page = 1) => {
    try {
      setLoading(true);
      setError(null);
      const transResponse = await transactionAPI.getTransactions(page, PAGESIZE);
      
      const txns = transResponse.data?.transactions || [];
      const totalCount = transResponse.data?.totalCount || 0;
      
      setTransactions(txns);
      setTotalTransactions(totalCount);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [PAGESIZE]);

  useEffect(() => {
    fetchDashboardData(currentPage);
  }, [currentPage, fetchDashboardData]);

  const handleAlert = useCallback((alert) => {
    setCurrentAlert(alert);
    setAlertModalOpen(true);
    if (alert.transaction) {
      setTransactions((prev) => [alert.transaction, ...prev]);
      fetchDashboardData(currentPage);
    }
  }, [currentPage, fetchDashboardData]);

  const handleNewTransaction = useCallback((transaction) => {
    setTransactions((prev) => [transaction, ...prev]);
    fetchDashboardData(currentPage);
  }, [currentPage, fetchDashboardData]);

  useWebSocket(handleAlert, handleNewTransaction);

  // Memoized Stats
  const stats = useMemo(() => {
    if (!transactions.length && totalTransactions === 0) {
      return { totalTransactions: 0, fraudTransactions: 0, suspiciousTransactions: 0, riskScore: 0 };
    }
    const fraudCount = transactions.filter(t => t.isFraud).length;
    const suspiciousCount = transactions.filter(t => t.riskScore > 0.5).length;
    const avgRisk = transactions.length > 0 ? transactions.reduce((sum, t) => sum + (t.riskScore || 0), 0) / transactions.length : 0;

    return {
      totalTransactions: totalTransactions,
      fraudTransactions: fraudCount,
      suspiciousTransactions: suspiciousCount,
      riskScore: (avgRisk * 100).toFixed(0),
    };
  }, [transactions, totalTransactions]);

  const handleDeleteTransaction = async (e, transactionId) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this transaction? This cannot be undone.')) return;
    try {
      await transactionAPI.deleteTransaction(transactionId);
      setTransactions(prev => prev.filter(t => t.id !== transactionId));
      setExpandedRow(null);
      fetchDashboardData(currentPage);
    } catch (err) {
      alert('Failed to delete transaction: ' + err.message);
    }
  };

  const getRiskColor = (riskScore) => {
    if (riskScore < 0.3) return 'text-primary';
    if (riskScore < 0.7) return 'text-tertiary';
    return 'text-error';
  };

  const getRiskBg = (riskScore) => {
    if (riskScore < 0.3) return 'bg-primary';
    if (riskScore < 0.7) return 'bg-tertiary';
    return 'bg-error';
  };

  const getRiskLabel = (riskScore) => {
    if (riskScore < 0.3) return 'Verified';
    if (riskScore < 0.7) return 'Review';
    return 'Blocked';
  };

  return (
    <Layout>
      {error && (
        <div className="bg-error/10 border-l-4 border-error text-error px-4 py-3 rounded mb-8 text-sm shadow-lg">
          {error}
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
        <StatCard 
          title="MONTHLY TOTAL" 
          value={stats.totalTransactions} 
          icon="bar_chart" 
          trend={{ icon: 'trending_up', text: 'Live Updates' }} 
          colorClass="text-primary" 
          bgColorClass="bg-primary/10" 
        />
        <StatCard 
          title="FRAUD BLOCKED" 
          value={stats.fraudTransactions} 
          icon="notifications_active" 
          trend={{ icon: 'security', text: 'AI Intercepted' }} 
          colorClass="text-error" 
          bgColorClass="bg-error/10" 
        />
        <StatCard 
          title="SUSPICIOUS" 
          value={stats.suspiciousTransactions} 
          icon="warning" 
          trend={{ icon: 'info', text: 'Awaiting manual review' }} 
          colorClass="text-tertiary" 
          bgColorClass="bg-tertiary/10" 
        />
        
        {/* Risk Percentage Card (Circular) */}
        <div className="bg-surface-container p-6 rounded-xl border border-outline-variant/10 shadow-lg group hover:bg-surface-container-high transition-all duration-300 flex items-center gap-6">
          <div className="relative w-16 h-16 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90">
              <circle className="text-slate-800" cx="32" cy="32" fill="transparent" r="28" stroke="currentColor" strokeWidth="4"></circle>
              <circle 
                className="text-primary transition-all duration-1000" 
                cx="32" cy="32" fill="transparent" r="28" stroke="currentColor" 
                strokeDasharray="175" 
                strokeDashoffset={175 - (175 * parseInt(stats.riskScore || 0)) / 100} 
                strokeWidth="4"
              ></circle>
            </svg>
            <span className="absolute text-[10px] font-bold text-primary">{stats.riskScore}%</span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-label tracking-widest text-on-surface-variant block mb-1">OVERALL RISK</span>
            <h3 className={`text-xl font-headline font-bold ${getRiskColor(stats.riskScore / 100)}`}>
              {stats.riskScore > 70 ? 'HIGH RISK' : stats.riskScore > 30 ? 'CAUTION' : 'LOW RISK'}
            </h3>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">AI Verified</p>
          </div>
        </div>
      </div>

      <NeuralAnalysisChart transactions={transactions} />

      <TransactionTable 
        transactions={transactions}
        loading={loading}
        expandedRow={expandedRow}
        setExpandedRow={setExpandedRow}
        getRiskBg={getRiskBg}
        getRiskColor={getRiskColor}
        getRiskLabel={getRiskLabel}
        handleDeleteTransaction={handleDeleteTransaction}
        setSelectedReportTxn={setSelectedReportTxn}
        setIsReportModalOpen={setIsReportModalOpen}
        setChatContext={setChatContext}
        currentPage={currentPage}
        totalTransactions={totalTransactions}
        setCurrentPage={setCurrentPage}
        PAGESIZE={PAGESIZE}
      />

      <FraudAlertModal
        alert={currentAlert}
        isOpen={alertModalOpen}
        onClose={() => setAlertModalOpen(false)}
        onApprove={async (id) => { await fraudAPI.resolveAlert(id); setAlertModalOpen(false); fetchDashboardData(currentPage); }}
        onReject={async (id) => { await fraudAPI.resolveAlert(id); setAlertModalOpen(false); fetchDashboardData(currentPage); }}
        onAskAI={(alertData) => {
          setChatContext(alertData.transaction || alertData);
          setAlertModalOpen(false);
        }}
      />

      <InvestigativeReportModal 
        transaction={selectedReportTxn}
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
      />

      <AIChatAssistant transactionContext={chatContext} />
    </Layout>
  );
}
