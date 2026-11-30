import React from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';

export function Layout({ children }) {
  return (
    <div className="antialiased selection:bg-cyan-500/30 text-foreground bg-background font-body min-h-screen max-w-[100vw] overflow-x-hidden">
      <div className="noise-overlay fixed inset-0 z-[-1]"></div>
      <Sidebar />
      <div className="md:ml-[280px] min-h-screen relative flex flex-col">
        <Header />
        <main className="flex-1 pt-28 pb-12 px-6 md:px-10 max-w-7xl mx-auto w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
