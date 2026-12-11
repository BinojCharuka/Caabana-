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
  dailyRevenue?: Array<{ day: string; verifiedLkr: number; txCount: number }>;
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
  const [periodTab, setPeriodTab] = useState<'monthly' | 'daily' | 'yearly'>('monthly');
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
      title="Reports"
      subtitle="Verified income collected, cabin performance, and outstanding balances."
    >
      {error && (
        <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {loading && !reports ? (
        <div className="admin-card" aria-busy="true">Loading reports…</div>
      ) : reports ? (
        <>
          <section className="admin-kpi-strip" aria-label="Revenue totals">
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Collected today</span>
              <span className="admin-stat-value">{lkr(reports.summary.dailyVerifiedLkr)}</span>
              <span className="admin-stat-sub">{reports.today}</span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Collected this month</span>
              <span className="admin-stat-value">{lkr(reports.summary.monthlyVerifiedLkr)}</span>
              <span className="admin-stat-sub">Verified payments</span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Collected this year</span>
              <span className="admin-stat-value">{lkr(reports.summary.yearlyVerifiedLkr)}</span>
              <span className="admin-stat-sub">Confirmed value: {lkr(reports.summary.confirmedBookingValueLkr)}</span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Balance due</span>
              <span className="admin-stat-value">{lkr(reports.summary.outstandingConfirmedLkr)}</span>
              <span className="admin-stat-sub">Pending holds: {lkr(reports.summary.outstandingPendingLkr)}</span>
            </div>
          </section>

          <div className="admin-grid-2">
            <section className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <h2>Income Breakdown</h2>
                <div style={{ display: 'flex', gap: 4 }} role="group" aria-label="Income period">
                  {(['daily', 'monthly', 'yearly'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      className={`admin-btn ${periodTab === tab ? 'admin-btn-dark' : 'admin-btn-secondary'}`}
                      style={{ minHeight: 34, padding: '4px 10px', textTransform: 'capitalize' }}
                      onClick={() => setPeriodTab(tab)}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th className="admin-num">Payments</th>
                      <th className="admin-num">Collected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {periodTab === 'daily' &&
                      (reports.dailyRevenue && reports.dailyRevenue.length > 0 ? (
                        reports.dailyRevenue.map((d) => (
                          <tr key={d.day}>
                            <td style={{ fontWeight: 600 }}>{d.day}</td>
                            <td className="admin-num">{d.txCount}</td>
                            <td className="admin-num" style={{ fontWeight: 600 }}>{lkr(d.verifiedLkr)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={3} style={{ color: '#5b6d64' }}>No daily payments recorded in the last 14 days.</td>
                        </tr>
                      ))}
                    {periodTab === 'monthly' &&
                      (reports.monthlyRevenue.length > 0 ? (
                        reports.monthlyRevenue.map((m) => (
                          <tr key={m.month}>
                            <td style={{ fontWeight: 600 }}>{m.month}</td>
                            <td className="admin-num">{m.txCount}</td>
                            <td className="admin-num" style={{ fontWeight: 600 }}>{lkr(m.verifiedLkr)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={3} style={{ color: '#5b6d64' }}>No monthly payments recorded yet.</td>
                        </tr>
                      ))}
                    {periodTab === 'yearly' &&
                      (reports.yearlyRevenue.length > 0 ? (
                        reports.yearlyRevenue.map((y) => (
                          <tr key={`y-${y.year}`}>
                            <td style={{ fontWeight: 700 }}>Year {y.year}</td>
                            <td className="admin-num">{y.txCount}</td>
                            <td className="admin-num" style={{ fontWeight: 700 }}>{lkr(y.verifiedLkr)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={3} style={{ color: '#5b6d64' }}>No yearly payments recorded yet.</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="admin-card">
              <h2 style={{ marginBottom: 12 }}>By Cabin</h2>
              <div className="admin-table-wrap" style={{ marginBottom: 14 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Cabin</th>
                      <th className="admin-num">Confirmed</th>
                      <th className="admin-num">Booking Value</th>
                      <th className="admin-num">Collected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.byCabin.map((c) => (
                      <tr key={c.cabinName}>
                        <td style={{ fontWeight: 600 }}>{c.cabinName}</td>
                        <td className="admin-num">{c.confirmedCount}</td>
                        <td className="admin-num">{lkr(c.confirmedValueLkr)}</td>
                        <td className="admin-num" style={{ fontWeight: 600 }}>{lkr(c.verifiedCollectedLkr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {reports.byStatus.map((s) => (
                  <div key={s.status} style={{ padding: '6px 10px', borderRadius: 6, background: '#f4f6f3', fontSize: 12 }}>
                    <strong>{s.status.replace('_', ' ')}:</strong> {s.count}
                  </div>
                ))}
              </div>
            </section>
          </div>

          <details className="admin-details">
            <summary>
              <span>Security &amp; Activity Log ({logs.length})</span>
              <span style={{ fontSize: 12, color: '#5b6d64', fontWeight: 500 }}>Click to expand</span>
            </summary>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>By</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td>{new Date(l.created_at).toLocaleString()}</td>
                      <td style={{ fontWeight: 600 }}>{l.action}</td>
                      <td>{l.actor_type}</td>
                      <td>{l.ip_address || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : null}
    </AdminShell>
  );
}
