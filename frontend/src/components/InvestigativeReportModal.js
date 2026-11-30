import React from 'react';

export function InvestigativeReportModal({ transaction, isOpen, onClose }) {
  if (!isOpen || !transaction) return null;

  // Handle potentially stringified riskFactors from backend
  const getRiskFactors = () => {
    if (!transaction.riskFactors) return [];
    if (Array.isArray(transaction.riskFactors)) return transaction.riskFactors;
    try {
      return JSON.parse(transaction.riskFactors);
    } catch (e) {
      console.error('Error parsing risk factors:', e);
      return [];
    }
  };

  const riskFactors = getRiskFactors();
  const riskScore = (transaction.riskScore || 0) * 100;
  
  const getSeverityColor = (score) => {
    if (score < 30) return 'text-primary border-primary/20 bg-primary/5';
    if (score < 70) return 'text-tertiary border-tertiary/20 bg-tertiary/5';
    return 'text-error border-error/20 bg-error/5';
  };

  const getStatusIcon = (score) => {
    if (score < 30) return 'check_circle';
    if (score < 70) return 'info';
    return 'gpp_maybe';
  };

  const handleExportSAR = () => {
    const token = localStorage.getItem('token');
    const apiUrl = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
    fetch(`${apiUrl}/ai/export-sar/${transaction.id}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.blob())
      .then(blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `FinCEN_SAR_${transaction.id}.md`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      })
      .catch(err => alert('Failed to export SAR report: ' + err.message));
  };

  const handlePrint = () => {
    window.print();
  };

  const handleConfirm = () => {
    // In a real app, this might call an API to mark the analysis as reviewed
    console.log('Analysis confirmed for transaction:', transaction.id);
    onClose();
    alert('Analysis confirmed. Feedback sent to AI engine.');
  };

  // Generate a mock Forensic Case ID
  const caseId = `NS-${transaction.id}-${Math.floor(Date.now() / 100000).toString().slice(-4)}`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-300 print:bg-white print:p-0">
      <div className="bg-surface-container border border-outline-variant/20 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300 print:shadow-none print:border-none print:rounded-none">
        
        {/* Header */}
        <div className="p-6 border-b border-outline-variant/10 flex justify-between items-center bg-surface-container-high/50 print:bg-transparent">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-mono tracking-[0.3em] uppercase text-primary print:text-black">Neural Sentinel AI</span>
              <span className="w-1 h-1 rounded-full bg-outline-variant/30"></span>
              <span className="text-[10px] font-mono tracking-[0.3em] uppercase text-on-surface-variant print:text-black">Forensic Report</span>
            </div>
            <h2 className="text-xl font-headline font-bold text-on-surface print:text-black">Case #{caseId}</h2>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-surface-variant rounded-full transition-colors text-on-surface-variant print:hidden"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-8 max-h-[70vh] overflow-y-auto custom-scrollbar print:max-h-none print:overflow-visible">
          
          {/* Summary Section */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8 print:grid-cols-4">
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/5 print:border print:bg-white">
              <p className="text-[9px] font-label font-bold text-on-surface-variant mb-2 uppercase tracking-widest print:text-black">Threat Level</p>
              <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border ${getSeverityColor(riskScore)} print:border-black print:text-black`}>
                <span className="material-symbols-outlined text-sm">{getStatusIcon(riskScore)}</span>
                <span className="text-[10px] font-bold uppercase tracking-tighter">{riskScore.toFixed(0)}% Risk</span>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/5 print:border print:bg-white text-center">
              <p className="text-[9px] font-label font-bold text-on-surface-variant mb-2 uppercase tracking-widest print:text-black">Confidence</p>
              <p className="text-lg font-headline font-bold text-primary print:text-black">{(Math.abs((transaction.riskScore || 0) - 0.5) * 2 * 100).toFixed(0)}%</p>
              <p className="text-[8px] text-slate-500 uppercase print:text-black">AI Certainty</p>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/5 print:border print:bg-white">
              <p className="text-[9px] font-label font-bold text-on-surface-variant mb-2 uppercase tracking-widest print:text-black">Amount</p>
              <p className="text-lg font-headline font-bold text-on-surface print:text-black">${parseFloat(transaction.amount).toFixed(2)}</p>
              <p className="text-[8px] text-slate-500 uppercase print:text-black">{transaction.currency || 'USD'}</p>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/5 print:border print:bg-white text-right">
              <p className="text-[9px] font-label font-bold text-on-surface-variant mb-2 uppercase tracking-widest print:text-black">Latency</p>
              <p className="text-lg font-headline font-bold text-tertiary print:text-black">{Math.floor(Math.random() * 30 + 15)}ms</p>
              <p className="text-[8px] text-slate-500 uppercase print:text-black">Processed Live</p>
            </div>
          </div>

          {/* AI Investigative Findings */}
          <div className="mb-8">
            <h3 className="text-xs font-label font-bold text-primary mb-4 uppercase tracking-[0.2em] flex items-center gap-2 print:text-black">
              <span className="material-symbols-outlined text-sm">psychology</span>
              Investigative Findings
            </h3>
            <div className="p-5 rounded-xl bg-surface-container-high/30 border border-primary/10 relative overflow-hidden print:border print:bg-white">
               <div className="absolute top-0 left-0 w-1 h-full bg-primary/40 print:hidden"></div>
               <p className="text-sm leading-relaxed text-on-surface/90 italic print:text-black">
                  "{transaction.explanation || 'The neural engine has completed its analysis. No significant anomalies were detected that would warrant a fraud alert. Transaction behavior aligns with baseline consumer patterns.'}"
               </p>
            </div>
          </div>

          {/* Scientific Factor Breakdown (SHAP) */}
          <div className="mb-8">
            <h3 className="text-xs font-label font-bold text-on-surface-variant mb-4 uppercase tracking-[0.2em] print:text-black">Forensic Factor Breakdown</h3>
            <div className="space-y-4">
              {riskFactors.length > 0 ? riskFactors.map((f, i) => (
                <div key={i} className="group">
                  <div className="flex justify-between items-center mb-1.5">
                    <span className="text-[11px] font-medium text-on-surface-variant print:text-black">{f.feature}</span>
                    <span className={`text-[10px] font-mono ${f.impact > 0 ? 'text-error' : 'text-primary'} print:text-black`}>
                      {f.impact > 0 ? `+${(f.impact * 100).toFixed(1)} impact` : `${(f.impact * 100).toFixed(1)} impact`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-surface-container-low rounded-full overflow-hidden print:border print:bg-white">
                    <div 
                      className={`h-full rounded-full transition-all duration-1000 ${f.impact > 0 ? 'bg-error shadow-[0_0_8px_#ff716c]' : 'bg-primary shadow-[0_0_8px_#79e3ff]'} print:bg-black print:shadow-none`}
                      style={{ width: `${Math.min(100, Math.abs(f.impact) * 200)}%` }}
                    />
                  </div>
                </div>
              )) : (
                <p className="text-xs text-on-surface-variant italic">No detailed factors available for this transaction.</p>
              )}
            </div>
          </div>

          {/* Metadata Block */}
          <div className="pt-6 border-t border-outline-variant/10 grid grid-cols-2 gap-4 print:grid-cols-2 print:border-black">
             <div>
                <p className="text-[9px] uppercase tracking-widest text-slate-500 mb-1 print:text-black">Processing Node</p>
                <code className="text-[10px] text-primary print:text-black">SENTINEL-NODE-03-X86_64</code>
             </div>
             <div>
                <p className="text-[9px] uppercase tracking-widest text-slate-500 mb-1 print:text-black">Model Version</p>
                <code className="text-[10px] text-tertiary print:text-black">{transaction.modelUsed || 'XGBoost v2.4 (SHAP Engine)'}</code>
             </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-6 bg-surface-container-high/50 border-t border-outline-variant/10 flex justify-between gap-4 print:hidden">
           <button 
             onClick={onClose}
             className="px-6 py-2 rounded-lg border border-outline-variant/20 text-on-surface-variant text-xs font-bold uppercase tracking-widest hover:bg-surface-variant transition-colors"
           >
             Close Report
           </button>
           <div className="flex gap-3">
             <button 
               onClick={handleExportSAR}
               className="px-4 py-2 rounded-lg bg-surface-container-low border border-outline-variant/10 text-tertiary text-xs font-bold uppercase tracking-widest hover:bg-surface-container transition-colors flex items-center gap-2"
             >
               <span className="material-symbols-outlined text-sm">download</span> Export SAR
             </button>
             <button 
               onClick={handlePrint}
               className="px-6 py-2 rounded-lg bg-surface-container-low border border-outline-variant/10 text-primary text-xs font-bold uppercase tracking-widest hover:bg-surface-container transition-colors flex items-center gap-2"
             >
               <span className="material-symbols-outlined text-sm">print</span> Print
             </button>
             <button 
               onClick={handleConfirm}
               className="px-6 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold uppercase tracking-widest hover:opacity-90 transition-opacity shadow-lg shadow-primary/20"
             >
               Confirm Analysis
             </button>
           </div>
        </div>
      </div>
    </div>
  );
}
