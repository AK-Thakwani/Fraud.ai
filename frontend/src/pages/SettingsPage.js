import React, { useState } from 'react';
import { Layout } from '../components/Layout';

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState('rules');

  return (
    <Layout>
      <header className="mb-12 pt-4">
        <h1 className="text-4xl font-headline font-bold tracking-tight text-on-surface mb-2">
          Security <span className="text-primary italic">Rules</span>
        </h1>
        <div className="flex items-center gap-3">
          <div className="h-px w-12 bg-primary"></div>
          <p className="text-sm text-on-surface-variant font-label tracking-wide uppercase">
            Configure system parameters and detection thresholds
          </p>
          <p className="text-xs text-amber-300 mt-3">
            Demonstration UI only: these controls are not connected to backend configuration or live model switches.
          </p>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex gap-8 border-b border-border/50 mb-8 overflow-x-auto pb-px">
        <button
          onClick={() => setActiveTab('rules')}
          className={`pb-4 text-sm font-label uppercase tracking-widest whitespace-nowrap transition-colors ${
            activeTab === 'rules'
              ? 'text-primary border-b-2 border-primary font-bold'
              : 'text-on-surface-variant hover:text-on-surface hover:border-b-2 hover:border-on-surface'
          }`}
        >
          Detection Rules
        </button>
        <button
          onClick={() => setActiveTab('api')}
          className={`pb-4 text-sm font-label uppercase tracking-widest whitespace-nowrap transition-colors ${
            activeTab === 'api'
              ? 'text-primary border-b-2 border-primary font-bold'
              : 'text-on-surface-variant hover:text-on-surface hover:border-b-2 hover:border-on-surface'
          }`}
        >
          API & Integrations
        </button>
        <button
          onClick={() => setActiveTab('users')}
          className={`pb-4 text-sm font-label uppercase tracking-widest whitespace-nowrap transition-colors ${
            activeTab === 'users'
              ? 'text-primary border-b-2 border-primary font-bold'
              : 'text-on-surface-variant hover:text-on-surface hover:border-b-2 hover:border-on-surface'
          }`}
        >
          User Management
        </button>
      </div>

      {activeTab === 'rules' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-surface-container border border-border/50 rounded-xl p-6">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h3 className="font-headline font-bold text-lg text-on-surface">Base Risk Threshold</h3>
                  <p className="text-xs text-on-surface-variant mt-1">Transactions exceeding this score trigger manual review.</p>
                </div>
                <div className="bg-primary/20 text-primary font-mono text-xl px-4 py-2 rounded-lg font-bold">
                  85
                </div>
              </div>
              <input type="range" min="0" max="100" defaultValue="85" className="w-full accent-primary bg-background/50 h-2 rounded-full appearance-none outline-none" />
              <div className="flex justify-between mt-2 text-xs font-mono text-on-surface-variant">
                <span>0 (Lenient)</span>
                <span>100 (Strict)</span>
              </div>
            </div>

            <div className="bg-surface-container border border-border/50 rounded-xl p-6">
              <h3 className="font-headline font-bold text-lg text-on-surface mb-6">Active Security Models</h3>
              
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 bg-background/50 rounded-lg border border-border/30">
                  <div className="flex items-center gap-4">
                    <span className="material-symbols-outlined text-emerald-400">check_circle</span>
                    <div>
                      <h4 className="font-bold text-sm text-on-surface">XGBoost + Isolation Forest</h4>
                      <p className="text-xs text-on-surface-variant mt-0.5">Prototype scorer • validation pending</p>
                    </div>
                  </div>
                  <div className="relative inline-block w-10 mr-2 align-middle select-none transition duration-200 ease-in">
                    <input type="checkbox" name="toggle" id="toggle1" defaultChecked className="toggle-checkbox absolute block w-5 h-5 rounded-full bg-surface-container border-4 border-emerald-400 appearance-none cursor-pointer translate-x-5" />
                    <label htmlFor="toggle1" className="toggle-label block overflow-hidden h-5 rounded-full bg-emerald-400/20 cursor-pointer"></label>
                  </div>
                </div>

                <div className="flex items-center justify-between p-4 bg-background/50 rounded-lg border border-border/30">
                  <div className="flex items-center gap-4">
                    <span className="material-symbols-outlined text-emerald-400">check_circle</span>
                    <div>
                      <h4 className="font-bold text-sm text-on-surface">Mule / URL / Message Models</h4>
                      <p className="text-xs text-on-surface-variant mt-0.5">Prototype models • calibration pending</p>
                    </div>
                  </div>
                  <div className="relative inline-block w-10 mr-2 align-middle select-none transition duration-200 ease-in">
                    <input type="checkbox" name="toggle" id="toggle2" defaultChecked className="toggle-checkbox absolute block w-5 h-5 rounded-full bg-surface-container border-4 border-emerald-400 appearance-none cursor-pointer translate-x-5" />
                    <label htmlFor="toggle2" className="toggle-label block overflow-hidden h-5 rounded-full bg-emerald-400/20 cursor-pointer"></label>
                  </div>
                </div>

                <div className="flex items-center justify-between p-4 bg-background/50 rounded-lg border border-border/30">
                  <div className="flex items-center gap-4">
                    <span className="material-symbols-outlined text-on-surface-variant">power_settings_new</span>
                    <div>
                      <h4 className="font-bold text-sm text-on-surface">Deep Neural Net (Beta)</h4>
                      <p className="text-xs text-on-surface-variant mt-0.5">V0.9 • Experimental Pattern Matching</p>
                    </div>
                  </div>
                  <div className="relative inline-block w-10 mr-2 align-middle select-none transition duration-200 ease-in">
                    <input type="checkbox" name="toggle" id="toggle3" className="toggle-checkbox absolute block w-5 h-5 rounded-full bg-surface-container border-4 border-outline-variant appearance-none cursor-pointer" />
                    <label htmlFor="toggle3" className="toggle-label block overflow-hidden h-5 rounded-full bg-surface-container border border-outline-variant cursor-pointer"></label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-6">
             <div className="bg-primary/5 border border-primary/20 rounded-xl p-6 relative overflow-hidden group">
              <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 rounded-full blur-[40px] -mr-10 -mt-10 transition-transform group-hover:scale-150 duration-700"></div>
              <h3 className="font-headline font-bold text-lg text-primary mb-2 flex items-center gap-2">
                <span className="material-symbols-outlined">shield</span> AI Auto-Block
              </h3>
              <p className="text-sm text-on-surface-variant mb-6 relative z-10 leading-relaxed">
                No live auto-block policy is configured here. Prototype thresholds are uncalibrated score-index cutoffs, not probability guarantees.
              </p>
              <button className="w-full bg-primary/20 hover:bg-primary/30 text-primary border border-primary/50 py-3 rounded-lg text-sm font-bold tracking-wide transition-all border-dashed backdrop-blur-sm relative z-10">
                Configure Policy
              </button>
            </div>
            
            <button className="w-full bg-primary text-on-primary font-bold py-4 text-sm uppercase tracking-widest rounded-xl shadow-[0_0_20px_rgba(0,217,255,0.15)] hover:shadow-[0_0_30px_rgba(0,217,255,0.3)] transition-all">
              Save Configuration
            </button>
          </div>
        </div>
      )}
      
      {(activeTab === 'api' || activeTab === 'users') && (
        <div className="text-center py-24 bg-surface-container border border-border/50 rounded-xl border-dashed">
          <span className="material-symbols-outlined text-4xl text-on-surface-variant mb-4 opacity-50">construction</span>
          <h3 className="text-xl font-headline font-bold text-on-surface mb-2">Module Under Construction</h3>
          <p className="text-sm text-on-surface-variant max-w-sm mx-auto">This section is currently being developed by the engineering team and will be available in the next release.</p>
        </div>
      )}
    </Layout>
  );
}
