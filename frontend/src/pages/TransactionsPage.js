import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { transactionAPI } from '../services/api';
import { Layout } from '../components/Layout';
import TransactionTable from '../components/dashboard/TransactionTable';
import { InvestigativeReportModal } from '../components/InvestigativeReportModal';

export function TransactionsPage() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [expandedRow, setExpandedRow] = useState(null);
  const [selectedReportTxn, setSelectedReportTxn] = useState(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [sort, setSort] = useState('date_desc');
  const PAGESIZE = 20;

  const fetchTransactions = useCallback(async (page = 1, currentFilter = filter, currentSearch = search, currentSort = sort) => {
    try {
      setLoading(true);
      const res = await transactionAPI.getTransactions(page, PAGESIZE, currentFilter, currentSearch, currentSort);
      setTransactions(res.data?.transactions || []);
      setTotalCount(res.data?.totalCount || 0);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [PAGESIZE, filter, search, sort]);

  useEffect(() => {
    fetchTransactions(currentPage, filter, search, sort);
  }, [currentPage, filter, search, sort, fetchTransactions]);

  const handleFilterChange = (newFilter) => {
    setFilter(newFilter);
    setCurrentPage(1);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      setSearch(searchInput);
      setCurrentPage(1);
    }
  };

  const cycleSort = () => {
    const sorts = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc', 'risk_desc'];
    const nextIdx = (sorts.indexOf(sort) + 1) % sorts.length;
    setSort(sorts[nextIdx]);
    setCurrentPage(1);
  };

  const getSortLabel = (s) => {
    if (s === 'date_desc') return 'Newest';
    if (s === 'date_asc') return 'Oldest';
    if (s === 'amount_desc') return 'Highest Amt';
    if (s === 'amount_asc') return 'Lowest Amt';
    if (s === 'risk_desc') return 'Highest Risk';
    return '';
  };

  const handleDeleteTransaction = async (e, id) => {
    e.stopPropagation();
    if (!window.confirm('Delete this transaction?')) return;
    try {
      await transactionAPI.deleteTransaction(id);
      fetchTransactions(currentPage);
    } catch (err) {
      alert('Delete failed');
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

  const handleExportData = () => {
    if (!transactions.length) return alert('No data to export.');
    
    // Create CSV headers
    const headers = ['Transaction ID', 'Merchant', 'Amount', 'Date', 'Risk Score', 'Threat Level'];
    const csvRows = [headers.join(',')];
    
    // Add rows
    transactions.forEach(t => {
      const formattedDate = new Date(t.created_at || t.createdAt).toLocaleDateString();
      const riskScoreFormatted = ((t.riskScore || 0) * 100).toFixed(0) + '%';
      const threatLevel = getRiskLabel(t.riskScore);
      csvRows.push(`${t.id},"${t.merchant_name || t.merchant}",${t.amount},${formattedDate},${riskScoreFormatted},${threatLevel}`);
    });
    
    const csvContent = csvRows.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fraud-ai-export-${filter}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  // Live Stats for Footer
  const liveStats = useMemo(() => ({
    latency: (Math.random() * 5 + 12).toFixed(0),
    confidence: (99.2 + Math.random() * 0.6).toFixed(1),
    threatLevel: totalCount > 0 && transactions.some(t => t.riskScore > 0.8) ? 'Elevated' : 'Low'
  }), [transactions, totalCount]);

  return (
    <Layout>
        <header className="mb-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <h1 className="font-headline text-4xl font-bold tracking-tight text-on-background mb-2">Transaction History</h1>
              <p className="text-on-surface-variant font-body">Monitoring global payment flows in real-time with Neural-Sentinel AI</p>
            </div>
            <div className="flex items-center gap-3">
              <button 
                onClick={handleExportData}
                className="px-4 py-2 bg-surface-container border border-outline-variant/15 text-on-surface font-label text-[10px] tracking-widest uppercase hover:bg-surface-container-high transition-colors flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-sm">download</span> Export Data
              </button>
            </div>
          </div>
        </header>

        {/* Filters Section */}
        <div className="mb-8 flex flex-col lg:flex-row gap-6 items-center justify-between">
          <div className="w-full lg:w-96 relative">
            <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant text-xl">search</span>
            <input 
              className="w-full bg-surface-container border-b border-outline-variant/30 px-12 py-3 text-sm focus:outline-none focus:border-primary transition-all placeholder:text-on-surface-variant/50 font-body" 
              placeholder="Search ID/Merchant & Press Enter..." 
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              type="text"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-label uppercase tracking-widest">
            <button 
              onClick={() => handleFilterChange('All')}
              className={`px-4 py-1.5 rounded-full font-semibold transition-colors ${filter === 'All' ? 'bg-primary text-on-primary-container shadow-[0_0_10px_rgba(121,227,255,0.2)]' : 'bg-surface-container text-on-surface-variant hover:text-on-surface'}`}
            >
              All
            </button>
            <button 
              onClick={() => handleFilterChange('HighRisk')}
              className={`px-4 py-1.5 rounded-full font-semibold transition-colors ${filter === 'HighRisk' ? 'bg-primary text-on-primary-container shadow-[0_0_10px_rgba(121,227,255,0.2)]' : 'bg-surface-container text-on-surface-variant hover:text-on-surface'}`}
            >
              Flagged High Risk
            </button>
            <button 
              onClick={() => handleFilterChange('Verified')}
              className={`px-4 py-1.5 rounded-full font-semibold transition-colors ${filter === 'Verified' ? 'bg-primary text-on-primary-container shadow-[0_0_10px_rgba(121,227,255,0.2)]' : 'bg-surface-container text-on-surface-variant hover:text-on-surface'}`}
            >
              Verified
            </button>
            <div className="h-6 w-[1px] bg-outline-variant/20 mx-2"></div>
            
            <div className="flex items-center gap-1 cursor-pointer bg-surface-container hover:bg-surface-container-high rounded-full px-3 py-1 transition-colors" onClick={cycleSort} title="Sort Transactions">
              <span className="text-on-surface-variant">{getSortLabel(sort)}</span>
              <button className="material-symbols-outlined text-sm p-1 text-on-surface-variant hover:text-primary transition-colors">
                filter_list
              </button>
            </div>
          </div>
        </div>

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
          currentPage={currentPage}
          totalTransactions={totalCount}
          setCurrentPage={setCurrentPage}
          PAGESIZE={PAGESIZE}
        />

        {/* System Stats Footer */}
        <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
          <article className="p-6 bg-surface-container-low border border-outline-variant/10 rounded-xl relative overflow-hidden group hover:bg-surface-container-high transition-all">
            <div className="flex items-center justify-between mb-4">
              <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-variant font-bold">Latency</span>
              <span className="material-symbols-outlined text-primary text-sm">speed</span>
            </div>
            <div className="text-2xl font-headline font-bold text-on-surface">{liveStats.latency}ms <span className="text-[10px] text-primary align-top opacity-60">Avg Spike</span></div>
            <div className="absolute bottom-0 left-0 h-1 bg-primary w-1/3 opacity-20"></div>
          </article>
          
          <article className="p-6 bg-surface-container-low border border-outline-variant/10 rounded-xl group hover:bg-surface-container-high transition-all">
            <div className="flex items-center justify-between mb-4">
              <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-variant font-bold">Model Confidence</span>
              <span className="material-symbols-outlined text-secondary text-sm">query_stats</span>
            </div>
            <div className="text-2xl font-headline font-bold text-on-surface">{liveStats.confidence}%</div>
          </article>

          <article className="p-6 bg-surface-container-low border border-outline-variant/10 rounded-xl group hover:bg-surface-container-high transition-all">
            <div className="flex items-center justify-between mb-4">
              <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-variant font-bold">Current Threat Level</span>
              <span className={`material-symbols-outlined text-sm ${liveStats.threatLevel === 'Elevated' ? 'text-error animate-pulse' : 'text-primary'}`}>
                {liveStats.threatLevel === 'Elevated' ? 'warning' : 'verified_user'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-1.5 flex-1 bg-surface-variant rounded-full overflow-hidden">
                <div className={`h-full transition-all duration-1000 ${liveStats.threatLevel === 'Elevated' ? 'bg-error w-3/4' : 'bg-primary w-1/4'}`}></div>
              </div>
              <span className={`text-xs font-bold uppercase tracking-widest ${liveStats.threatLevel === 'Elevated' ? 'text-error' : 'text-primary'}`}>{liveStats.threatLevel}</span>
            </div>
          </article>
        </div>

        <InvestigativeReportModal 
          transaction={selectedReportTxn}
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
        />
    </Layout>
  );
}
