import React, { useState, useEffect, useCallback } from 'react';
import { Layout } from '../components/Layout';
import { patternsAPI } from '../services/api';

export function ReportsPage() {
  const [analytics, setAnalytics] = useState(null);
  const [topCategories, setTopCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [timeframe, setTimeframe] = useState('30');

  const fetchReportsData = useCallback(async () => {
    setLoading(true);
    try {
      const [analyticsRes, topCatRes] = await Promise.all([
        patternsAPI.getSpendingAnalytics(timeframe),
        patternsAPI.getTopCategories()
      ]);
      
      setAnalytics(analyticsRes.data);
      setTopCategories(topCatRes.data);
    } catch (err) {
      console.error('Error fetching reports data:', err);
    } finally {
      setLoading(false);
    }
  }, [timeframe]);

  useEffect(() => {
    fetchReportsData();
  }, [fetchReportsData]);

  const categories = analytics?.categories || [];
  const totalVolume = analytics?.total || 1; // Use 1 to avoid division by zero in charts

  return (
    <Layout>
        {/* Page Header */}
        <header className="flex flex-col xl:flex-row xl:items-end justify-between gap-6 mb-10">
          <div>
            <h1 className="font-headline text-4xl font-extrabold tracking-tight text-on-surface">Automated Intelligence Reports</h1>
            <p className="text-on-surface-variant mt-2 max-w-2xl font-body">Deep-layer neural processing of global transaction flows and adversarial pattern recognition.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex bg-surface-container-low p-1 rounded-lg">
              <button 
                onClick={() => setTimeframe('7')}
                className={`px-4 py-2 font-label text-[10px] uppercase tracking-widest transition-colors ${timeframe === '7' ? 'text-primary bg-primary/10 rounded border border-primary/20' : 'text-on-surface-variant hover:text-primary'}`}
              >
                Last 7 Days
              </button>
              <button 
                onClick={() => setTimeframe('30')}
                className={`px-4 py-2 font-label text-[10px] uppercase tracking-widest transition-colors ${timeframe === '30' ? 'text-primary bg-primary/10 rounded border border-primary/20' : 'text-on-surface-variant hover:text-primary'}`}
              >
                Last 30 Days
              </button>
              <button 
                onClick={() => setTimeframe('90')}
                className={`px-4 py-2 font-label text-[10px] uppercase tracking-widest transition-colors ${timeframe === '90' ? 'text-primary bg-primary/10 rounded border border-primary/20' : 'text-on-surface-variant hover:text-primary'}`}
              >
                Last 90 Days
              </button>
            </div>
            <button className="flex items-center gap-2 bg-gradient-to-r from-primary to-secondary px-6 py-3 rounded text-on-primary-fixed font-headline font-bold text-xs uppercase tracking-tight shadow-[0_0_15px_rgba(0,217,255,0.15)] hover:scale-105 transition-all">
              <span className="material-symbols-outlined text-sm">download</span>
              Export PDF / CSV
            </button>
          </div>
        </header>

        {/* Primary Analytics Area */}
        <section className="bg-[rgba(15,25,48,0.4)] backdrop-blur-[20px] rounded-xl p-8 mb-8 border border-[rgba(121,227,255,0.1)]">
          <div className="flex justify-between items-start mb-8 flex-col sm:flex-row gap-4">
            <div>
              <h3 className="font-label uppercase tracking-[0.2em] text-xs text-on-surface-variant mb-1">Live Feed Analysis</h3>
              <p className="font-headline text-2xl font-bold">Transaction Volume by Category</p>
            </div>
            <div className="flex gap-6">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-primary shadow-[0_0_8px_rgba(121,227,255,0.6)]"></span>
                <span className="text-xs font-label uppercase tracking-widest text-on-surface-variant">Global Volume: ${totalVolume.toLocaleString()}</span>
              </div>
            </div>
          </div>
          
          {/* Simple Dynamic Chart for Category Distribution */}
          <div className="h-64 w-full flex items-end gap-4 px-2 pb-8 border-b border-white/5">
             {categories.length > 0 ? categories.map((cat) => (
                <div key={cat.category} className="flex-1 flex flex-col items-center gap-2 group">
                   <div 
                    className="w-full bg-primary/20 hover:bg-primary/40 transition-all rounded-t-sm relative border-t border-primary shadow-[0_0_10px_rgba(0,217,255,0.15)]"
                    style={{ height: `${Math.max(10, (parseFloat(cat.total_amount) / totalVolume) * 100)}%` }}
                   >
                      <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-surface px-2 py-1 rounded text-[8px] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap border border-white/10 z-10">
                        ${parseFloat(cat.total_amount).toLocaleString()}
                      </div>
                   </div>
                   <span className="text-[8px] uppercase tracking-tighter text-slate-500 whitespace-nowrap overflow-hidden max-w-full text-ellipsis">{cat.category}</span>
                </div>
             )) : (
                <div className="w-full h-full flex items-center justify-center text-slate-500 text-xs italic">
                    {loading ? 'Processing Neural Data...' : 'No transaction history available for selected timeframe.'}
                </div>
             )}
          </div>
        </section>

        {/* Secondary Analytical Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Column 1: Geographic Heatmap (Keep mock for now as backend doesn't have Geo data yet) */}
          <article className="bg-[rgba(15,25,48,0.4)] backdrop-blur-[20px] rounded-xl p-6 hover:-translate-y-1 border border-[rgba(121,227,255,0.1)] transition-all duration-300">
            <div className="flex items-center gap-2 mb-6">
              <span className="material-symbols-outlined text-primary text-xl">public</span>
              <h4 className="font-label uppercase tracking-widest text-[11px] text-on-surface-variant font-bold">Risk Exposure Origin</h4>
            </div>
            <div className="space-y-5">
              {[
                { name: 'System Node A', val: 84 },
                { name: 'External Gateway', val: 76 },
                { name: 'Cloud API', val: 52 },
                { name: 'Mobile App', val: 48 },
                { name: 'Legacy POS', val: 22 }
              ].map((item) => (
                <div key={item.name} className="group">
                  <div className="flex justify-between text-xs mb-2">
                    <span className="font-medium">{item.name}</span>
                    <span className="text-primary font-bold">{item.val}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-primary to-secondary transition-all" style={{ width: `${item.val}%` }}></div>
                  </div>
                </div>
              ))}
            </div>
          </article>

          {/* Column 2: Category Breakdown (Dynamic) */}
          <article className="bg-[rgba(15,25,48,0.4)] backdrop-blur-[20px] rounded-xl p-6 border border-[rgba(121,227,255,0.1)] flex flex-col hover:-translate-y-1 transition-all duration-300">
            <div className="flex items-center gap-2 mb-6">
              <span className="material-symbols-outlined text-primary text-xl">pie_chart</span>
              <h4 className="font-label uppercase tracking-widest text-[11px] text-on-surface-variant font-bold">Volume Distribution</h4>
            </div>
            <div className="flex-1 flex flex-col items-center justify-center relative">
              <div className="relative w-40 h-40">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <circle cx="18" cy="18" fill="transparent" r="15.915" stroke="rgba(25, 37, 64, 0.4)" strokeWidth="4"></circle>
                  {categories.slice(0, 4).map((cat, i) => {
                    const percentage = (parseFloat(cat.total_amount) / totalVolume) * 100;
                    const offset = categories.slice(0, i).reduce((sum, c) => sum + (parseFloat(c.total_amount) / totalVolume) * 100, 0);
                    const colors = ['#79e3ff', '#ff716c', '#53ddfc', '#a3aac4'];
                    return (
                        <circle 
                            key={cat.category}
                            cx="18" cy="18" fill="transparent" r="15.915" 
                            stroke={colors[i % colors.length]} 
                            strokeDasharray={`${percentage} ${100 - percentage}`} 
                            strokeDashoffset={-offset} 
                            strokeWidth="4"
                        ></circle>
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-headline text-xl font-bold leading-tight">AI</span>
                  <span className="font-label text-[8px] uppercase tracking-widest text-on-surface-variant">Analysis</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-8 gap-y-3 mt-8 w-full">
                {categories.slice(0, 4).map((cat, i) => {
                    const colors = ['bg-primary', 'bg-error', 'bg-tertiary', 'bg-on-surface-variant'];
                    const percentage = ((parseFloat(cat.total_amount) / totalVolume) * 100).toFixed(0);
                    return (
                        <div key={cat.category} className="flex items-center gap-2">
                            <div className={`w-2 h-2 rounded-full ${colors[i % colors.length]}`}></div>
                            <span className="text-[10px] font-label uppercase tracking-wider text-on-surface-variant">{cat.category} ({percentage}%)</span>
                        </div>
                    );
                })}
              </div>
            </div>
          </article>

          {/* Column 3: Top Patterns (Dynamic) */}
          <article className="bg-[rgba(15,25,48,0.4)] backdrop-blur-[20px] rounded-xl p-6 border border-[rgba(121,227,255,0.1)] hover:-translate-y-1 transition-all duration-300">
            <div className="flex items-center gap-2 mb-6">
              <span className="material-symbols-outlined text-primary text-xl">list_alt</span>
              <h4 className="font-label uppercase tracking-widest text-[11px] text-on-surface-variant font-bold">Spending Patterns</h4>
            </div>
            <div className="space-y-4">
              {topCategories.length > 0 ? topCategories.slice(0, 5).map((pattern) => (
                <div key={pattern.category} className="flex items-center justify-between py-2 border-b border-white/5">
                    <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded bg-surface-container-highest flex items-center justify-center">
                        <span className="material-symbols-outlined text-xs">category</span>
                    </div>
                    <div>
                        <p className="text-xs font-bold font-headline">{pattern.category}</p>
                        <p className="text-[10px] text-on-surface-variant font-label uppercase tracking-widest">{pattern.transaction_count} Transactions</p>
                    </div>
                    </div>
                    <div className="text-right">
                    <p className="text-xs font-bold text-primary">${parseFloat(pattern.avg_transaction_amount).toFixed(0)}</p>
                    <p className="text-[9px] text-on-surface-variant font-label uppercase tracking-widest">Avg Ticket</p>
                    </div>
                </div>
              )) : (
                <p className="text-xs text-on-surface-variant italic text-center py-10">No spending patterns analyzed yet.</p>
              )}
            </div>
          </article>
        </div>

        {/* Footer Operational Status */}
        <footer className="mt-12 flex justify-between items-center text-on-surface-variant border-t border-white/5 pt-8">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              <span className="font-label uppercase tracking-widest text-[9px]">Sentinel AI Active</span>
            </div>
            <div className="h-4 w-[1px] bg-white/10"></div>
            <span className="font-label uppercase tracking-widest text-[9px]">Latency: {Math.floor(Math.random() * 5 + 12)}ms</span>
            <div className="h-4 w-[1px] bg-white/10"></div>
            <span className="font-label uppercase tracking-widest text-[9px]">Sync: {new Date().toLocaleTimeString()}</span>
          </div>
          <p className="font-label uppercase tracking-[0.2em] text-[8px]">© 2026 Fraud.ai Predictive Intelligence Systems</p>
        </footer>
    </Layout>
  );
}
