'use client';

import { useEffect, useState } from 'react';
import AdminShell from '@/app/admin/_components/AdminShell';

interface ReportsResponse {
  today: string;
  summary: {
    dailyVerifiedLkr: number;
    monthlyVerifiedLkr: number;
    yearlyVerifiedLkr: number;
    allTimeVerifiedLkr: number;
    confirmedBookingValueLkr: number;
    outstandingConfirmedLkr: number;
    outstandingPendingLkr: number;
  };
  dailyRevenue: Array<{ day: string; verifiedLkr: number; txCount: number }>;
  monthlyRevenue: Array<{ month: string; verifiedLkr: number; txCount: number }>;
  yearlyRevenue: Array<{ year: string; verifiedLkr: number; txCount: number }>;
  byCabin: Array<{
    cabinName: string;
    confirmedCount: number;
    confirmedValueLkr: number;
    verifiedCollectedLkr: number;
  }>;
  byStatus: Array<{ status: string; count: number; totalValueLkr: number }>;
}

interface AuditLogRow {
  id: string;
  action: string;
  actor_type: string;
  target_type: string | null;
  ip_address: string | null;
  created_at: string;
}

const lkr = (n: number) => `LKR ${new Intl.NumberFormat('en-LK').format(n)}`;

export default function ReportsClient({
  username,
  csrfToken,
}: {
  username: string;
  csrfToken: string;
}) {
  const [reports, setReports] = useState<ReportsResponse | null>(null);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [rRes, aRes] = await Promise.all([
          fetch('/api/admin/reports', { cache: 'no-store' }),
          fetch('/api/admin/audit', { cache: 'no-store' }),
        ]);
        const rJson = await rRes.json();
        const aJson = await aRes.json();
        if (!rRes.ok) {
          setError(rJson.error || 'Failed to load reports.');
          return;
        }
        setReports(rJson);
        setLogs(aJson.logs || []);
      } catch {
        setError('Unable to reach server.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title="Revenue Reports & Audit Trail"
      subtitle="Only verified payments from the immutable payment ledger are counted as collected revenue."
    >
      {error && (
        <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {loading && !reports ? (
        <div className="admin-card" aria-busy="true">Loading revenue reports…</div>
      ) : reports ? (
        <>
          <section className="admin-stats-grid">
            <div className="admin-stat">
              <span className="admin-stat-label">Daily Verified Revenue</span>
              <span className="admin-stat-value">{lkr(reports.summary.dailyVerifiedLkr)}</span>
              <span className="admin-stat-sub">For {reports.today}</span>
            </div>
            <div className="admin-stat">
              <span className="admin-stat-label">Monthly Verified Revenue</span>
              <span className="admin-stat-value">{lkr(reports.summary.monthlyVerifiedLkr)}</span>
              <span className="admin-stat-sub">Current month</span>
            </div>
            <div className="admin-stat">
              <span className="admin-stat-label">Yearly Verified Revenue</span>
              <span className="admin-stat-value">{lkr(reports.summary.yearlyVerifiedLkr)}</span>
              <span className="admin-stat-sub">Current calendar year</span>
            </div>
            <div className="admin-stat">
              <span className="admin-stat-label">Confirmed Booking Value</span>
              <span className="admin-stat-value">{lkr(reports.summary.confirmedBookingValueLkr)}</span>
              <span className="admin-stat-sub">Total confirmed stays</span>
            </div>
            <div className="admin-stat">
              <span className="admin-stat-label">Outstanding (Confirmed)</span>
              <span className="admin-stat-value">{lkr(reports.summary.outstandingConfirmedLkr)}</span>
              <span className="admin-stat-sub">Balance due from confirmed guests</span>
            </div>
            <div className="admin-stat">
              <span className="admin-stat-label">Outstanding (Pending)</span>
              <span className="admin-stat-value">{lkr(reports.summary.outstandingPendingLkr)}</span>
              <span className="admin-stat-sub">Unconfirmed hold value</span>
            </div>
          </section>

          <div className="admin-grid-2">
            <section className="admin-card">
              <h2 style={{ marginBottom: 12 }}>Monthly &amp; Yearly Verified Revenue</h2>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th>Payments</th>
                      <th>Verified Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.monthlyRevenue.map((m) => (
                      <tr key={m.month}>
                        <td style={{ fontWeight: 600 }}>{m.month}</td>
                        <td>{m.txCount}</td>
                        <td style={{ fontWeight: 600 }}>{lkr(m.verifiedLkr)}</td>
                      </tr>
                    ))}
                    {reports.yearlyRevenue.map((y) => (
                      <tr key={`y-${y.year}`} style={{ background: '#f7f9f7' }}>
                        <td style={{ fontWeight: 700 }}>Year {y.year}</td>
                        <td>{y.txCount}</td>
                        <td style={{ fontWeight: 700 }}>{lkr(y.verifiedLkr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="admin-card">
              <h2 style={{ marginBottom: 12 }}>Cabin &amp; Booking Statistics</h2>
              <div className="admin-table-wrap" style={{ marginBottom: 18 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Cabin</th>
                      <th>Confirmed</th>
                      <th>Confirmed Value</th>
                      <th>Verified Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.byCabin.map((c) => (
                      <tr key={c.cabinName}>
                        <td style={{ fontWeight: 600 }}>{c.cabinName}</td>
                        <td>{c.confirmedCount}</td>
                        <td>{lkr(c.confirmedValueLkr)}</td>
                        <td style={{ fontWeight: 600 }}>{lkr(c.verifiedCollectedLkr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {reports.byStatus.map((s) => (
                  <div key={s.status} style={{ padding: '8px 12px', borderRadius: 10, background: '#f1f4ef', fontSize: 12 }}>
                    <strong>{s.status.replace('_', ' ')}:</strong> {s.count} ({lkr(s.totalValueLkr)})
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="admin-card">
            <h2 style={{ marginBottom: 12 }}>Immutable Security &amp; Operations Audit Log</h2>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Action</th>
                    <th>Actor</th>
                    <th>Target</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td style={{ fontSize: 12 }}>{new Date(l.created_at).toLocaleString()}</td>
                      <td style={{ fontWeight: 600 }}>{l.action}</td>
                      <td>{l.actor_type}</td>
                      <td>{l.target_type || '—'}</td>
                      <td style={{ fontSize: 12 }}>{l.ip_address || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </AdminShell>
  );
}
