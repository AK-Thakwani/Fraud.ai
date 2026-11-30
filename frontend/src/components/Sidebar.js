import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { transactionAPI } from '../services/api';

export function Sidebar() {
  const { logout } = useAuth();
  const location = useLocation();
  const [txForm, setTxForm] = useState({
    amount: '',
    merchant: '',
    category: 'Shopping',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const handleCreateTransaction = async (e) => {
    e.preventDefault();
    if (!txForm.amount || !txForm.merchant) return;
    
    setIsSubmitting(true);
    try {
      await transactionAPI.createTransaction({
        amount: parseFloat(txForm.amount),
        merchant: txForm.merchant,
        category: txForm.category,
        location: 'SYSTEM',
        paymentType: 'Credit Card',
      });
      setTxForm({ amount: '', merchant: '', category: 'Shopping' });
      setSuccessMsg(`Transaction for ${txForm.merchant} processed successfully!`);
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      alert(err.message || 'Failed to create transaction');
    } finally {
      setIsSubmitting(false);
    }
  };

  const navLinks = [
    { name: 'Dashboard', path: '/dashboard', icon: 'grid_view' },
    { name: 'Transactions', path: '/transactions', icon: 'swap_horiz' },
    { name: 'Risk Analysis', path: '/risk', icon: 'security' },
    { name: 'Security Rules', path: '/settings', icon: 'verified_user' },
    { name: 'Reports', path: '/reports', icon: 'analytics' },
    { name: 'Support', path: '/support', icon: 'contact_support' }
  ];

  return (
    <aside className="fixed left-0 top-0 h-full w-[280px] z-50 border-r border-cyan-500/10 bg-slate-900/40 backdrop-blur-2xl flex flex-col py-8 px-6 uppercase tracking-widest text-[10px] hidden md:flex">
      <div className="mb-10 px-2">
        <h2 className="text-on-surface font-headline text-xs tracking-widest mb-1 opacity-60">Operations</h2>
        <div className="flex items-center gap-2 mt-2">
             <div className="w-1.5 h-1.5 rounded-full bg-primary shadow-[0_0_8px_#00d9ff] animate-pulse"></div>
             <span className="text-[8px] text-cyan-400 normal-case">System Online</span>
        </div>
      </div>

      <div className="space-y-2 mt-4 flex-1">
        {navLinks.map((link) => {
          const isActive = location.pathname === link.path;
          return (
            <Link key={link.name} to={link.path} className={`flex items-center gap-4 py-3 px-4 rounded transition-all duration-300 ease-in-out group cursor-pointer ${isActive ? 'text-cyan-400 border-r-2 border-cyan-400 bg-cyan-400/5' : 'text-slate-500 hover:bg-slate-800/40 hover:text-cyan-200'}`}>
              <span className="material-symbols-outlined text-lg">{link.icon}</span>
              <span className={isActive ? 'font-bold tracking-[0.15em]' : ''}>{link.name}</span>
            </Link>
          );
        })}
      </div>

      <div className="mt-auto px-2 space-y-6">
        <form onSubmit={handleCreateTransaction} className="bg-surface-container-low p-4 rounded-xl border border-cyan-500/10 relative overflow-hidden">
          <div className="scanner-line"></div>
          <h3 className="text-cyan-400 font-headline text-[11px] mb-1 font-bold">Process New Transaction</h3>
          <p className="text-[9px] text-slate-500 mb-4 normal-case">AI Security Active</p>
          <div className="space-y-3">
            <div className="relative">
              <label htmlFor="tx-amount" className="block text-[8px] font-label tracking-[0.2em] text-on-surface-variant mb-1">AMOUNT ($)</label>
              <input 
                id="tx-amount"
                type="number"
                step="0.01"
                required
                value={txForm.amount}
                onChange={(e) => setTxForm({...txForm, amount: e.target.value})}
                className="w-full bg-surface-container border-0 border-b border-outline-variant focus:border-cyan-400 focus:ring-0 text-xs py-1 transition-colors outline-none" 
                placeholder="0.00" 
              />
            </div>
            <div className="relative">
              <label htmlFor="tx-merchant" className="block text-[8px] font-label tracking-[0.2em] text-on-surface-variant mb-1">MERCHANT</label>
              <input 
                id="tx-merchant"
                type="text"
                required
                value={txForm.merchant}
                onChange={(e) => setTxForm({...txForm, merchant: e.target.value})}
                className="w-full bg-surface-container border-0 border-b border-outline-variant focus:border-cyan-400 focus:ring-0 text-xs py-1 transition-colors outline-none" 
                placeholder="Global Retail Inc" 
              />
            </div>
            <div className="relative">
              <label htmlFor="tx-category" className="block text-[8px] font-label tracking-[0.2em] text-on-surface-variant mb-1">CATEGORY</label>
              <select 
                id="tx-category"
                value={txForm.category}
                onChange={(e) => setTxForm({...txForm, category: e.target.value})}
                className="w-full bg-surface-container border-0 border-b border-outline-variant focus:border-cyan-400 focus:ring-0 text-xs py-1 transition-colors outline-none cursor-pointer"
              >
                <option value="Shopping">Shopping</option>
                <option value="Entertainment">Entertainment</option>
                <option value="Restaurant">Restaurant</option>
                <option value="Groceries">Groceries</option>
              </select>
            </div>
          </div>
          
          {successMsg && (
            <div className="mt-4 p-2 bg-primary/10 border border-primary/30 rounded text-primary text-[9px] text-center animate-in fade-in slide-in-from-top-1">
              ✓ {successMsg}
            </div>
          )}
          
          <button 
            type="submit" 
            disabled={isSubmitting}
            className="w-full mt-6 py-3 bg-gradient-to-r from-primary to-primary-container text-on-primary-container text-[10px] font-bold tracking-widest rounded-lg shadow-[0_0_20px_rgba(0,217,255,0.3)] hover:shadow-[0_0_30px_rgba(0,217,255,0.5)] transition-all duration-300 scale-100 active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <span>SCANNING...</span>
            ) : (
              <>DEPLOY SCAN 🛡️</>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-cyan-500/10">
          <Link to="/support" className="flex items-center gap-4 py-2 px-4 text-slate-500 hover:text-cyan-200 cursor-pointer transition-colors">
            <span className="material-symbols-outlined text-lg">help_outline</span>
            <span className="normal-case">Support</span>
          </Link>
          <div onClick={logout} className="flex items-center gap-4 py-2 px-4 text-slate-500 hover:text-error cursor-pointer transition-colors">
            <span className="material-symbols-outlined text-lg">logout</span>
            <span className="normal-case">Logout</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
