import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

// Modular Components
import AuthLayout from '../components/auth/AuthLayout';
import LoginForm from '../components/auth/LoginForm';
import RegisterForm from '../components/auth/RegisterForm';
import OTPForm from '../components/auth/OTPForm';
import ForgotPasswordForm from '../components/auth/ForgotPasswordForm';

const API_BASE = process.env.REACT_APP_API_URL || `${API_BASE}`;

export default function LoginPage() {
  const navigate = useNavigate();
  const { setAuthData } = useAuth();
  
  const [step, setStep] = useState('login'); // login, register, otp, forgot
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Login form
  const [loginForm, setLoginForm] = useState({
    email: '',
    password: '',
    rememberMe: false
  });
  
  // Register form
  const [registerForm, setRegisterForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: ''
  });
  
  // OTP form
  const [otpForm, setOtpForm] = useState({
    email: '',
    otp: ''
  });

  // Forgot password form
  const [forgotForm, setForgotForm] = useState({
    email: '',
    resetCode: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [forgotStep, setForgotStep] = useState('email'); // email, code, password

  // ============ LOGIN HANDLER ============
  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    
    // Validation
    if (!loginForm.email.trim()) {
      setError('Email is required');
      return;
    }
    
    if (!loginForm.password.trim()) {
      setError('Password is required');
      return;
    }
    
    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(loginForm.email)) {
      setError('Please enter a valid email address');
      return;
    }
    
    setLoading(true);
    
    try {
      const response = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginForm.email,
          password: loginForm.password
        })
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.message || 'Login failed');
      }
      
      // Check if OTP needed
      if (data.requiresOTP) {
        setOtpForm({ email: loginForm.email, otp: '' });
        setStep('otp');
        setLoading(false);
      } else {
        // Save token and redirect
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        setAuthData(data.token, data.user);
        
        // Small delay to ensure state updates
        setTimeout(() => {
          navigate('/dashboard');
        }, 100);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ============ FORGOT PASSWORD HANDLER ============
  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError('');
    
    if (forgotStep === 'email') {
      // Validate email
      if (!forgotForm.email.trim()) {
        setError('Email is required');
        return;
      }
      
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(forgotForm.email)) {
        setError('Please enter a valid email address');
        return;
      }
      
      // Request reset code
      setLoading(true);
      try {
        const response = await fetch(`${API_BASE}/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: forgotForm.email })
        });
        
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || 'Failed to send reset code');
        }
        
        setForgotStep('code');
        setError('');
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    } else if (forgotStep === 'code') {
      // Validate reset code
      if (!forgotForm.resetCode.trim()) {
        setError('Reset code is required');
        return;
      }
      
      if (forgotForm.resetCode.length !== 6 || isNaN(forgotForm.resetCode)) {
        setError('Reset code must be 6 digits');
        return;
      }
      
      // Verify reset code
      setForgotStep('password');
    } else {
      // Validate new password
      if (!forgotForm.newPassword.trim()) {
        setError('Password is required');
        return;
      }
      
      if (forgotForm.newPassword.length < 8) {
        setError('Password must be at least 8 characters');
        return;
      }
      
      if (!forgotForm.confirmPassword.trim()) {
        setError('Please confirm your password');
        return;
      }
      
      if (forgotForm.newPassword !== forgotForm.confirmPassword) {
        setError('Passwords do not match');
        return;
      }
      
      setLoading(true);
      try {
        const response = await fetch(`${API_BASE}/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: forgotForm.email,
            resetCode: forgotForm.resetCode,
            newPassword: forgotForm.newPassword
          })
        });
        
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || 'Failed to reset password');
        }
        
        setStep('login');
        setForgotForm({ email: '', resetCode: '', newPassword: '', confirmPassword: '' });
        setForgotStep('email');
        setError('');
        alert('Password reset successful! Please login with your new password.');
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
  };

  // ============ REGISTER HANDLER ============
  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    
    // Validation
    if (!registerForm.name.trim()) {
      setError('Full name is required');
      return;
    }
    
    if (!registerForm.email.trim()) {
      setError('Email is required');
      return;
    }
    
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(registerForm.email)) {
      setError('Please enter a valid email address');
      return;
    }
    
    if (!registerForm.password.trim()) {
      setError('Password is required');
      return;
    }
    
    if (registerForm.password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    
    if (registerForm.password !== registerForm.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    
    setLoading(true);
    
    try {
      const response = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: registerForm.name,
          email: registerForm.email,
          password: registerForm.password
        })
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.message || 'Registration failed');
      }
      
      setError('');
      alert('Registration successful! Please login.');
      setStep('login');
      setLoginForm({ email: registerForm.email, password: '', rememberMe: false });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ============ OTP HANDLER ============
  const handleOTP = async (e) => {
    e.preventDefault();
    setError('');
    
    // Validation
    if (!otpForm.otp.trim()) {
      setError('OTP is required');
      return;
    }
    
    if (otpForm.otp.length !== 6 || isNaN(otpForm.otp)) {
      setError('OTP must be 6 digits');
      return;
    }
    
    setLoading(true);
    
    try {
      const response = await fetch(`${API_BASE}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: otpForm.email,
          otp: otpForm.otp
        })
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.message || 'OTP verification failed');
      }
      
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setAuthData(data.token, data.user);
      
      // Small delay to ensure state updates
      setTimeout(() => {
        navigate('/dashboard');
      }, 100);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ============ GOOGLE OAUTH HANDLER ============
  const handleGoogleLogin = async (credential) => {
    setError('');
    setLoading(true);
    console.log('Google OAuth login started...');
    
    try {
      const response = await fetch(`${API_BASE}/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: credential })
      });
      
      console.log('Google auth response:', response.status);
      const data = await response.json();
      console.log('Google auth data:', data);
      
      if (!response.ok) {
        const errorMsg = data.message || `Google login failed (${response.status})`;
        console.error('Google auth error:', errorMsg);
        throw new Error(errorMsg);
      }
      
      // Handle nested data structure from backend
      const token = data.data?.token || data.token;
      const user = data.data?.user || data.user;
      
      if (!token || !user) {
        console.error('Missing token or user in response:', { token, user });
        throw new Error('Invalid authentication response from server');
      }
      
      console.log('Setting auth data and navigating...');
      // Update auth context and localStorage
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      setAuthData(token, user);
      
      // Redirect to dashboard
      console.log('Navigating to dashboard...');
      navigate('/dashboard');
    } catch (err) {
      console.error('Google OAuth error:', err);
      setError(err.message || 'Google login failed. Please try again.');
      setLoading(false);
    }
  };

  const renderStep = () => {
    switch (step) {
      case 'login':
        return (
          <LoginForm 
            form={loginForm}
            onChange={(field, value) => setLoginForm({ ...loginForm, [field]: value })}
            onSubmit={handleLogin}
            loading={loading}
            error={error}
            setError={setError}
            onForgotPassword={() => { setStep('forgot'); setForgotStep('email'); setError(''); }}
            onRegister={() => setStep('register')}
            handleGoogleLogin={handleGoogleLogin}
          />
        );
      case 'register':
        return (
          <RegisterForm 
            form={registerForm}
            onChange={(field, value) => setRegisterForm({ ...registerForm, [field]: value })}
            onSubmit={handleRegister}
            loading={loading}
            error={error}
            onBackToLogin={() => setStep('login')}
          />
        );
      case 'otp':
        return (
          <OTPForm 
            form={otpForm}
            onChange={(field, value) => setOtpForm({ ...otpForm, [field]: value })}
            onSubmit={handleOTP}
            loading={loading}
            error={error}
            onBackToLogin={() => setStep('login')}
          />
        );
      case 'forgot':
        return (
          <ForgotPasswordForm 
            step={forgotStep}
            form={forgotForm}
            onChange={(field, value) => setForgotForm({ ...forgotForm, [field]: value })}
            onSubmit={handleForgotPassword}
            loading={loading}
            error={error}
            onBackToLogin={() => setStep('login')}
          />
        );
      default:
        return null;
    }
  };

  return (
    <AuthLayout>
      {renderStep()}
    </AuthLayout>
  );
}

