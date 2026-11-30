import React from 'react';
import Loader from '../Loader';

const RegisterForm = ({ form, onChange, onSubmit, loading, error, onBackToLogin }) => {
  return (
    <div className="space-y-8">
      <div className="space-y-4 pb-6 border-b border-border">
        <div>
          <h2 className="text-3xl font-bold mb-2 bg-gradient-to-r from-cyan-400 to-primary bg-clip-text text-transparent">
            Create Account
          </h2>
          <p className="text-sm text-muted-foreground">
            Join the fraud detection revolution
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-destructive/10 border-l-4 border-destructive text-destructive px-4 py-3 rounded text-sm">
          {error}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-5">
        <div className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="text-xs font-semibold text-foreground uppercase block mb-2">Full Name</label>
            <input
              id="reg-name"
              type="text"
              placeholder="John Doe"
              value={form.name}
              onChange={(e) => onChange('name', e.target.value)}
              className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
              required
            />
          </div>
          <div>
            <label htmlFor="reg-email" className="text-xs font-semibold text-foreground uppercase block mb-2">Email</label>
            <input
              id="reg-email"
              type="email"
              placeholder="john@example.com"
              value={form.email}
              onChange={(e) => onChange('email', e.target.value)}
              className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
              required
            />
          </div>
          <div>
            <label htmlFor="reg-password" className="text-xs font-semibold text-foreground uppercase block mb-2">Password</label>
            <input
              id="reg-password"
              type="password"
              placeholder="••••••••••••"
              value={form.password}
              onChange={(e) => onChange('password', e.target.value)}
              className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
              required
            />
          </div>
          <div>
            <label htmlFor="reg-confirm" className="text-xs font-semibold text-foreground uppercase block mb-2">Confirm Password</label>
            <input
              id="reg-confirm"
              type="password"
              placeholder="••••••••••••"
              value={form.confirmPassword}
              onChange={(e) => onChange('confirmPassword', e.target.value)}
              className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
              required
            />
          </div>
        </div>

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
              <span>Creating...</span>
            </>
          ) : (
            'Create Account'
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

export default RegisterForm;
