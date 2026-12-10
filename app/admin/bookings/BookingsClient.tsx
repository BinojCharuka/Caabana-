'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Search } from 'lucide-react';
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
  source: string;
}

const lkr = (n: number) => `LKR ${new Intl.NumberFormat('en-LK').format(n)}`;

function statusClass(status: string) {
  const s = status.toLowerCase();
  if (s === 'confirmed' || s === 'paid') return 'status-confirmed';
  if (s === 'pending_payment' || s === 'partial') return 'status-pending';
  return 'status-cancelled';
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
  const [queryText, setQueryText] = useState('');
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ status, q: queryText });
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
  }, [queryText, status]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title="Bookings & Payment Verification"
      subtitle="Track requests, manage deposit requirements, verify bank slips, and confirm stays."
      actions={
        <Link href="/admin/calendar" className="admin-btn admin-btn-primary">
          New Booking in Calendar
        </Link>
      }
    >
      <section className="admin-card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[
              ['ALL', 'All'],
              ['PENDING_PAYMENT', 'Pending'],
              ['CONFIRMED', 'Confirmed'],
              ['CANCELLED', 'Cancelled'],
              ['EXPIRED', 'Expired'],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`admin-btn ${status === val ? 'admin-btn-dark' : 'admin-btn-secondary'}`}
                onClick={() => setStatus(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadBookings();
            }}
            style={{ display: 'flex', gap: 8, minWidth: 260 }}
          >
            <input
              type="search"
              aria-label="Search booking reference, name or phone"
              placeholder="Search KBN-…, name, phone"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              style={{
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid rgb(36 51 47 / 20%)',
                flex: 1,
              }}
            />
            <button type="submit" className="admin-btn admin-btn-secondary" aria-label="Search">
              <Search size={16} />
            </button>
          </form>
        </div>
      </section>

      {error && (
        <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 18 }}>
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
                  <th>Reference</th>
                  <th>Cabin &amp; Stay</th>
                  <th>Dates</th>
                  <th>Guest</th>
                  <th>Total</th>
                  <th>Deposit / Paid</th>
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
                      {b.cabin_name} ({b.stay_type})
                    </td>
                    <td>
                      {b.check_in}
                      {b.check_out !== b.check_in ? ` → ${b.check_out}` : ''}
                    </td>
                    <td>
                      <div>{b.customer_name}</div>
                      <div style={{ fontSize: 12, color: '#5b6d64' }}>{b.customer_phone}</div>
                    </td>
                    <td>{lkr(b.total_amount_lkr)}</td>
                    <td>
                      <div>Req: {lkr(b.required_deposit_lkr)}</div>
                      <div style={{ fontSize: 12, color: '#166534', fontWeight: 600 }}>
                        Paid: {lkr(b.verified_paid_lkr)}
                      </div>
                    </td>
                    <td>
                      <span className={`status-pill ${statusClass(b.booking_status)}`}>
                        {b.booking_status.replace('_', ' ')}
                      </span>
                    </td>
                    <td>
                      <span className={`status-pill ${statusClass(b.payment_status)}`}>
                        {b.payment_status}
                      </span>
                    </td>
                    <td>
                      <Link
                        href={`/admin/bookings/${b.id}`}
                        className="admin-btn admin-btn-secondary"
                        style={{ minHeight: 38, padding: '6px 12px' }}
                      >
                        Manage <ArrowRight size={14} aria-hidden="true" />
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
