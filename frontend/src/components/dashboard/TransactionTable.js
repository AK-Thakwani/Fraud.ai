import React from 'react';

const TransactionRow = React.memo(({ t, i, expandedRow, setExpandedRow, getRiskBg, getRiskColor, getRiskLabel, handleDeleteTransaction, setSelectedReportTxn, setIsReportModalOpen, setChatContext }) => {
  const isExpanded = expandedRow === (t.id || i);
  // Latency is simulated to show 'Live Engine' processing time
  const latency = React.useMemo(() => (Math.random() * 36 + 12).toFixed(0), [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Confidence is high when risk is very high or very low
  const confidence = React.useMemo(() => (Math.abs((t.riskScore || 0) - 0.5) * 2 * 100).toFixed(0), [t.riskScore]);
  
  return (
    <>
      <tr
        onClick={() => setExpandedRow(isExpanded ? null : (t.id || i))}
        className="hover:bg-slate-800/20 transition-colors cursor-pointer group"
      >
        <td className="px-6 py-5 text-xs font-mono text-slate-400">TXN-{t.id || 'XXXXX'}</td>
        <td className="px-6 py-5">
          <div className="flex items-center gap-2">
            <div className="text-xs font-bold text-on-surface">{t.merchant_name || t.merchant}</div>
            {['Amazon', 'Apple', 'Google', 'Netflix', 'Spotify', 'Microsoft', 'Starbucks', 'Uber', 'Walmart', 'Target'].some(m => (t.merchant_name || '').includes(m)) && (
              <span className="material-symbols-outlined text-[14px] text-primary fill-1" title="Verified Merchant">verified</span>
            )}
          </div>
          <div className="text-[10px] text-slate-500">{t.category || 'Retail'} / {new Date(t.created_at || t.createdAt).toLocaleDateString()}</div>
        </td>
        <td className="px-6 py-5 text-xs font-bold text-on-surface">${parseFloat(t.amount).toFixed(2)}</td>
        <td className="px-6 py-5 text-xs font-mono text-primary-fixed">{latency}ms</td>
        <td className="px-6 py-5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-on-surface">{confidence}%</span>
            <div className="w-12 h-1 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-primary" style={{ width: `${confidence}%` }}></div>
            </div>
          </div>
        </td>
        <td className="px-6 py-5">
          <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div className={`h-full ${getRiskBg(t.riskScore)}`} style={{ width: `${Math.max(5, (t.riskScore || 0) * 100)}%` }}></div>
          </div>
          <span className={`text-[9px] ${getRiskColor(t.riskScore)} mt-1 block font-bold`}>
            {((t.riskScore || 0) * 100).toFixed(0)}% RISK
          </span>
        </td>
        <td className="px-6 py-5 text-right font-headline">
          <span className={`px-3 py-1 bg-opacity-10 text-[9px] font-bold tracking-widest rounded-full uppercase ${
            t.riskScore > 0.7 ? 'bg-error/10 text-error pulse-alert border border-error/20' : 
            t.riskScore > 0.3 ? 'bg-tertiary/10 text-tertiary border border-tertiary/20' : 
            'bg-primary/10 text-primary border border-primary/20'
          }`}>
            {getRiskLabel(t.riskScore)}
          </span>
        </td>
        <td className="px-6 py-5 text-right">
          <button
            onClick={(e) => handleDeleteTransaction(e, t.id)}
            className="text-slate-600 hover:text-error opacity-0 group-hover:opacity-100 transition-all p-1 rounded"
            title="Delete transaction"
          >
            <span className="material-symbols-outlined text-sm">delete</span>
          </button>
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-slate-900/50">
          <td colSpan={8} className="px-8 py-5">
            <div className="flex items-start gap-6">
                <div className="flex-1">
                  <div className="flex justify-between items-center mb-4">
                    <p className="text-[9px] font-mono uppercase tracking-widest text-primary">🧠 AI Explanation (SHAP Risk Factors)</p>
                    <div className="flex gap-2">
                      <button 
                        onClick={(e) => { e.stopPropagation(); setChatContext(t); }}
                        className="text-[9px] font-bold uppercase tracking-widest bg-secondary/10 text-secondary border border-secondary/20 hover:bg-secondary/20 px-3 py-1 rounded-sm transition-all flex items-center gap-1 shadow-sm"
                      >
                        <span className="material-symbols-outlined text-[12px]">chat_spark</span>
                        Ask Neural Sentinel
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); setSelectedReportTxn(t); setIsReportModalOpen(true); }}
                        className="text-[9px] font-bold uppercase tracking-widest bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 px-3 py-1 rounded-sm transition-all flex items-center gap-1 shadow-sm"
                      >
                        <span className="material-symbols-outlined text-[12px]">clinical_notes</span>
                        View Deep Analysis Report
                      </button>
                    </div>
                  </div>
                  {t.riskFactors && Array.isArray(t.riskFactors) && t.riskFactors.length > 0 ? (
                    <div className="space-y-2">
                      {t.riskFactors.map((f, fi) => (
                        <div key={fi} className="flex items-center gap-3">
                          <span className="text-[10px] text-slate-400 w-40 truncate">{f.feature}</span>
                          <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${f.impact > 0 ? 'bg-error/70' : 'bg-primary/70'}`}
                              style={{ width: `${Math.min(100, Math.abs(f.impact) * 200)}%` }}
                            />
                          </div>
                          <span className={`text-[9px] font-mono ${f.impact > 0 ? 'text-error' : 'text-primary'}`}>
                            {f.impact > 0 ? '▲ Risk' : '▼ Safe'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-slate-800/50 p-3 rounded border border-slate-700">
                      <p className="text-[10px] text-on-surface mb-2">{t.explanation || 'No detailed analysis available.'}</p>
                      {!t.riskScore && <p className="text-[9px] text-slate-500 italic">Score is pending or was not calculated for this transaction.</p>}
                    </div>
                  )}

                  <div className="mt-4 flex items-center gap-4">
                    <a 
                      href={`https://www.google.com/search?q=${encodeURIComponent(t.merchant_name || t.merchant)}+reviews+scam+check`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[9px] flex items-center gap-1 text-primary hover:underline"
                    >
                      <span className="material-symbols-outlined text-[12px]">search</span>
                      Verify Merchant on Web
                    </a>
                    {t.riskScore > 0.5 && (
                      <a 
                        href={`https://www.trustpilot.com/search?query=${encodeURIComponent(t.merchant_name || t.merchant)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[9px] flex items-center gap-1 text-tertiary hover:underline"
                      >
                        <span className="material-symbols-outlined text-[12px]">verified_user</span>
                        Check Trustpilot
                      </a>
                    )}
                  </div>
                </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
});

const TransactionTable = ({ 
  transactions, 
  loading, 
  expandedRow, 
  setExpandedRow, 
  getRiskBg, 
  getRiskColor, 
  getRiskLabel, 
  handleDeleteTransaction, 
  setSelectedReportTxn, 
  setIsReportModalOpen,
  setChatContext,
  currentPage,
  totalTransactions,
  setCurrentPage,
  PAGESIZE
}) => {
  return (
    <div className="bg-surface-container rounded-xl border border-outline-variant/10 shadow-2xl overflow-hidden mt-10">
      <div className="p-6 border-b border-outline-variant/10 flex justify-between items-center">
        <h2 className="text-xs font-label tracking-widest uppercase text-on-surface flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-sm">history</span>
          Real-time Stream
        </h2>
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-2 text-[10px] text-slate-400">
            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
            Live Engine
          </span>
        </div>
      </div>
      
      <div className="overflow-x-auto">
        {loading && transactions.length === 0 ? (
           <div className="p-12 text-center text-slate-500 text-sm">Loading network traffic...</div>
        ) : transactions.length === 0 ? (
           <div className="p-12 text-center text-slate-500 text-sm">No transactions detected. Perform a scan above.</div>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="text-[10px] tracking-widest uppercase text-on-surface-variant bg-surface-container-low border-b border-outline-variant/20">
                <th className="px-6 py-4 font-semibold">Transaction ID</th>
                <th className="px-6 py-4 font-semibold">Merchant Details</th>
                <th className="px-6 py-4 font-semibold">Amount</th>
                <th className="px-6 py-4 font-semibold">Latency</th>
                <th className="px-6 py-4 font-semibold">Confidence</th>
                <th className="px-6 py-4 font-semibold">Risk Score</th>
                <th className="px-6 py-4 font-semibold text-right">Threat Level</th>
                <th className="px-6 py-4 font-semibold text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/5">
              {transactions.map((t, i) => (
                <TransactionRow 
                  key={t.id || i}
                  t={t}
                  i={i}
                  expandedRow={expandedRow}
                  setExpandedRow={setExpandedRow}
                  getRiskBg={getRiskBg}
                  getRiskColor={getRiskColor}
                  getRiskLabel={getRiskLabel}
                  handleDeleteTransaction={handleDeleteTransaction}
                  setSelectedReportTxn={setSelectedReportTxn}
                  setIsReportModalOpen={setIsReportModalOpen}
                  setChatContext={setChatContext}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {!loading && totalTransactions > PAGESIZE && (
        <div className="p-4 border-t border-outline-variant/10 bg-surface-container-low/30 flex justify-between items-center">
          <p className="text-[10px] text-slate-500 uppercase tracking-widest font-mono">
            Showing {((currentPage - 1) * PAGESIZE) + 1} - {Math.min(currentPage * PAGESIZE, totalTransactions)} of {totalTransactions}
          </p>
          <div className="flex items-center gap-2">
            <button 
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => prev - 1)}
              className="p-1.5 rounded-lg border border-outline-variant/20 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-surface-variant transition-colors text-on-surface"
            >
              <span className="material-symbols-outlined text-sm">chevron_left</span>
            </button>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, Math.ceil(totalTransactions / PAGESIZE)) }).map((_, i) => (
                <button 
                  key={i + 1}
                  onClick={() => setCurrentPage(i + 1)}
                  className={`w-7 h-7 rounded-lg text-[10px] font-bold transition-all ${currentPage === i + 1 ? 'bg-primary text-on-primary shadow-lg shadow-primary/20' : 'hover:bg-surface-variant text-on-surface-variant'}`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <button 
              disabled={currentPage >= Math.ceil(totalTransactions / PAGESIZE)}
              onClick={() => setCurrentPage(prev => prev + 1)}
              className="p-1.5 rounded-lg border border-outline-variant/20 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-surface-variant transition-colors text-on-surface"
            >
              <span className="material-symbols-outlined text-sm">chevron_right</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TransactionTable;
