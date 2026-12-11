'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';

type ViewMode = 'login' | 'mfa' | 'forgot';

export default function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<ViewMode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [csrfToken, setCsrfToken] = useState('');
  const [recoveryCredential, setRecoveryCredential] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
        return;
      }
      if (data.mfaRequired) {
        setCsrfToken(data.csrfToken || '');
        setMode('mfa');
        return;
      }
      router.push('/admin/dashboard');
      router.refresh();
    } catch {
      setError('Unable to reach server. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleMfa(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/mfa/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ code: mfaCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid verification code.');
        return;
      }
      router.push('/admin/dashboard');
      router.refresh();
    } catch {
      setError('Unable to verify code. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, recoveryCredential, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Password recovery failed.');
        return;
      }
      setNotice(data.message || 'Password updated. Please sign in.');
      setPassword('');
      setRecoveryCredential('');
      setNewPassword('');
      setShowPassword(false);
      setShowNewPassword(false);
      setMode('login');
    } catch {
      setError('Unable to process password recovery. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="admin-login-page">
      <div className="admin-login-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: '#36594b', minHeight: 44 }}>
            <ArrowLeft size={15} aria-hidden="true" /> Back to Caabana
          </Link>
          <span className="admin-badge" style={{ background: '#e7ece8', color: '#24332f' }}>
            Admin Portal
          </span>
        </div>

        <h1>
          {mode === 'login' && 'Sign in to Caabana'}
          {mode === 'mfa' && 'Two-step verification'}
          {mode === 'forgot' && 'Admin password recovery'}
        </h1>
        <p>
          {mode === 'login' && 'Restricted single-administrator console for reservations and payments.'}
          {mode === 'mfa' && 'Enter the 6-digit code from your authenticator app or an 8-character backup code.'}
          {mode === 'forgot' && 'Use a server-issued recovery token (npm run admin:reset-token) or an authenticator backup code.'}
        </p>

        {error && (
          <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 16, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="admin-alert admin-alert-success" role="status" style={{ marginBottom: 16, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <CheckCircle2 size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{notice}</span>
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="admin-form-grid">
            <div className="admin-field">
              <label htmlFor="admin-username">Username</label>
              <input
                id="admin-username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
              />
            </div>
            <div className="admin-field">
              <label htmlFor="admin-password">Password</label>
              <div className="admin-password-wrap">
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="admin-password-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>
            <button type="submit" className="admin-btn admin-btn-primary" disabled={loading}>
              <Lock size={16} aria-hidden="true" />
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => {
                setError('');
                setNotice('');
                setMode('forgot');
              }}
            >
              Forgot password?
            </button>
          </form>
        )}

        {mode === 'mfa' && (
          <form onSubmit={handleMfa} className="admin-form-grid">
            <div className="admin-field">
              <label htmlFor="admin-mfa-code">Authenticator or backup code</label>
              <input
                id="admin-mfa-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456"
              />
            </div>
            <button type="submit" className="admin-btn admin-btn-primary" disabled={loading}>
              <ShieldCheck size={16} aria-hidden="true" />
              {loading ? 'Verifying…' : 'Verify & enter'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => {
                setMfaCode('');
                setError('');
                setMode('login');
              }}
            >
              Back to password login
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="admin-form-grid">
            <div className="admin-field">
              <label htmlFor="forgot-username">Username</label>
              <input
                id="forgot-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
              />
            </div>
            <div className="admin-field">
              <label htmlFor="forgot-token">Recovery token or backup code</label>
              <input
                id="forgot-token"
                type="text"
                required
                value={recoveryCredential}
                onChange={(e) => setRecoveryCredential(e.target.value)}
                placeholder="Server token or XXXX-XXXX"
              />
            </div>
            <div className="admin-field">
              <label htmlFor="forgot-new-password">New password (12–128 characters)</label>
              <div className="admin-password-wrap">
                <input
                  id="forgot-new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={12}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="admin-password-toggle"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  aria-pressed={showNewPassword}
                >
                  {showNewPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>
            <button type="submit" className="admin-btn admin-btn-primary" disabled={loading}>
              <KeyRound size={16} aria-hidden="true" />
              {loading ? 'Updating…' : 'Reset password'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => {
                setError('');
                setMode('login');
              }}
            >
              Back to sign in
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
