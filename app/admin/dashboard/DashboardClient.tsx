'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, CalendarDays, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import AdminShell from '@/app/admin/_components/AdminShell';

interface OverviewData {
  today: string;
  metrics: {
    todayBookings: number;
    monthlyBookings: number;
    pendingRequests: number;
    confirmedBookings: number;
    monthlyBookingValueLkr: number;
    verifiedCollectedLkr: number;
    outstandingBalanceLkr: number;
  };
  revenueSeries: { month: string; collectedLkr: number }[];
  upcomingBookings: Array<{
    id: string;
    booking_reference: string;
    cabin_name: string;
    stay_type: string;
    check_in: string;
    check_out: string;
    customer_name: string;
    total_amount_lkr: number;
    verified_paid_lkr: number;
    booking_status: string;
    payment_status: string;
  }>;
  pendingRequests: Array<{
    id: string;
    booking_reference: string;
    cabin_name: string;
    stay_type: string;
    check_in: string;
    check_out: string;
    customer_name: string;
    customer_phone: string;
    total_amount_lkr: number;
    required_deposit_lkr: number;
    verified_paid_lkr: number;
    hold_expires_at: string | null;
  }>;
  recentPayments: Array<{
    id: string;
    amount_lkr: number;
    payment_date: string;
    method: string;
    reference_note: string | null;
    booking_id: string;
    booking_reference: string;
    customer_name: string;
  }>;
}

const lkr = (n: number) => `LKR ${new Intl.NumberFormat('en-LK').format(n)}`;

function paymentLabel(status: string) {
  if (status === 'PAID') return 'Paid';
  if (status === 'PARTIAL') return 'Part paid';
  return 'Unpaid';
}

export default function DashboardClient({
  username,
  csrfToken,
}: {
  username: string;
  csrfToken: string;
}) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState('');

  async function loadOverview() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/overview', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not load overview.');
        return;
      }
      setData(json);
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  const maxRev = Math.max(
    1,
    ...(data?.revenueSeries.map((r) => r.collectedLkr) ?? [1])
  );

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title="Overview"
      subtitle={
        lastUpdated
          ? `Today's check-ins, pending deposit slips, and verified payments · Updated ${lastUpdated}`
          : "Today's check-ins, pending deposit slips, and verified payments."
      }
      actions={
        <>
          <Link href="/admin/calendar" className="admin-btn admin-btn-dark">
            <CalendarDays size={16} aria-hidden="true" /> Open Calendar
          </Link>
          <button
            type="button"
            className="admin-btn admin-btn-secondary"
            onClick={() => void loadOverview()}
            disabled={loading}
          >
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        </>
      }
    >
      {error && (
        <div
          className="admin-alert admin-alert-error"
          role="alert"
          style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={16} aria-hidden="true" /> {error}
          </span>
          <button
            type="button"
            className="admin-btn admin-btn-secondary"
            style={{ minHeight: 36, padding: '6px 12px' }}
            onClick={() => void loadOverview()}
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="admin-card" aria-busy="true">
          Loading overview…
        </div>
      ) : data ? (
        <>
          <section className="admin-kpi-strip" aria-label="Key numbers">
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Waiting for deposit</span>
              <span className="admin-stat-value">{data.metrics.pendingRequests}</span>
              <span className="admin-stat-sub">Pending requests</span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Confirmed stays</span>
              <span className="admin-stat-value">{data.metrics.confirmedBookings}</span>
              <span className="admin-stat-sub">
                Today: {data.metrics.todayBookings} · This month: {data.metrics.monthlyBookings}
              </span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Collected payments</span>
              <span className="admin-stat-value">{lkr(data.metrics.verifiedCollectedLkr)}</span>
              <span className="admin-stat-sub">
                Month value: {lkr(data.metrics.monthlyBookingValueLkr)}
              </span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Balance due</span>
              <span className="admin-stat-value">{lkr(data.metrics.outstandingBalanceLkr)}</span>
              <span className="admin-stat-sub">From active bookings</span>
            </div>
          </section>

          <div className="admin-grid-2">
            <section className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2>Needs Verification</h2>
                <Link href="/admin/bookings?status=PENDING_PAYMENT" style={{ fontSize: 13, fontWeight: 600, color: '#36594b' }}>
                  All pending →
                </Link>
              </div>
              {data.pendingRequests.length === 0 ? (
                <p style={{ fontSize: 13, color: '#5b6d64' }}>
                  No pending requests right now. New guest requests appear here automatically.
                </p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Cabin &amp; Dates</th>
                        <th>Guest</th>
                        <th className="admin-num">Deposit</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.pendingRequests.map((b) => (
                        <tr key={b.id}>
                          <td style={{ fontWeight: 600 }}>{b.booking_reference}</td>
                          <td>
                            <div>{b.cabin_name} · {b.stay_type === 'day' ? 'Day' : 'Night'}</div>
                            <div style={{ fontSize: 12, color: '#5b6d64' }}>
                              {b.check_in}{b.check_out !== b.check_in ? ` → ${b.check_out}` : ''}
                            </div>
                          </td>
                          <td>
                            <div>{b.customer_name}</div>
                            <div style={{ fontSize: 12, color: '#5b6d64' }}>{b.customer_phone}</div>
                          </td>
                          <td className="admin-num">{lkr(b.required_deposit_lkr)}</td>
                          <td style={{ textAlign: 'right' }}>
                            <Link href={`/admin/bookings/${b.id}`} className="admin-btn admin-btn-secondary" style={{ minHeight: 36, padding: '6px 10px' }}>
                              Open <ArrowRight size={14} aria-hidden="true" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2>Upcoming Confirmed Stays</h2>
                <Link href="/admin/calendar" style={{ fontSize: 13, fontWeight: 600, color: '#36594b' }}>
                  Calendar →
                </Link>
              </div>
              {data.upcomingBookings.length === 0 ? (
                <p style={{ fontSize: 13, color: '#5b6d64' }}>No upcoming confirmed stays yet.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Cabin &amp; Dates</th>
                        <th>Guest</th>
                        <th className="admin-num">Payment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.upcomingBookings.map((b) => (
                        <tr key={b.id}>
                          <td>
                            <Link href={`/admin/bookings/${b.id}`} style={{ fontWeight: 600, textDecoration: 'underline' }}>
                              {b.booking_reference}
                            </Link>
                          </td>
                          <td>
                            <div>{b.cabin_name} · {b.stay_type === 'day' ? 'Day' : 'Night'}</div>
                            <div style={{ fontSize: 12, color: '#5b6d64' }}>
                              {b.check_in}{b.check_out !== b.check_in ? ` → ${b.check_out}` : ''}
                            </div>
                          </td>
                          <td>{b.customer_name}</td>
                          <td className="admin-num">
                            <span className={`status-pill status-${b.payment_status.toLowerCase()}`}>
                              {b.payment_status === 'PAID' ? (
                                <CheckCircle2 size={12} aria-hidden="true" />
                              ) : (
                                <Clock size={12} aria-hidden="true" />
                              )}
                              {paymentLabel(b.payment_status)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <div className="admin-grid-2">
            <section className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2>Monthly Collected</h2>
                <Link href="/admin/reports" style={{ fontSize: 13, fontWeight: 600, color: '#36594b' }}>
                  Reports →
                </Link>
              </div>
              {data.revenueSeries.length === 0 ? (
                <p style={{ fontSize: 13, color: '#5b6d64' }}>
                  No verified payments recorded yet.
                </p>
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {data.revenueSeries.map((pt) => (
                    <div key={pt.month} style={{ display: 'grid', gridTemplateColumns: '72px 1fr 116px', gap: 10, alignItems: 'center', fontSize: 13 }}>
                      <span style={{ fontWeight: 600 }}>{pt.month}</span>
                      <div style={{ height: 10, borderRadius: 999, background: '#e7ece8', overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${Math.max(4, Math.round((pt.collectedLkr / maxRev) * 100))}%`,
                            background: '#36594b',
                            borderRadius: 999,
                          }}
                        />
                      </div>
                      <span className="admin-num" style={{ fontWeight: 600 }}>
                        {lkr(pt.collectedLkr)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2>Recent Payments</h2>
                <Link href="/admin/bookings" style={{ fontSize: 13, fontWeight: 600, color: '#36594b' }}>
                  All bookings →
                </Link>
              </div>
              {data.recentPayments.length === 0 ? (
                <p style={{ fontSize: 13, color: '#5b6d64' }}>No payments verified yet.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Date</th>
                        <th>Method</th>
                        <th className="admin-num">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentPayments.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <Link href={`/admin/bookings/${p.booking_id}`} style={{ fontWeight: 600, textDecoration: 'underline' }}>
                              {p.booking_reference}
                            </Link>
                          </td>
                          <td>{p.payment_date}</td>
                          <td>{p.method.replace('_', ' ')}</td>
                          <td className="admin-num" style={{ fontWeight: 600 }}>{lkr(p.amount_lkr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </AdminShell>
  );
}
