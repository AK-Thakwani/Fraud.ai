import React from 'react';

const NeuralAnalysisChart = React.memo(({ transactions }) => {
  const chartData = transactions.length > 0 
    ? [...transactions].reverse().slice(-10) 
    : [0.1, 0.2, 0.15, 0.3, 0.25, 0.4, 0.35, 0.5, 0.45, 0.6];

  return (
    <div className="bg-surface-container p-8 rounded-xl border border-outline-variant/10 shadow-2xl relative overflow-hidden group">
      <div className="absolute top-0 right-0 p-8 flex gap-4">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-primary animate-pulse"></div>
          <span className="text-[10px] tracking-widest uppercase text-slate-400">Total Vol</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-error animate-pulse"></div>
          <span className="text-[10px] tracking-widest uppercase text-slate-400">Fraud Hits</span>
        </div>
      </div>
      <h2 className="text-lg font-headline font-bold mb-8 uppercase tracking-widest text-on-surface flex items-center gap-2">
        <span className="material-symbols-outlined text-primary">query_stats</span>
        Neural Analysis Feed
      </h2>
      <div className="h-64 relative flex items-end justify-between gap-2 px-4 border-b border-outline-variant/5 pt-10">
        {chartData.map((t, i) => {
          const score = typeof t === 'object' ? (t.riskScore || 0) : t;
          const height = Math.max(10, score * 100);
          return (
            <div 
              key={t.id || i} 
              style={{ height: `${height}%` }} 
              className="w-full bg-gradient-to-t from-primary/20 to-primary/5 rounded-t-sm relative group/bar hover:from-primary/40 transition-all cursor-pointer"
            >
              <div className="absolute -top-1 left-0 right-0 h-[2px] bg-primary shadow-[0_0_10px_rgba(121,227,255,1)]"></div>
              {score > 0.7 && (
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-2 h-[15%] bg-error rounded-t-sm animate-pulse"></div>
              )}
              {/* Tooltip on hover */}
              <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-surface px-2 py-1 rounded text-[8px] opacity-0 group-hover/bar:opacity-100 transition-opacity whitespace-nowrap border border-outline-variant/20 z-10">
                {typeof t === 'object' ? `${t.merchant_name || t.merchant}: ${(score * 100).toFixed(0)}%` : 'Baseline'}
              </div>
            </div>
          );
        })}
        <div className="absolute bottom-[-24px] w-full flex justify-between text-[8px] tracking-[0.3em] text-slate-500 px-4">
          <span>D1</span><span>D2</span><span>D3</span><span>D4</span><span>D5</span><span>D6</span><span>D7</span><span>D8</span><span>D9</span><span>D10</span>
        </div>
      </div>
    </div>
  );
});

export default NeuralAnalysisChart;
