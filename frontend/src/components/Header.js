import React from 'react';
import { useAuth } from '../hooks/useAuth';
import { Link } from 'react-router-dom';

export function Header() {
  const { user } = useAuth();
  
  return (
    <header className="fixed top-0 right-0 w-full md:w-[calc(100%-280px)] z-40 bg-slate-950/60 backdrop-blur-xl flex justify-between items-center px-8 h-20 border-b border-cyan-500/15 shadow-[0_8px_32px_0_rgba(0,217,255,0.08)]">
      <div className="flex items-center gap-8 md:gap-4 lg:gap-8">
        <Link to="/dashboard" className="text-2xl italic font-serif text-cyan-400 md:hidden lg:block">Fraud.ai</Link>
        <div className="relative w-[200px] lg:w-96 hidden md:block">
          <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-lg">search</span>
          <input 
            className="w-full bg-surface-container-low border border-outline-variant/30 rounded-full py-2 pl-12 pr-4 text-sm focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition-all outline-none" 
            placeholder="Search suspicious patterns..." 
            type="text"
          />
        </div>
      </div>
      <nav className="flex items-center gap-6">
        <div className="flex items-center gap-4 text-slate-400">
          <span className="material-symbols-outlined cursor-pointer hover:text-cyan-300 transition-colors scale-100 hover:scale-110">notifications</span>
          <Link to="/settings" className="material-symbols-outlined cursor-pointer hover:text-cyan-300 transition-colors scale-100 hover:scale-110 block">settings</Link>
        </div>
        <div className="h-10 w-10 rounded-full border-2 border-cyan-400/30 overflow-hidden cursor-pointer hover:border-cyan-400 transition-all flex items-center justify-center bg-surface-container-high font-bold text-primary">
          {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
        </div>
      </nav>
    </header>
  );
}
