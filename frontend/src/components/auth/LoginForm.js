import React from 'react';
import { GoogleLogin } from '@react-oauth/google';
import Loader from '../Loader';

const LoginForm = ({ 
  form, 
  onChange, 
  onSubmit, 
  loading, 
  error, 
  onForgotPassword, 
  onRegister, 
  handleGoogleLogin, 
  setError 
}) => {
  return (
    <div className="space-y-10">
      {/* HEADER */}
      <div className="space-y-4 pb-6 border-b border-border">
        <div>
          <h2 className="text-3xl font-bold mb-2 bg-gradient-to-r from-cyan-400 to-primary bg-clip-text text-transparent">
            Secure Login
          </h2>
          <p className="text-sm text-muted-foreground">
            Access the AI-powered fraud detection dashboard
          </p>
        </div>
      </div>

      {/* ERROR MESSAGE */}
      {error && (
        <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded text-sm">
          {error}
        </div>
      )}

      {/* LOGIN FORM */}
      <form onSubmit={onSubmit} className="space-y-6">
        <div className="space-y-5">
          {/* EMAIL INPUT */}
          <div className="space-y-2">
            <label htmlFor="login-email" className="text-xs font-semibold text-foreground uppercase tracking-widest block">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              placeholder="admin@fraud.ai"
              value={form.email}
              onChange={(e) => onChange('email', e.target.value)}
              className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
              required
            />
          </div>

          {/* PASSWORD INPUT */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label htmlFor="login-password" className="text-xs font-semibold text-foreground uppercase tracking-widest">
                Password
              </label>
              <button
                type="button"
                onClick={onForgotPassword}
                className="text-xs text-primary hover:underline hover:text-cyan-300 transition-colors"
              >
                Forgot Password?
              </button>
            </div>
            <input
              id="login-password"
              type="password"
              placeholder="••••••••••••"
              value={form.password}
              onChange={(e) => onChange('password', e.target.value)}
              className="w-full bg-card border-2 border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
              required
            />
          </div>

          {/* REMEMBER ME */}
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer hover:text-foreground transition-colors">
            <input
              type="checkbox"
              checked={form.rememberMe}
              onChange={(e) => onChange('rememberMe', e.target.checked)}
              className="w-4 h-4 rounded border-2 border-border cursor-pointer accent-primary"
            />
            <span>Remember for 30 days</span>
          </label>
        </div>

        {/* SUBMIT BUTTON */}
        <button
          type="submit"
          disabled={loading}
          className={`w-full font-bold uppercase tracking-wider py-4 rounded-lg text-sm flex items-center justify-center gap-3 transition-all shadow-lg ${
            loading ? 'bg-primary/50 cursor-not-allowed opacity-50' : 'bg-gradient-to-r from-cyan-400 to-primary hover:from-cyan-400/90 hover:to-primary/90 text-slate-900'
          }`}
        >
          {loading ? (
            <>
              <Loader size={20} />
              <span>Authorizing...</span>
            </>
          ) : (
            <>
              <span>✓</span>
              <span>Sign In</span>
            </>
          )}
        </button>
      </form>

      {/* DIVIDER */}
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-border"></span>
        </div>
        <div className="relative flex justify-center text-[10px] uppercase font-mono tracking-widest">
          <span className="bg-background px-4 text-muted-foreground">Or Continue With</span>
        </div>
      </div>

      {/* GOOGLE OAUTH */}
      <div className="flex justify-center">
        <GoogleLogin
          onSuccess={(credentialResponse) => {
            if (credentialResponse.credential) {
              handleGoogleLogin(credentialResponse.credential);
            }
          }}
          onError={() => setError('Google login failed. Please try again.')}
          theme="dark"
          text="signin_with"
          locale="en"
        />
      </div>

      {/* REGISTER LINK */}
      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={onRegister}
          className="w-full bg-card hover:bg-slate-700 text-foreground border-2 border-border py-3 rounded-lg text-sm font-medium transition-all"
        >
          Don't have an account? Sign up
        </button>
        <p className="text-center text-xs text-muted-foreground leading-relaxed">
          By signing in, you agree to our Terms of Service and Privacy Policy
        </p>
      </div>
    </div>
  );
};

export default LoginForm;
