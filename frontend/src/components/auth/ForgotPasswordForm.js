import React from 'react';
import Loader from '../Loader';

const ForgotPasswordForm = ({ 
  step, 
  form, 
  onChange, 
  onSubmit, 
  loading, 
  error, 
  onBackToLogin 
}) => {
  return (
    <div className="space-y-8">
      <div className="space-y-4 pb-6 border-b border-border">
        <div>
          <h2 className="text-3xl font-bold mb-2 bg-gradient-to-r from-cyan-400 to-primary bg-clip-text text-transparent">
            Reset Password
          </h2>
          <p className="text-sm text-muted-foreground">
            {step === 'email' && 'Enter your email to receive a reset code'}
            {step === 'code' && 'Enter the 6-digit code sent to your email'}
            {step === 'password' && 'Enter your new secure password'}
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-destructive/10 border-l-4 border-destructive text-destructive px-4 py-3 rounded text-sm">
          {error}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-5">
        {step === 'email' && (
          <div>
            <label htmlFor="forgot-email" className="text-xs font-semibold text-foreground uppercase block mb-2">Email Address</label>
            <input
              id="forgot-email"
              type="email"
              placeholder="admin@fraud.ai"
              value={form.email}
              onChange={(e) => onChange('email', e.target.value)}
              className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
              required
            />
          </div>
        )}

        {step === 'code' && (
          <div>
            <label htmlFor="forgot-code" className="text-xs font-semibold text-foreground uppercase block mb-2">Reset Code</label>
            <input
              id="forgot-code"
              type="text"
              placeholder="000000"
              maxLength="6"
              value={form.resetCode}
              onChange={(e) => onChange('resetCode', e.target.value)}
              className="w-full bg-card border-2 border-border rounded-lg px-4 py-4 text-sm font-mono text-center text-3xl tracking-widest text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
              required
            />
          </div>
        )}

        {step === 'password' && (
          <div className="space-y-4">
            <div>
              <label htmlFor="forgot-new-pass" className="text-xs font-semibold text-foreground uppercase block mb-2">New Password</label>
              <input
                id="forgot-new-pass"
                type="password"
                placeholder="••••••••••••"
                value={form.newPassword}
                onChange={(e) => onChange('newPassword', e.target.value)}
                className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
                required
              />
            </div>
            <div>
              <label htmlFor="forgot-confirm-pass" className="text-xs font-semibold text-foreground uppercase block mb-2">Confirm New Password</label>
              <input
                id="forgot-confirm-pass"
                type="password"
                placeholder="••••••••••••"
                value={form.confirmPassword}
                onChange={(e) => onChange('confirmPassword', e.target.value)}
                className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
                required
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className={`w-full font-bold py-4 rounded-lg text-sm uppercase transition-all shadow-lg flex items-center justify-center gap-2 ${
            loading ? 'bg-primary/50 cursor-not-allowed opacity-50' : 'bg-gradient-to-r from-cyan-400 to-primary hover:from-cyan-400/90 hover:to-primary/90 text-slate-900'
          }`}
        >
          {loading ? (
            <>
              <Loader size={20} />
              <span>Processing...</span>
            </>
          ) : (
            step === 'email' ? 'Send Reset Code' : step === 'code' ? 'Verify Code' : 'Reset Password'
          )}
        </button>
      </form>

      <button
        type="button"
        onClick={onBackToLogin}
        className="w-full bg-card hover:bg-slate-700 text-foreground border-2 border-border py-3 rounded-lg text-sm font-medium transition-all"
      >
        Back to Login
      </button>
    </div>
  );
};

export default ForgotPasswordForm;
