import React from 'react';
import loginBg from '../../assets/login-bg.mp4';

const AuthLayout = ({ children }) => {
  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col md:flex-row overflow-hidden">
      {/* LEFT SIDEBAR - DESKTOP ONLY */}
      <div className="hidden md:flex flex-1 relative items-center justify-center bg-slate-900 border-r border-border overflow-hidden">
        <video
          autoPlay
          loop
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover opacity-60 contrast-125 mix-blend-lighten"
        >
          <source src={loginBg} type="video/mp4" />
        </video>
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent"></div>
        
        <div className="relative z-10 p-12 max-w-lg">
          <div className="flex items-center gap-3 mb-8">
            <span className="text-primary text-5xl">🛡️</span>
            <h2 className="font-heading text-3xl font-bold tracking-tighter uppercase italic">
              Fraud<span className="text-primary">.ai</span>
            </h2>
          </div>
          
          <div className="space-y-6">
            <div className="border-l-2 border-primary pl-4">
              <p className="text-sm font-mono text-primary uppercase tracking-[0.2em] font-bold mb-1">
                Fraud risk analysis
              </p>
              <p className="text-muted-foreground text-sm leading-relaxed">
                AI-assisted risk scoring for demonstration. Scores are not calibrated probabilities and require human review.
              </p>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-card/50 border border-border p-4 rounded-md backdrop-blur-sm">
                <span className="block text-[10px] text-muted-foreground uppercase font-mono tracking-widest mb-1">
                  Model Validation
                </span>
                <span className="text-2xl font-mono text-primary">Pending</span>
              </div>
              <div className="bg-card/50 border border-border p-4 rounded-md backdrop-blur-sm">
                <span className="block text-[10px] text-muted-foreground uppercase font-mono tracking-widest mb-1">
                  Decision Support
                </span>
                <span className="text-2xl font-mono text-emerald-500">Review</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT SIDE - FORM CONTENT */}
      <div className="flex-1 flex flex-col justify-center p-8 md:p-16 lg:p-24 bg-background overflow-y-auto">
        <div className="max-w-md w-full mx-auto space-y-10">
          {/* MOBILE LOGO */}
          <div className="md:hidden flex items-center gap-2 mb-8 justify-center">
            <span className="text-primary text-3xl">🛡️</span>
            <h1 className="font-heading text-xl font-bold tracking-tighter uppercase italic">
              Fraud<span className="text-primary">.ai</span>
            </h1>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
};

export default AuthLayout;
