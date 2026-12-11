'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Clock, Search, XCircle } from 'lucide-react';
import AdminShell from '@/app/admin/_components/AdminShell';

interface BookingRow {
  id: string;
  booking_reference: string;
  cabin_name: string;
  stay_type: string;
  check_in: string;
  check_out: string;
  nights: number;
  customer_name: string;
  customer_phone: string;
  total_amount_lkr: number;
  required_deposit_lkr: number;
  verified_paid_lkr: number;
  remaining_balance_lkr: number;
  booking_status: string;
  payment_status: string;
}

const lkr = (n: number) => `LKR ${new Intl.NumberFormat('en-LK').format(n)}`;

function statusClass(status: string) {
  const s = status.toLowerCase();
  if (s === 'confirmed' || s === 'paid') return 'status-confirmed';
  if (s === 'pending_payment' || s === 'partial') return 'status-pending';
  return 'status-cancelled';
}

function bookingStatusText(status: string) {
  if (status === 'PENDING_PAYMENT') return 'Waiting deposit';
  if (status === 'CONFIRMED') return 'Confirmed';
  if (status === 'CANCELLED') return 'Cancelled';
  if (status === 'EXPIRED') return 'Expired';
  return status;
}

function paymentStatusText(status: string) {
  if (status === 'PAID') return 'Paid';
  if (status === 'PARTIAL') return 'Part paid';
  if (status === 'UNPAID') return 'Unpaid';
  return status;
}

export default function BookingsClient({
  username,
  csrfToken,
  initialStatus = 'ALL',
}: {
  username: string;
  csrfToken: string;
  initialStatus?: string;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [sortBy, setSortBy] = useState<'created_at' | 'check_in'>('created_at');
  const [queryText, setQueryText] = useState('');
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ status, q: queryText, sort: sortBy });
      const res = await fetch(`/api/admin/bookings?${params.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to load bookings.');
        return;
      }
      setBookings(json.bookings || []);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, [queryText, sortBy, status]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title="Bookings"
      subtitle="Verify guest bank slips, record payments, and confirm stays."
      actions={
        <Link href="/admin/calendar" className="admin-btn admin-btn-primary">
          Add Booking
        </Link>
      }
    >
      <section className="admin-card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[
              ['ALL', 'All'],
              ['PENDING_PAYMENT', 'Waiting deposit'],
              ['CONFIRMED', 'Confirmed'],
              ['CANCELLED', 'Cancelled'],
              ['EXPIRED', 'Expired'],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`admin-btn ${status === val ? 'admin-btn-dark' : 'admin-btn-secondary'}`}
                style={{ minHeight: 38, padding: '6px 12px' }}
                onClick={() => setStatus(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label="Sort bookings"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'created_at' | 'check_in')}
              style={{
                minHeight: 40,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid rgb(36 51 47 / 20%)',
                background: '#fff',
                fontSize: 13,
              }}
            >
              <option value="created_at">Sort: Newest first</option>
              <option value="check_in">Sort: Check-in date</option>
            </select>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadBookings();
              }}
              style={{ display: 'flex', gap: 8, minWidth: 230 }}
            >
              <input
                type="search"
                aria-label="Search booking code, name or phone"
                placeholder="Search KBN code, name, phone"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                style={{
                  minHeight: 40,
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid rgb(36 51 47 / 20%)',
                  flex: 1,
                  fontSize: 13,
                }}
              />
              <button type="submit" className="admin-btn admin-btn-secondary" style={{ minHeight: 40 }} aria-label="Search">
                <Search size={16} />
              </button>
            </form>
          </div>
        </div>
      </section>

      {error && (
        <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      <section className="admin-card">
        {loading ? (
          <p aria-busy="true">Loading bookings…</p>
        ) : bookings.length === 0 ? (
          <p style={{ fontSize: 14, color: '#5b6d64' }}>
            No bookings match this filter.
          </p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Cabin &amp; Dates</th>
                  <th>Guest</th>
                  <th className="admin-num">Total</th>
                  <th className="admin-num">Paid / Deposit</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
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
                    <td className="admin-num">{lkr(b.total_amount_lkr)}</td>
                    <td className="admin-num">
                      <div style={{ fontWeight: 600 }}>{lkr(b.verified_paid_lkr)}</div>
                      <div style={{ fontSize: 12, color: '#5b6d64' }}>of {lkr(b.required_deposit_lkr)}</div>
                    </td>
                    <td>
                      <span className={`status-pill ${statusClass(b.booking_status)}`}>
                        {b.booking_status === 'CONFIRMED' ? (
                          <CheckCircle2 size={12} aria-hidden="true" />
                        ) : b.booking_status === 'PENDING_PAYMENT' ? (
                          <Clock size={12} aria-hidden="true" />
                        ) : (
                          <XCircle size={12} aria-hidden="true" />
                        )}
                        {bookingStatusText(b.booking_status)}
                      </span>
                    </td>
                    <td>
                      <span className={`status-pill ${statusClass(b.payment_status)}`}>
                        {paymentStatusText(b.payment_status)}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/admin/bookings/${b.id}`}
                        className="admin-btn admin-btn-secondary"
                        style={{ minHeight: 36, padding: '6px 12px' }}
                      >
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
    </AdminShell>
  );
}
