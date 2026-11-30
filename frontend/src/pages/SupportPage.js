import React, { useState } from 'react';
import { Layout } from '../components/Layout';

export function SupportPage() {
  const [query, setQuery] = useState('');

  return (
    <Layout>
        {/* Page Header */}
        <header className="mb-12 pt-4">
          <h1 className="text-4xl font-headline font-bold tracking-tight text-on-surface mb-2">
            Command Center <span className="text-primary italic">Support &amp; Documentation</span>
          </h1>
          <p className="text-on-surface-variant font-body max-w-2xl">Access advanced neural diagnostics, technical API references, and direct enterprise intervention channels.</p>
        </header>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-10">
          {/* Left Column: AI Security Co-Pilot */}
          <section className="col-span-1 xl:col-span-7 flex flex-col h-[700px] z-10">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-lg bg-surface-container-highest flex items-center justify-center border border-primary/20">
                  <span className="material-symbols-outlined text-primary text-3xl">smart_toy</span>
                </div>
                <div>
                  <h2 className="font-headline font-bold text-xl tracking-tight">AI Security Co-Pilot</h2>
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                    </span>
                    <span className="text-[10px] font-label uppercase tracking-widest text-primary/80">Neural Link Active</span>
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button className="p-2 hover:bg-white/5 rounded-sm transition-colors text-on-surface-variant">
                  <span className="material-symbols-outlined">history</span>
                </button>
                <button className="p-2 hover:bg-white/5 rounded-sm transition-colors text-on-surface-variant">
                  <span className="material-symbols-outlined">fullscreen</span>
                </button>
              </div>
            </div>

            {/* Chat Terminal */}
            <div className="flex-grow bg-[rgba(25,37,64,0.6)] backdrop-blur-[20px] border border-outline-variant/15 rounded-sm p-4 lg:p-6 overflow-y-auto flex flex-col gap-6 hide-scrollbar">
              {/* AI Message */}
              <div className="flex gap-4 items-start max-w-[85%]">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 border border-primary/20">
                  <span className="material-symbols-outlined text-primary text-sm">memory</span>
                </div>
                <div className="bg-surface-container-high p-4 rounded-sm border-l-2 border-primary">
                  <p className="text-sm font-body leading-relaxed text-on-surface-variant">Systems initialized. I am analyzing the Sentinel live stream. How can I assist your investigation today, Commander?</p>
                </div>
              </div>

              {/* User Message */}
              <div className="flex gap-4 items-start flex-row-reverse self-end max-w-[85%]">
                <div className="w-8 h-8 rounded-full bg-surface-variant flex items-center justify-center shrink-0 border border-outline-variant/30">
                  <span className="material-symbols-outlined text-on-surface-variant text-sm">person</span>
                </div>
                <div className="bg-surface-container-lowest p-4 rounded-sm border border-outline-variant/20">
                  <p className="text-sm font-body leading-relaxed">Why was transaction <span className="text-primary font-mono">TX-8832</span> flagged?</p>
                </div>
              </div>

              {/* AI Message (Detailed) */}
              <div className="flex gap-4 items-start max-w-[95%] lg:max-w-[90%]">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 border border-primary/20">
                  <span className="material-symbols-outlined text-primary text-sm">memory</span>
                </div>
                <div className="bg-surface-container-high p-4 rounded-sm border-l-2 border-primary shadow-[10px_10px_30px_rgba(0,0,0,0.3)]">
                  <p className="text-sm font-body leading-relaxed text-on-surface mb-3">Analysis of <span className="font-bold text-primary">TX-8832</span> complete. Flagging occurred at T-minus 12ms due to a <span className="italic text-secondary">Behavioral Mismatch Profile (BMP-4)</span>.</p>
                  
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-2 mb-4">
                    <div className="bg-surface-container p-3 rounded-sm border border-white/5">
                      <p className="text-[10px] font-label uppercase tracking-widest text-on-surface-variant mb-1">Velocity Spike</p>
                      <p className="text-primary font-headline font-bold">8.4x Normal</p>
                    </div>
                    <div className="bg-surface-container p-3 rounded-sm border border-white/5">
                      <p className="text-[10px] font-label uppercase tracking-widest text-on-surface-variant mb-1">Geographic Hop</p>
                      <p className="text-primary font-headline font-bold">Impossible</p>
                    </div>
                  </div>
                  
                  <p className="text-xs text-on-surface-variant leading-relaxed">The user attempted access from a non-whitelisted Node in Tallinn, 4 minutes after a verified login in Singapore. This triggers our High-Confidence Probability engine (98.4%).</p>
                </div>
              </div>
            </div>

            {/* Input Interface */}
            <div className="mt-6 relative">
              <input 
                className="w-full bg-surface-container-low border-b border-outline-variant/30 py-4 px-6 focus:ring-0 focus:border-primary transition-all font-body text-sm text-on-surface outline-none placeholder:text-outline/50 bg-transparent" 
                placeholder="Type command or query neural engine..." 
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button 
                className="absolute right-4 top-1/2 -translate-y-1/2 p-2 text-primary hover:text-secondary transition-colors"
                onClick={() => setQuery('')}
              >
                <span className="material-symbols-outlined">send</span>
              </button>
            </div>
          </section>

          {/* Right Column */}
          <aside className="col-span-1 xl:col-span-5 flex flex-col gap-10 z-10">
            {/* Quick Links Grid */}
            <div>
              <h3 className="text-[11px] font-label uppercase tracking-[0.2em] text-on-surface-variant mb-4 flex items-center gap-2">
                <span className="w-1 h-1 bg-primary rounded-full"></span> Technical Core
              </h3>
              <div className="grid grid-cols-1 gap-3">
                <div className="group bg-[rgba(25,37,64,0.6)] backdrop-blur-[20px] border border-outline-variant/15 p-4 flex items-center justify-between cursor-pointer hover:bg-primary/5 transition-all">
                  <div className="flex items-center gap-4">
                    <span className="material-symbols-outlined text-primary">menu_book</span>
                    <div>
                      <p className="font-headline font-bold text-on-surface group-hover:text-primary transition-colors">API Documentation</p>
                      <p className="text-xs text-on-surface-variant">REST &amp; GraphQL endpoints v4.2</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-outline-variant group-hover:text-primary transition-colors">chevron_right</span>
                </div>
                
                <div className="group bg-[rgba(25,37,64,0.6)] backdrop-blur-[20px] border border-outline-variant/15 p-4 flex items-center justify-between cursor-pointer hover:bg-primary/5 transition-all">
                  <div className="flex items-center gap-4">
                    <span className="material-symbols-outlined text-primary">psychology_alt</span>
                    <div>
                      <p className="font-headline font-bold text-on-surface group-hover:text-primary transition-colors">Model Explainability Guide</p>
                      <p className="text-xs text-on-surface-variant">Understanding neural logic</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-outline-variant group-hover:text-primary transition-colors">chevron_right</span>
                </div>
                
                <div className="group bg-[rgba(25,37,64,0.6)] backdrop-blur-[20px] border border-outline-variant/15 p-4 flex items-center justify-between cursor-pointer hover:bg-primary/5 transition-all">
                  <div className="flex items-center gap-4">
                    <span className="material-symbols-outlined text-primary">dns</span>
                    <div>
                      <p className="font-headline font-bold text-on-surface group-hover:text-primary transition-colors">System Status</p>
                      <p className="text-xs text-green-400">All Clusters Operational</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-outline-variant group-hover:text-primary transition-colors">chevron_right</span>
                </div>
              </div>
            </div>

            {/* FAQ List */}
            <div>
              <h3 className="text-[11px] font-label uppercase tracking-[0.2em] text-on-surface-variant mb-4 flex items-center gap-2">
                <span className="w-1 h-1 bg-primary rounded-full"></span> Operational Knowledge
              </h3>
              <div className="space-y-2">
                <div className="p-4 border-l-2 border-transparent hover:border-primary hover:bg-surface-container-low transition-all cursor-pointer">
                  <p className="text-sm font-headline font-medium">How to adjust risk thresholds?</p>
                </div>
                <div className="p-4 border-l-2 border-transparent hover:border-primary hover:bg-surface-container-low transition-all cursor-pointer">
                  <p className="text-sm font-headline font-medium">Exporting Audit Logs for Compliance</p>
                </div>
                <div className="p-4 border-l-2 border-transparent hover:border-primary hover:bg-surface-container-low transition-all cursor-pointer">
                  <p className="text-sm font-headline font-medium">Configuring Webhooks for Slack Alerts</p>
                </div>
                <div className="p-4 border-l-2 border-transparent hover:border-primary hover:bg-surface-container-low transition-all cursor-pointer">
                  <p className="text-sm font-headline font-medium">Bulk IP Whitelisting procedures</p>
                </div>
              </div>
            </div>

            {/* Emergency Contact */}
            <div className="mt-auto relative group overflow-hidden">
              <div className="absolute inset-0 bg-error/10 blur-xl opacity-0 group-hover:opacity-100 transition-opacity"></div>
              <div className="relative bg-surface-container border border-error/30 p-6 rounded-sm">
                <div className="flex items-center gap-3 mb-3">
                  <span className="material-symbols-outlined text-error">warning</span>
                  <h4 className="font-headline font-bold text-error tracking-tight">Priority Escalation</h4>
                </div>
                <p className="text-sm text-on-surface-variant mb-4">Critical System Failure? Contact Enterprise Support 24/7 for immediate manual intervention.</p>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xl font-bold text-on-surface">+1 (888) SENTINEL</span>
                  <button className="bg-error/10 hover:bg-error/20 text-error px-4 py-2 text-[10px] font-label uppercase tracking-widest border border-error/20 transition-all cursor-pointer">
                    Open Ticket
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* System Background Decor */}
        <div className="fixed bottom-0 right-0 p-10 pointer-events-none opacity-[0.03] z-0">
          <span className="text-[120px] lg:text-[200px] font-headline font-black text-white tracking-tighter select-none">HELP</span>
        </div>
    </Layout>
  );
}
