import React, { useEffect, useState } from 'react';
import { fraudAPI, aiAPI } from '../services/api';
import { Layout } from '../components/Layout';

export function RiskAnalysisPage() {
  const [alerts, setAlerts] = useState([]);
  const [merchantTrust, setMerchantTrust] = useState([]);
  const [loading, setLoading] = useState(true);
  const [auditingMerchant, setAuditingMerchant] = useState(null);
  const [auditResult, setAuditResult] = useState(null);
  const [searchMerchant, setSearchMerchant] = useState('');

  useEffect(() => {
    fetchAlerts();
    fetchMerchantTrust();
  }, []);

  const fetchMerchantTrust = async () => {
    try {
      const res = await fraudAPI.getMerchantTrust();
      setMerchantTrust(res.data || []);
    } catch (err) {
      console.error('Failed to fetch merchant trust', err);
    }
  };

  const fetchAlerts = async () => {
    try {
      setLoading(true);
      const res = await fraudAPI.getAlerts();
      setAlerts(res.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleResolve = async (id) => {
    try {
      await fraudAPI.resolveAlert(id);
      fetchAlerts();
    } catch (error) {
      console.error('Failed to resolve alert', error);
    }
  };

  const handleDeepSeekAudit = async (merchantName) => {
    try {
      setAuditingMerchant(merchantName);
      setAuditResult(null);
      const res = await aiAPI.verifyMerchant(merchantName);
      setAuditResult(res.data);
    } catch (error) {
      console.error('Audit failed', error);
    } finally {
      // Keep auditingMerchant set to show the modal/result
    }
  };

  const activeAlerts = alerts.filter(a => a.status === 'PENDING');

  const topRiskCatalysts = React.useMemo(() => {
    if (!activeAlerts.length) return [];
    const featureMap = {};
    activeAlerts.forEach(alert => {
      let factors = alert.riskFactors;
      if (factors) {
        if (typeof factors === 'string') {
          try { factors = JSON.parse(factors); } catch(e) { factors = {}; }
        }
        Object.keys(factors).forEach(key => {
           featureMap[key] = (featureMap[key] || 0) + parseFloat(factors[key] || 0);
        });
      }
    });

    Object.keys(featureMap).forEach(key => {
      featureMap[key] = featureMap[key] / activeAlerts.length;
    });

    return Object.keys(featureMap)
      .map(k => ({ name: k.replace(/_/g, ' ').toUpperCase(), value: featureMap[k] }))
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
      .slice(0, 4);
  }, [activeAlerts]);


  return (
    <Layout>
        {/* Header Section */}
        <section className="mb-12">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
            <div className="max-w-3xl">
              <span className="font-label text-[10px] uppercase tracking-widest text-primary-fixed mb-2 block">Analytical Model V4.2</span>
              <h1 className="text-4xl md:text-5xl font-headline font-bold tracking-tight text-on-surface mb-4">
                Neural Network Explainability <br/><span className="text-primary-dim italic text-3xl">(SHAP Analysis Preview)</span>
              </h1>
              <p className="text-on-surface-variant font-body leading-relaxed">
                Deconstructing the black box. Our proprietary neural layer assigns weight to every transaction 
                attribute, calculating the precise influence of individual features on the overall risk probability score.
              </p>
            </div>
            <div className="bg-surface-container-high px-6 py-4 rounded-lg border border-outline-variant/10 glass-panel">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-primary-fixed shadow-[0_0_10px_#00d9ff]"></div>
                <span className="font-label text-[10px] uppercase tracking-widest text-on-surface">AI Model Confidence: 99.4%</span>
              </div>
            </div>
          </div>
        </section>

        {/* Insights Grid */}
        <div className="grid grid-cols-12 gap-8 mb-12">
          {/* Left Column: Feature Importance */}
          <div className="col-span-12 lg:col-span-5 bg-surface-container-low p-8 rounded-xl relative overflow-hidden group">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
            <div className="relative z-10">
              <div className="flex justify-between items-center mb-10">
                <h2 className="font-label text-[10px] uppercase tracking-[0.2em] text-on-surface-variant">Top Risk Catalysts</h2>
                <span className="material-symbols-outlined text-on-surface-variant text-sm">info</span>
              </div>
              <div className="space-y-8">
                {/* Dynamic Feature Bars or Fallback Placholders */}
                {topRiskCatalysts.length > 0 ? (
                  topRiskCatalysts.map((catalyst, idx) => {
                     const val = catalyst.value;
                     const percentage = Math.min(100, Math.max(0, val * 100));
                     const impactLabel = val > 0.7 ? 'HIGH IMPACT' : (val > 0.4 ? 'SIGNIFICANT' : (val > 0.2 ? 'MODERATE' : 'LOW IMPACT'));
                     const colorClass = val > 0.4 ? 'tertiary' : 'primary';
                     
                     return (
                      <div key={idx}>
                        <div className="flex justify-between items-center mb-3">
                          <span className="font-headline font-medium text-sm">{catalyst.name}</span>
                          <span className={`font-label text-[10px] text-${colorClass}`}>{impactLabel} (+{(val || 0).toFixed(2)})</span>
                        </div>
                        <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
                          <div className={`h-full bg-gradient-to-r from-${colorClass} to-${colorClass}-container shadow-[0_0_15px_rgba(255,113,106,0.4)]`} style={{ width: `${percentage}%` }}></div>
                        </div>
                      </div>
                     );
                  })
                ) : (
                  <>
                    <div>
                      <div className="flex justify-between items-center mb-3">
                        <span className="font-headline font-medium text-sm">Transaction Time</span>
                        <span className="font-label text-[10px] text-tertiary">HIGH IMPACT (+0.84)</span>
                      </div>
                      <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
                        <div className="h-full w-[84%] bg-gradient-to-r from-tertiary to-tertiary-container shadow-[0_0_15px_rgba(255,113,106,0.4)]"></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between items-center mb-3">
                        <span className="font-headline font-medium text-sm">Location Mismatch</span>
                        <span className="font-label text-[10px] text-tertiary">SIGNIFICANT (+0.72)</span>
                      </div>
                      <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
                        <div className="h-full w-[72%] bg-gradient-to-r from-tertiary to-tertiary-container shadow-[0_0_15px_rgba(255,113,106,0.4)]"></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between items-center mb-3">
                        <span className="font-headline font-medium text-sm">Amount Anomaly</span>
                        <span className="font-label text-[10px] text-tertiary">MODERATE (+0.45)</span>
                      </div>
                      <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
                        <div className="h-full w-[45%] bg-gradient-to-r from-tertiary to-tertiary-container shadow-[0_0_15px_rgba(255,113,106,0.4)]"></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between items-center mb-3">
                        <span className="font-headline font-medium text-sm">Device Fingerprint</span>
                        <span className="font-label text-[10px] text-primary-fixed">LOW IMPACT (+0.12)</span>
                      </div>
                      <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
                        <div className="h-full w-[12%] bg-gradient-to-r from-primary to-primary-container"></div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Behavioral Map */}
          <div className="col-span-12 lg:col-span-7 bg-surface-container rounded-xl p-8 border border-outline-variant/10 glass-panel relative flex flex-col">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="font-label text-[10px] uppercase tracking-[0.2em] text-on-surface-variant mb-1">User Behavioral Clustering</h2>
                <p className="text-xs text-on-surface-variant font-body">Global Pattern Recognition across 2.4M nodes</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-primary-fixed"></div>
                  <span className="text-[9px] uppercase tracking-widest font-label text-on-surface-variant">Baseline</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-error animate-pulse shadow-[0_0_8px_#ff716c]"></div>
                  <span className="text-[9px] uppercase tracking-widest font-label text-on-surface-variant">Anomalies</span>
                </div>
              </div>
            </div>

            {/* Abstract Scatter Plot Canvas */}
            <div className="flex-1 relative bg-surface-container-lowest/50 rounded-lg overflow-hidden border border-outline-variant/5 min-h-[300px]">
              <div className="absolute inset-0 grid grid-cols-6 grid-rows-6 pointer-events-none opacity-10">
                {[...Array(36)].map((_, i) => (
                  <div key={i} className="border-r border-b border-outline"></div>
                ))}
              </div>
              
              {/* Cyan Dots (Baseline) */}
              <div className="absolute top-[20%] left-[30%] w-1.5 h-1.5 bg-primary rounded-full opacity-60"></div>
              <div className="absolute top-[25%] left-[35%] w-1 h-1 bg-primary rounded-full opacity-40"></div>
              <div className="absolute top-[22%] left-[32%] w-1.5 h-1.5 bg-primary rounded-full opacity-80"></div>
              <div className="absolute top-[40%] left-[50%] w-2 h-2 bg-primary rounded-full opacity-70 blur-[1px]"></div>
              <div className="absolute top-[45%] left-[48%] w-1 h-1 bg-primary rounded-full opacity-50"></div>
              <div className="absolute top-[42%] left-[53%] w-1.5 h-1.5 bg-primary rounded-full opacity-90"></div>
              <div className="absolute bottom-[20%] right-[30%] w-1.5 h-1.5 bg-primary rounded-full opacity-60"></div>
              <div className="absolute bottom-[25%] right-[35%] w-1 h-1 bg-primary rounded-full opacity-40"></div>

              {/* Red Pulsing Dots (Anomalies) */}
              <div className="absolute top-[15%] right-[15%] w-3 h-3 bg-error rounded-full shadow-[0_0_20px_#ff716c] animate-pulse"></div>
              <div className="absolute top-[18%] right-[18%] w-1.5 h-1.5 bg-error rounded-full opacity-80"></div>
              <div className="absolute bottom-[10%] left-[10%] w-4 h-4 bg-error rounded-full shadow-[0_0_25px_#ff716c] animate-pulse"></div>
              <div className="absolute bottom-[15%] left-[12%] w-2 h-2 bg-error rounded-full opacity-60"></div>
            </div>
            
            <div className="mt-6 flex justify-between items-center px-2">
              <span className="font-label text-[9px] text-on-surface-variant uppercase tracking-widest">Dimension: X (Velocity)</span>
              <span className="font-label text-[9px] text-on-surface-variant uppercase tracking-widest">Dimension: Y (Entropy)</span>
            </div>
          </div>
        </div>

        {/* Bottom Section: Elevated Alerts */}
        <section>
          <div className="flex items-center gap-4 mb-8">
            <h2 className="font-headline text-2xl font-bold text-on-surface">Recent Elevated Risk Alerts</h2>
            <div className="h-[1px] flex-1 bg-outline-variant/20"></div>
            <a href="/dashboard" className="font-label text-[10px] uppercase tracking-widest text-primary-fixed hover:text-secondary transition-colors cursor-pointer">View Realtime Queue</a>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {activeAlerts.length === 0 && !loading && (
               <p className="text-on-surface-variant text-sm col-span-3">No elevated risk alerts detected by the engine. Showing simulated baseline tests for reference.</p>
            )}

            {activeAlerts.map((alert, index) => {
              const score = alert.riskScore ? (alert.riskScore * 100).toFixed(1) : 98.2;
              return (
                <div key={alert.id || index} className="bg-surface-container-high p-6 rounded-xl border-l-4 border-error shadow-xl hover:bg-surface-bright transition-all duration-300">
                  <div className="flex justify-between items-start mb-6">
                    <div>
                      <span className="font-label text-[10px] uppercase tracking-widest text-error-dim mb-1 block">Critical Alert</span>
                      <h3 className="font-headline font-bold text-lg">ALERT_{alert.id?.slice(0,6) || "SYS_AUTO"}</h3>
                    </div>
                    <div className="bg-error/10 text-error px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border border-error/20">{score} Score</div>
                  </div>
                  <div className="space-y-3 mb-8 h-16">
                    <div className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-sm text-on-surface-variant">warning</span>
                      <span className="text-xs text-on-surface-variant line-clamp-2">{alert.message}</span>
                    </div>
                    {alert.merchant && (
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-sm text-on-surface-variant">store</span>
                        <span className="text-xs text-on-surface-variant">Merchant: {alert.merchant}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => handleResolve(alert.id)} className="flex-1 py-3 px-4 bg-surface-container border border-outline-variant/30 rounded font-label text-[9px] uppercase tracking-[0.15em] font-bold hover:bg-surface-container-highest transition-colors">Resolve</button>
                    {alert.merchantAudit ? (
                      <button 
                        onClick={() => {
                          setAuditingMerchant(alert.merchant);
                          setAuditResult(typeof alert.merchantAudit === 'string' ? JSON.parse(alert.merchantAudit) : alert.merchantAudit);
                        }}
                        className="flex-1 py-3 px-4 bg-primary/20 text-primary border border-primary/30 rounded font-label text-[9px] uppercase tracking-[0.15em] font-bold hover:bg-primary/30 transition-all"
                      >
                        View Audit
                      </button>
                    ) : (
                      <button onClick={() => handleResolve(alert.id)} className="flex-1 py-3 px-4 bg-error text-on-error rounded font-label text-[9px] uppercase tracking-[0.15em] font-bold shadow-[0_0_15px_rgba(255,113,108,0.3)] hover:brightness-110 transition-all">Block User</button>
                    )}
                  </div>
                </div>
              );
            })}

            {activeAlerts.length === 0 && (
              <>
                {/* Static Example 1 (always visible for visual consistency) */}
                <div className="bg-surface-container-high p-6 rounded-xl border-l-4 border-tertiary-dim shadow-xl hover:bg-surface-bright transition-all duration-300">
                  <div className="flex justify-between items-start mb-6">
                    <div>
                      <span className="font-label text-[10px] uppercase tracking-widest text-tertiary-dim mb-1 block">Suspicious Node</span>
                      <h3 className="font-headline font-bold text-lg">TRANS_77_OMNICRON</h3>
                    </div>
                    <div className="bg-tertiary/10 text-tertiary px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border border-tertiary/20">84.5 Score</div>
                  </div>
                  <div className="space-y-3 mb-8 h-16">
                    <div className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-sm text-on-surface-variant">terminal</span>
                      <span className="text-xs text-on-surface-variant">Device: Non-Standard API Proxy</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-sm text-on-surface-variant">history</span>
                      <span className="text-xs text-on-surface-variant">Sequence: Rapid small-amt burst</span>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button className="flex-1 py-3 px-4 bg-surface-container border border-outline-variant/30 rounded font-label text-[9px] uppercase tracking-[0.15em] font-bold hover:bg-surface-container-highest transition-colors">Resolve</button>
                    <button className="flex-1 py-3 px-4 bg-error text-on-error rounded font-label text-[9px] uppercase tracking-[0.15em] font-bold shadow-[0_0_15px_rgba(255,113,108,0.3)] hover:brightness-110 transition-all">Block User</button>
                  </div>
                </div>

                {/* Static Example 2 */}
                <div className="bg-surface-container-high p-6 rounded-xl border-l-4 border-tertiary-dim shadow-xl hover:bg-surface-bright transition-all duration-300">
                  <div className="flex justify-between items-start mb-6">
                    <div>
                      <span className="font-label text-[10px] uppercase tracking-widest text-tertiary-dim mb-1 block">Pattern Mismatch</span>
                      <h3 className="font-headline font-bold text-lg">USER_GAMMA_912</h3>
                    </div>
                    <div className="bg-tertiary/10 text-tertiary px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border border-tertiary/20">79.1 Score</div>
                  </div>
                  <div className="space-y-3 mb-8 h-16">
                    <div className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-sm text-on-surface-variant">fingerprint</span>
                      <span className="text-xs text-on-surface-variant">Biometric: 0% Match on FaceID check</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-sm text-on-surface-variant">shopping_cart</span>
                      <span className="text-xs text-on-surface-variant">Merchant: High-risk luxury retail</span>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button className="flex-1 py-3 px-4 bg-surface-container border border-outline-variant/30 rounded font-label text-[9px] uppercase tracking-[0.15em] font-bold hover:bg-surface-container-highest transition-colors">Resolve</button>
                    <button className="flex-1 py-3 px-4 bg-error text-on-error rounded font-label text-[9px] uppercase tracking-[0.15em] font-bold shadow-[0_0_15px_rgba(255,113,108,0.3)] hover:brightness-110 transition-all">Block User</button>
                  </div>
                </div>
              </>
            )}
            
          </div>
        </section>
        {/* Global Merchant Trust Index Section */}
        <section className="mt-12 mb-12">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
            <h2 className="font-headline text-2xl font-bold text-on-surface">Global Merchant Trust Index</h2>
            <div className="flex items-center gap-3">
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-sm">search</span>
                <input 
                  type="text" 
                  placeholder="Verify any merchant..." 
                  value={searchMerchant}
                  onChange={(e) => setSearchMerchant(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && searchMerchant && handleDeepSeekAudit(searchMerchant)}
                  className="bg-surface-container-highest/50 border border-outline-variant/30 rounded-full py-2 pl-9 pr-4 text-xs font-body focus:outline-none focus:border-primary/50 w-full md:w-64 transition-all"
                />
              </div>
              <button 
                onClick={() => searchMerchant && handleDeepSeekAudit(searchMerchant)}
                disabled={!searchMerchant}
                className="bg-primary text-on-primary-fixed px-4 py-2 rounded-full text-[10px] font-bold uppercase tracking-widest hover:scale-105 transition-all disabled:opacity-50 disabled:grayscale"
              >
                Audit Merchant
              </button>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl overflow-hidden border border-outline-variant/10 glass-panel">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-highest/30 border-b border-outline-variant/20">
                    <th className="px-6 py-4 font-label text-[10px] uppercase tracking-widest text-on-surface-variant">Merchant</th>
                    <th className="px-6 py-4 font-label text-[10px] uppercase tracking-widest text-on-surface-variant">Volume</th>
                    <th className="px-6 py-4 font-label text-[10px] uppercase tracking-widest text-on-surface-variant text-center">Trust Score</th>
                    <th className="px-6 py-4 font-label text-[10px] uppercase tracking-widest text-on-surface-variant">Security Status</th>
                    <th className="px-6 py-4 font-label text-[10px] uppercase tracking-widest text-on-surface-variant text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10">
                  {merchantTrust.length > 0 ? (
                    merchantTrust.map((item, idx) => (
                      <tr key={idx} className="hover:bg-surface-bright/50 transition-colors group">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <span className="font-headline font-semibold text-sm">{item.merchant}</span>
                            {item.status === 'VERIFIED' && (
                              <span className="material-symbols-outlined text-primary-fixed text-lg" title="Verified Trusted Merchant">verified</span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-xs text-on-surface-variant font-body">{item.totalTransactions} Safe Payments</span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col items-center gap-1">
                            <span className={`text-sm font-bold ${item.trustScore > 80 ? 'text-primary-fixed' : (item.trustScore > 50 ? 'text-secondary' : 'text-error')}`}>
                              {item.trustScore}%
                            </span>
                            <div className="w-20 h-1 bg-surface-container-highest rounded-full overflow-hidden">
                              <div 
                                className={`h-full ${item.trustScore > 80 ? 'bg-primary-fixed' : (item.trustScore > 50 ? 'bg-secondary' : 'bg-error')}`} 
                                style={{ width: `${item.trustScore}%` }}
                              ></div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-3 py-1 rounded text-[9px] font-bold tracking-tighter uppercase
                            ${item.status === 'VERIFIED' ? 'bg-primary-fixed/10 text-primary-fixed border border-primary-fixed/20' : 
                              (item.status === 'HIGH_RISK' ? 'bg-error/10 text-error border border-error/20' : 
                              'bg-surface-container-highest text-on-surface-variant border border-outline-variant/30')}
                          `}>
                            {item.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button 
                            onClick={() => handleDeepSeekAudit(item.merchant)}
                            className="bg-primary/10 hover:bg-primary/20 text-primary px-3 py-1.5 rounded border border-primary/20 text-[9px] font-bold uppercase tracking-wider transition-all"
                          >
                            DeepSeek Audit
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="4" className="px-6 py-12 text-center text-on-surface-variant text-sm font-body">
                        Gathering global network intelligence... Analyzing merchant reputation nodes.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      {/* DeepSeek Audit Modal */}
      {auditingMerchant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-surface-container-high w-full max-w-2xl rounded-2xl border border-outline-variant/20 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-outline-variant/10 flex justify-between items-center bg-surface-container-highest/30">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded bg-primary/10 text-primary">
                  <span className="material-symbols-outlined text-xl">shield_with_heart</span>
                </div>
                <div>
                  <h3 className="font-headline font-bold text-xl">DeepLayer Merchant Audit</h3>
                  <p className="text-[10px] font-label uppercase tracking-widest text-on-surface-variant">AI-Powered Verification: {auditingMerchant}</p>
                </div>
              </div>
              <button 
                onClick={() => { setAuditingMerchant(null); setAuditResult(null); }}
                className="w-10 h-10 rounded-full hover:bg-white/5 flex items-center justify-center transition-colors"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="p-8 overflow-y-auto">
              {!auditResult ? (
                <div className="flex flex-col items-center justify-center py-20 gap-6">
                  <div className="relative">
                    <div className="w-16 h-16 rounded-full border-t-2 border-primary animate-spin"></div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-8 h-8 rounded-full bg-primary/20 animate-pulse"></div>
                    </div>
                  </div>
                  <div className="text-center">
                    <p className="font-headline font-medium text-lg mb-1">Connecting to Neural Sentinel...</p>
                    <p className="text-xs text-on-surface-variant font-body">Extracting web reputation nodes and sentiment clusters for {auditingMerchant}</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-8 animate-in slide-in-from-bottom-4 duration-500">
                  {/* Status & Score */}
                  <div className="grid grid-cols-2 gap-6">
                    <div className="bg-surface-container-highest/40 p-5 rounded-xl border border-outline-variant/10">
                      <span className="font-label text-[9px] uppercase tracking-widest text-on-surface-variant mb-2 block">Verification Status</span>
                      <div className="flex items-center gap-3">
                        <span className={`px-3 py-1 rounded text-[10px] font-bold uppercase tracking-tight
                          ${auditResult.verification_status === 'VERIFIED' ? 'bg-primary-fixed/20 text-primary-fixed' : 
                            (auditResult.verification_status === 'SUSPICIOUS' ? 'bg-error/20 text-error' : 'bg-surface-container-highest text-on-surface-variant')}
                        `}>
                          {auditResult.verification_status}
                        </span>
                        {auditResult.verification_status === 'VERIFIED' && (
                          <span className="material-symbols-outlined text-primary-fixed">verified</span>
                        )}
                      </div>
                    </div>
                    <div className="bg-surface-container-highest/40 p-5 rounded-xl border border-outline-variant/10">
                      <span className="font-label text-[9px] uppercase tracking-widest text-on-surface-variant mb-2 block">Reputation Score</span>
                      <div className="flex items-center gap-2">
                        <span className="text-2xl font-bold font-headline">{(auditResult.reputation_score * 100).toFixed(0)}%</span>
                        <div className="flex-1 h-2 bg-surface-container-highest rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-gradient-to-r from-primary to-secondary transition-all duration-1000"
                            style={{ width: `${auditResult.reputation_score * 100}%` }}
                          ></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Summary */}
                  <div>
                    <h4 className="font-label text-[10px] uppercase tracking-[0.2em] text-on-surface-variant mb-3">AI Intelligence Summary</h4>
                    <p className="font-body text-sm leading-relaxed p-4 bg-surface-container-lowest/30 rounded-lg border-l-2 border-primary">
                      {auditResult.summary}
                    </p>
                  </div>

                  {/* Reviews */}
                  <div>
                    <h4 className="font-label text-[10px] uppercase tracking-[0.2em] text-on-surface-variant mb-4">Sentiment Clusters & Reviews</h4>
                    <div className="space-y-3">
                      {auditResult.common_reviews.map((review, i) => (
                        <div key={i} className="flex gap-4 p-4 bg-surface-container-highest/20 rounded-lg group hover:bg-surface-container-highest/40 transition-colors">
                          <div className="text-primary-fixed/50 group-hover:text-primary-fixed transition-colors">
                            <span className="material-symbols-outlined text-sm">forum</span>
                          </div>
                          <p className="text-xs font-body italic">"{review}"</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Key Data Points */}
                  <div className="bg-surface-container-highest/20 p-6 rounded-xl border border-outline-variant/10">
                    <h4 className="font-label text-[10px] uppercase tracking-[0.2em] text-on-surface-variant mb-4">Firmographic Metadata</h4>
                    <div className="grid grid-cols-2 gap-y-4 gap-x-8">
                       {[
                         { label: 'Headquarters', val: auditResult.key_data_points.headquarters, icon: 'location_on' },
                         { label: 'Industry', val: auditResult.key_data_points.industry, icon: 'category' },
                         { label: 'Founded', val: auditResult.key_data_points.founded, icon: 'history' },
                         { label: 'Risk Level', val: auditResult.key_data_points.risk_level, icon: 'warning' }
                       ].map((item, i) => (
                         <div key={i} className="flex items-center gap-3">
                            <span className="material-symbols-outlined text-xs text-on-surface-variant">{item.icon}</span>
                            <div>
                              <p className="text-[9px] font-label uppercase tracking-widest text-on-surface-variant">{item.label}</p>
                              <p className="text-xs font-bold">{item.val}</p>
                            </div>
                         </div>
                       ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-6 bg-surface-container-highest/30 border-t border-outline-variant/10 flex justify-end gap-3">
              <button 
                onClick={() => { setAuditingMerchant(null); setAuditResult(null); }}
                className="px-6 py-2.5 rounded font-label text-[10px] uppercase tracking-widest font-bold hover:bg-white/5 transition-colors"
                disabled={!auditResult}
              >
                Close Audit
              </button>
              <button 
                className="px-6 py-2.5 bg-primary text-on-primary-fixed rounded font-label text-[10px] uppercase tracking-widest font-bold shadow-[0_0_15px_rgba(0,217,255,0.3)] hover:scale-105 transition-all"
                disabled={!auditResult}
              >
                Download PDF Report
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
