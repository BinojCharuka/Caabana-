'use client';

import { useEffect, useState } from 'react';
import { KeyRound, Save, ShieldCheck } from 'lucide-react';
import AdminShell from '@/app/admin/_components/AdminShell';

interface CabinSetting {
  id: number;
  name: string;
  dayPriceLkr: number;
  nightPriceLkr: number;
  maxGuests: number;
}

interface SettingsFormState {
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  bankBranch: string;
  whatsappNumber: string;
  checkInTime: string;
  checkOutTime: string;
  dayStartTime: string;
  dayEndTime: string;
  defaultDepositPercent: number;
  holdExpirationMinutes: number;
  allowSameDayTurnaround: boolean;
  bookingRestrictions: string;
  bookingInstructions: string;
}

export default function SettingsClient({
  username,
  csrfToken: initialCsrf,
}: {
  username: string;
  csrfToken: string;
}) {
  const [csrfToken, setCsrfToken] = useState(initialCsrf);
  const [settings, setSettings] = useState<SettingsFormState | null>(null);
  const [cabins, setCabins] = useState<CabinSetting[]>([]);
  const [mfaEnabled, setMfaEnabled] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // MFA enrollment
  const [setupToken, setSetupToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [manualSecret, setManualSecret] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch('/api/admin/settings', { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || 'Failed to load settings.');
          return;
        }
        setSettings(json.settings);
        setCabins(json.cabins || []);
        setMfaEnabled(Boolean(json.admin?.mfaEnabled));
      } catch {
        setError('Unable to reach server.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ ...settings, cabins }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not update settings.');
        return;
      }
      setSettings(json.settings);
      setCabins(json.cabins || []);
      setNotice('Bank details, cabin pricing, and booking rules saved.');
    } catch {
      setError('Network error saving settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Password update failed.');
        return;
      }
      if (json.csrfToken) setCsrfToken(json.csrfToken);
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Password changed and all previous sessions invalidated.');
    } catch {
      setError('Network error updating password.');
    } finally {
      setSaving(false);
    }
  }

  async function startMfaSetup() {
    setError('');
    setNotice('');
    const res = await fetch('/api/admin/mfa/setup', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrfToken },
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Unable to start MFA setup.');
      return;
    }
    setSetupToken(json.setupToken);
    setQrDataUrl(json.qrDataUrl);
    setManualSecret(json.manualSecret);
  }

  async function confirmMfaEnable(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/admin/mfa/enable', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ setupToken, code: totpCode }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'MFA verification failed.');
      return;
    }
    setMfaEnabled(true);
    setRecoveryCodes(json.recoveryCodes || []);
    setSetupToken('');
    setQrDataUrl('');
    setManualSecret('');
    setTotpCode('');
    setNotice('Two-factor authentication is now enabled. Save your recovery codes securely.');
  }

  async function handleDisableMfa(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/admin/mfa/disable', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ currentPassword: disablePassword, code: disableCode }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Could not disable MFA.');
      return;
    }
    setMfaEnabled(false);
    setDisablePassword('');
    setDisableCode('');
    setRecoveryCodes([]);
    setNotice('Two-factor authentication disabled.');
  }

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title="Settings, Pricing & Security"
      subtitle="Configure bank deposit accounts, WhatsApp receipt number, cabin rates, and admin security."
    >
      {error && (
        <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="admin-alert admin-alert-success" role="status" style={{ marginBottom: 16 }}>
          {notice}
        </div>
      )}

      {loading || !settings ? (
        <div className="admin-card" aria-busy="true">Loading settings…</div>
      ) : (
        <div style={{ display: 'grid', gap: 20 }}>
          <form onSubmit={handleSaveSettings} className="admin-card admin-form-grid">
            <h2>Bank Deposit, WhatsApp &amp; Booking Rules</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <div className="admin-field">
                <label htmlFor="s-bank">Bank name</label>
                <input id="s-bank" required value={settings.bankName} onChange={(e) => setSettings({ ...settings, bankName: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-holder">Account holder</label>
                <input id="s-holder" required value={settings.accountHolder} onChange={(e) => setSettings({ ...settings, accountHolder: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-acc">Account number</label>
                <input id="s-acc" required value={settings.accountNumber} onChange={(e) => setSettings({ ...settings, accountNumber: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-branch">Branch</label>
                <input id="s-branch" required value={settings.bankBranch} onChange={(e) => setSettings({ ...settings, bankBranch: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-wa">Business WhatsApp number (digits with country code)</label>
                <input id="s-wa" required value={settings.whatsappNumber} onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })} placeholder="94771234567" />
              </div>
              <div className="admin-field">
                <label htmlFor="s-dep">Default deposit (%)</label>
                <input id="s-dep" type="number" min={1} max={100} required value={settings.defaultDepositPercent} onChange={(e) => setSettings({ ...settings, defaultDepositPercent: Number(e.target.value) })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-hold">Hold expiration (minutes)</label>
                <input id="s-hold" type="number" min={15} max={10080} required value={settings.holdExpirationMinutes} onChange={(e) => setSettings({ ...settings, holdExpirationMinutes: Number(e.target.value) })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-cin">Overnight check-in time</label>
                <input id="s-cin" type="time" required value={settings.checkInTime} onChange={(e) => setSettings({ ...settings, checkInTime: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-cout">Overnight check-out time</label>
                <input id="s-cout" type="time" required value={settings.checkOutTime} onChange={(e) => setSettings({ ...settings, checkOutTime: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-din">Day retreat start</label>
                <input id="s-din" type="time" required value={settings.dayStartTime} onChange={(e) => setSettings({ ...settings, dayStartTime: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="s-dout">Day retreat end</label>
                <input id="s-dout" type="time" required value={settings.dayEndTime} onChange={(e) => setSettings({ ...settings, dayEndTime: e.target.value })} />
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={settings.allowSameDayTurnaround}
                onChange={(e) => setSettings({ ...settings, allowSameDayTurnaround: e.target.checked })}
              />
              Allow same-day turnaround (checkout date can be another guest&apos;s check-in date)
            </label>

            <div className="admin-field">
              <label htmlFor="s-instr">Booking &amp; deposit instructions</label>
              <textarea id="s-instr" rows={2} required value={settings.bookingInstructions} onChange={(e) => setSettings({ ...settings, bookingInstructions: e.target.value })} />
            </div>
            <div className="admin-field">
              <label htmlFor="s-restr">Booking restrictions</label>
              <textarea id="s-restr" rows={2} required value={settings.bookingRestrictions} onChange={(e) => setSettings({ ...settings, bookingRestrictions: e.target.value })} />
            </div>

            <h3 style={{ fontSize: 15, marginTop: 6 }}>Cabin Pricing (LKR)</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              {cabins.map((c, idx) => (
                <div key={c.id} style={{ padding: 14, borderRadius: 12, background: '#f6f8f6', display: 'grid', gap: 10 }}>
                  <strong>{c.name}</strong>
                  <div className="admin-field">
                    <label htmlFor={`c-day-${c.id}`}>Day retreat rate (LKR)</label>
                    <input
                      id={`c-day-${c.id}`}
                      type="number"
                      min={500}
                      value={c.dayPriceLkr}
                      onChange={(e) => {
                        const next = [...cabins];
                        next[idx] = { ...c, dayPriceLkr: Number(e.target.value) };
                        setCabins(next);
                      }}
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor={`c-night-${c.id}`}>Overnight rate (LKR)</label>
                    <input
                      id={`c-night-${c.id}`}
                      type="number"
                      min={500}
                      value={c.nightPriceLkr}
                      onChange={(e) => {
                        const next = [...cabins];
                        next[idx] = { ...c, nightPriceLkr: Number(e.target.value) };
                        setCabins(next);
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div>
              <button type="submit" className="admin-btn admin-btn-primary" disabled={saving}>
                <Save size={16} aria-hidden="true" />
                {saving ? 'Saving…' : 'Save Settings & Pricing'}
              </button>
            </div>
          </form>

          <div className="admin-grid-2">
            <form onSubmit={handleChangePassword} className="admin-card admin-form-grid">
              <h2>Change Admin Password</h2>
              <div className="admin-field">
                <label htmlFor="pw-cur">Current password</label>
                <input id="pw-cur" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
              </div>
              <div className="admin-field">
                <label htmlFor="pw-new">New password (12–128 characters)</label>
                <input id="pw-new" type="password" required minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </div>
              <button type="submit" className="admin-btn admin-btn-dark" disabled={saving}>
                <KeyRound size={16} aria-hidden="true" /> Update Password
              </button>
            </form>

            <section className="admin-card admin-form-grid">
              <h2>Two-Factor Authentication (TOTP MFA)</h2>
              <p style={{ fontSize: 13, color: '#5b6d64' }}>
                Status: <strong>{mfaEnabled ? 'Enabled' : 'Not enabled'}</strong>
              </p>

              {!mfaEnabled && !qrDataUrl && (
                <button type="button" className="admin-btn admin-btn-dark" onClick={() => void startMfaSetup()}>
                  <ShieldCheck size={16} aria-hidden="true" /> Set up Authenticator App
                </button>
              )}

              {qrDataUrl && (
                <form onSubmit={confirmMfaEnable} className="admin-form-grid">
                  <img src={qrDataUrl} alt="TOTP authenticator QR code" width={180} height={180} style={{ width: 180, height: 180, borderRadius: 12 }} />
                  <p style={{ fontSize: 12, wordBreak: 'break-all' }}>Manual key: <code>{manualSecret}</code></p>
                  <div className="admin-field">
                    <label htmlFor="mfa-verify">Enter 6-digit code from app</label>
                    <input id="mfa-verify" inputMode="numeric" required value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="123456" />
                  </div>
                  <button type="submit" className="admin-btn admin-btn-primary">Verify &amp; Enable MFA</button>
                </form>
              )}

              {recoveryCodes.length > 0 && (
                <div className="admin-alert admin-alert-info">
                  <strong>Save these one-time recovery codes now:</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8, fontFamily: 'monospace' }}>
                    {recoveryCodes.map((rc) => <span key={rc}>{rc}</span>)}
                  </div>
                </div>
              )}

              {mfaEnabled && (
                <form onSubmit={handleDisableMfa} className="admin-form-grid">
                  <div className="admin-field">
                    <label htmlFor="dis-pw">Current password to disable MFA</label>
                    <input id="dis-pw" type="password" required value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} />
                  </div>
                  <div className="admin-field">
                    <label htmlFor="dis-code">6-digit authenticator code</label>
                    <input id="dis-code" inputMode="numeric" required value={disableCode} onChange={(e) => setDisableCode(e.target.value)} />
                  </div>
                  <button type="submit" className="admin-btn admin-btn-danger">Disable MFA</button>
                </form>
              )}
            </section>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
