'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, CreditCard, XCircle } from 'lucide-react';
import AdminShell from '@/app/admin/_components/AdminShell';

interface BookingDetail {
  id: string;
  booking_reference: string;
  cabin_name: string;
  stay_type: string;
  check_in: string;
  check_out: string;
  nights: number;
  guests_count: number;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  special_requests: string | null;
  total_amount_lkr: number;
  required_deposit_lkr: number;
  verified_paid_lkr: number;
  booking_status: string;
  payment_status: string;
  hold_expires_at: string | null;
  internal_notes: string | null;
  created_at: string;
}

interface PaymentRecord {
  id: string;
  amount_lkr: number;
  payment_date: string;
  method: string;
  reference_note: string | null;
  internal_note: string | null;
  created_at: string;
}

interface AuditRecord {
  id: string;
  action: string;
  actor_type: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

const lkr = (n: number) => `LKR ${new Intl.NumberFormat('en-LK').format(n)}`;
const todayIso = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());

export default function BookingDetailClient({
  bookingId,
  username,
  csrfToken,
}: {
  bookingId: string;
  username: string;
  csrfToken: string;
}) {
  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [auditTrail, setAuditTrail] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Payment form
  const [amountLkr, setAmountLkr] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIso);
  const [method, setMethod] = useState<'BANK_DEPOSIT' | 'BANK_TRANSFER' | 'CASH'>('BANK_DEPOSIT');
  const [referenceNote, setReferenceNote] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  // Deposit & notes edit
  const [depositEdit, setDepositEdit] = useState('');
  const [notesEdit, setNotesEdit] = useState('');
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Unable to load booking.');
        return;
      }
      setBooking(json.booking);
      setPayments(json.payments || []);
      setAuditTrail(json.auditTrail || []);
      setDepositEdit(String(json.booking.required_deposit_lkr));
      setNotesEdit(json.booking.internal_notes || '');
      const remaining = Math.max(
        0,
        json.booking.total_amount_lkr - json.booking.verified_paid_lkr
      );
      const depositShortfall = Math.max(
        0,
        json.booking.required_deposit_lkr - json.booking.verified_paid_lkr
      );
      setAmountLkr(String(depositShortfall > 0 ? depositShortfall : remaining));
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}/payments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          amountLkr: Number(amountLkr),
          paymentDate,
          method,
          referenceNote,
          internalNote,
          idempotencyKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to record payment.');
        return;
      }
      setReferenceNote('');
      setInternalNote('');
      setIdempotencyKey(crypto.randomUUID());
      setNotice('Verified payment recorded in the immutable ledger.');
      await loadDetail();
    } catch {
      setError('Network error recording payment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(action: 'confirm' | 'cancel' | 'update') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(
          action === 'update'
            ? {
                action: 'update',
                requiredDepositLkr: Number(depositEdit),
                internalNotes: notesEdit,
              }
            : { action }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Action failed.');
        return;
      }
      setNotice(
        action === 'confirm'
          ? 'Booking confirmed and calendar updated.'
          : action === 'cancel'
          ? 'Booking cancelled and dates released.'
          : 'Booking deposit requirement and notes updated.'
      );
      await loadDetail();
    } catch {
      setError('Network error updating booking.');
    } finally {
      setBusy(false);
    }
  }

  const remaining = booking
    ? Math.max(0, booking.total_amount_lkr - booking.verified_paid_lkr)
    : 0;

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title={booking ? `Booking ${booking.booking_reference}` : 'Booking Details'}
      subtitle="Verify bank receipts, adjust required deposit, and execute transaction-safe confirmation."
      actions={
        <Link href="/admin/bookings" className="admin-btn admin-btn-secondary">
          <ArrowLeft size={16} aria-hidden="true" /> All Bookings
        </Link>
      }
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

      {loading && !booking ? (
        <div className="admin-card" aria-busy="true">Loading booking…</div>
      ) : booking ? (
        <>
          <section className="admin-stats-grid">
            <div className="admin-stat">
              <span className="admin-stat-label">Booking Status</span>
              <span className="admin-stat-value" style={{ fontSize: 20 }}>
                {booking.booking_status.replace('_', ' ')}
              </span>
              <span className="admin-stat-sub">
                {booking.cabin_name} · {booking.stay_type}
              </span>
            </div>
            <div className="admin-stat">
              <span className="admin-stat-label">Total Amount</span>
              <span className="admin-stat-value">{lkr(booking.total_amount_lkr)}</span>
              <span className="admin-stat-sub">
                {booking.check_in}
                {booking.check_out !== booking.check_in ? ` → ${booking.check_out}` : ''} ({booking.nights} nights)
              </span>
            </div>
            <div className="admin-stat">
              <span className="admin-stat-label">Required Deposit</span>
              <span className="admin-stat-value">{lkr(booking.required_deposit_lkr)}</span>
              <span className="admin-stat-sub">Verified: {lkr(booking.verified_paid_lkr)}</span>
            </div>
            <div className="admin-stat">
              <span className="admin-stat-label">Remaining Balance</span>
              <span className="admin-stat-value">{lkr(remaining)}</span>
              <span className="admin-stat-sub">Payment: {booking.payment_status}</span>
            </div>
          </section>

          <div className="admin-grid-2">
            <section className="admin-card">
              <h2 style={{ marginBottom: 14 }}>Guest &amp; Confirmation Controls</h2>
              <div style={{ display: 'grid', gap: 8, fontSize: 13, marginBottom: 18 }}>
                <div><strong>Customer:</strong> {booking.customer_name}</div>
                <div><strong>Phone:</strong> {booking.customer_phone}</div>
                <div><strong>Email:</strong> {booking.customer_email || '—'}</div>
                <div><strong>Guests:</strong> {booking.guests_count}</div>
                <div><strong>Special requests:</strong> {booking.special_requests || 'None'}</div>
                {booking.hold_expires_at && (
                  <div><strong>Hold expires:</strong> {new Date(booking.hold_expires_at).toLocaleString()}</div>
                )}
              </div>

              <div className="admin-form-grid" style={{ borderTop: '1px solid rgb(36 51 47 / 10%)', paddingTop: 16 }}>
                <div className="admin-field">
                  <label htmlFor="req-deposit">Required deposit (LKR)</label>
                  <input
                    id="req-deposit"
                    type="number"
                    min={0}
                    max={booking.total_amount_lkr}
                    value={depositEdit}
                    onChange={(e) => setDepositEdit(e.target.value)}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="internal-notes">Internal admin notes (never shown to customer)</label>
                  <textarea
                    id="internal-notes"
                    rows={2}
                    value={notesEdit}
                    onChange={(e) => setNotesEdit(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    disabled={busy}
                    onClick={() => void handleAction('update')}
                  >
                    Save Deposit &amp; Notes
                  </button>
                  {booking.booking_status === 'PENDING_PAYMENT' && (
                    <button
                      type="button"
                      className="admin-btn admin-btn-primary"
                      disabled={busy || booking.verified_paid_lkr < booking.required_deposit_lkr}
                      onClick={() => void handleAction('confirm')}
                    >
                      <CheckCircle2 size={16} aria-hidden="true" /> Confirm Booking
                    </button>
                  )}
                  {booking.booking_status !== 'CANCELLED' && (
                    <button
                      type="button"
                      className="admin-btn admin-btn-danger"
                      disabled={busy}
                      onClick={() => void handleAction('cancel')}
                    >
                      <XCircle size={16} aria-hidden="true" /> Cancel Booking
                    </button>
                  )}
                </div>
                {booking.booking_status === 'PENDING_PAYMENT' &&
                  booking.verified_paid_lkr < booking.required_deposit_lkr && (
                    <p style={{ fontSize: 12, color: '#92400e' }}>
                      Verify at least {lkr(booking.required_deposit_lkr - booking.verified_paid_lkr)} more before confirming this booking.
                    </p>
                  )}
              </div>
            </section>

            <section className="admin-card">
              <h2 style={{ marginBottom: 14 }}>Record Verified Bank / Cash Payment</h2>
              {remaining <= 0 || booking.booking_status === 'CANCELLED' ? (
                <p style={{ fontSize: 13, color: '#5b6d64' }}>
                  {booking.booking_status === 'CANCELLED'
                    ? 'Payments cannot be recorded for cancelled bookings.'
                    : 'This booking is paid in full.'}
                </p>
              ) : (
                <form onSubmit={handleRecordPayment} className="admin-form-grid">
                  <div className="admin-field">
                    <label htmlFor="pay-amt">Verified amount (LKR)</label>
                    <input
                      id="pay-amt"
                      type="number"
                      min={1}
                      max={remaining}
                      required
                      value={amountLkr}
                      onChange={(e) => setAmountLkr(e.target.value)}
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor="pay-date">Payment date</label>
                    <input
                      id="pay-date"
                      type="date"
                      required
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor="pay-method">Method</label>
                    <select
                      id="pay-method"
                      value={method}
                      onChange={(e) => setMethod(e.target.value as typeof method)}
                    >
                      <option value="BANK_DEPOSIT">Bank Deposit</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CASH">Cash</option>
                    </select>
                  </div>
                  <div className="admin-field">
                    <label htmlFor="pay-ref">Bank slip / receipt reference</label>
                    <input
                      id="pay-ref"
                      value={referenceNote}
                      onChange={(e) => setReferenceNote(e.target.value)}
                      placeholder="Slip # or WhatsApp confirmation ref"
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor="pay-note">Internal verification note</label>
                    <input
                      id="pay-note"
                      value={internalNote}
                      onChange={(e) => setInternalNote(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="admin-btn admin-btn-dark" disabled={busy}>
                    <CreditCard size={16} aria-hidden="true" />
                    {busy ? 'Recording…' : 'Verify & Record Payment'}
                  </button>
                </form>
              )}
            </section>
          </div>

          <div className="admin-grid-2">
            <section className="admin-card">
              <h2 style={{ marginBottom: 12 }}>Immutable Payment History</h2>
              {payments.length === 0 ? (
                <p style={{ fontSize: 13, color: '#5b6d64' }}>No verified payments recorded yet.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Method</th>
                        <th>Amount</th>
                        <th>Reference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td>{p.payment_date}</td>
                          <td>{p.method.replace('_', ' ')}</td>
                          <td style={{ fontWeight: 600 }}>{lkr(p.amount_lkr)}</td>
                          <td>{p.reference_note || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="admin-card">
              <h2 style={{ marginBottom: 12 }}>Booking Audit Trail</h2>
              {auditTrail.length === 0 ? (
                <p style={{ fontSize: 13, color: '#5b6d64' }}>No audit events recorded.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Action</th>
                        <th>Actor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditTrail.map((a) => (
                        <tr key={a.id}>
                          <td style={{ fontSize: 12 }}>{new Date(a.created_at).toLocaleString()}</td>
                          <td style={{ fontWeight: 600 }}>{a.action}</td>
                          <td>{a.actor_type}</td>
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
