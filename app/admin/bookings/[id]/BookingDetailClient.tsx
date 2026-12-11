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
}

interface PaymentRecord {
  id: string;
  amount_lkr: number;
  payment_date: string;
  method: string;
  reference_note: string | null;
  internal_note: string | null;
}

interface AuditRecord {
  id: string;
  action: string;
  actor_type: string;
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

  const [amountLkr, setAmountLkr] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIso);
  const [method, setMethod] = useState<'BANK_DEPOSIT' | 'BANK_TRANSFER' | 'CASH'>('BANK_DEPOSIT');
  const [referenceNote, setReferenceNote] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [depositEdit, setDepositEdit] = useState('');
  const [notesEdit, setNotesEdit] = useState('');
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancellationReason, setCancellationReason] = useState('');
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}`, { cache: 'no-store' });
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
      const remaining = Math.max(0, json.booking.total_amount_lkr - json.booking.verified_paid_lkr);
      const depositShortfall = Math.max(0, json.booking.required_deposit_lkr - json.booking.verified_paid_lkr);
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
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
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
      setNotice('Payment recorded.');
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
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify(
          action === 'update'
            ? { action: 'update', requiredDepositLkr: Number(depositEdit), internalNotes: notesEdit }
            : action === 'cancel'
            ? { action: 'cancel', cancellationReason: cancellationReason.trim() || undefined }
            : { action }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Action failed.');
        return;
      }
      setConfirmCancelOpen(false);
      setCancellationReason('');
      setNotice(
        action === 'confirm'
          ? 'Booking confirmed and added to the calendar.'
          : action === 'cancel'
          ? 'Booking cancelled and dates released.'
          : 'Deposit requirement and notes saved.'
      );
      await loadDetail();
    } catch {
      setError('Network error updating booking.');
    } finally {
      setBusy(false);
    }
  }

  const remaining = booking ? Math.max(0, booking.total_amount_lkr - booking.verified_paid_lkr) : 0;

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title={booking ? `Booking ${booking.booking_reference}` : 'Booking Details'}
      subtitle={
        booking
          ? `${booking.cabin_name} · ${booking.check_in}${booking.check_out !== booking.check_in ? ` → ${booking.check_out}` : ''}`
          : 'Verify payment slip and confirm reservation.'
      }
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
          <section className="admin-kpi-strip" aria-label="Booking summary">
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Status</span>
              <span className="admin-stat-value" style={{ fontSize: 20 }}>
                {booking.booking_status === 'PENDING_PAYMENT' ? 'Waiting deposit' : booking.booking_status}
              </span>
              <span className="admin-stat-sub">
                {booking.stay_type === 'day' ? 'Day retreat' : `${booking.nights} night(s)`}
              </span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Total</span>
              <span className="admin-stat-value">{lkr(booking.total_amount_lkr)}</span>
              <span className="admin-stat-sub">{booking.guests_count} guest(s)</span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Verified Paid</span>
              <span className="admin-stat-value">{lkr(booking.verified_paid_lkr)}</span>
              <span className="admin-stat-sub">Deposit needed: {lkr(booking.required_deposit_lkr)}</span>
            </div>
            <div className="admin-kpi-cell">
              <span className="admin-stat-label">Balance Due</span>
              <span className="admin-stat-value">{lkr(remaining)}</span>
              <span className="admin-stat-sub">Payment: {booking.payment_status}</span>
            </div>
          </section>

          <div className="admin-grid-2">
            <section className="admin-card">
              <h2 style={{ marginBottom: 12 }}>Guest &amp; Confirmation</h2>
              <div style={{ display: 'grid', gap: 7, fontSize: 13, marginBottom: 16 }}>
                <div><strong>Name:</strong> {booking.customer_name}</div>
                <div><strong>Phone:</strong> {booking.customer_phone}</div>
                <div><strong>Email:</strong> {booking.customer_email || '—'}</div>
                <div><strong>Special request:</strong> {booking.special_requests || 'None'}</div>
                {booking.hold_expires_at && (
                  <div><strong>Hold expires:</strong> {new Date(booking.hold_expires_at).toLocaleString()}</div>
                )}
              </div>

              <div className="admin-form-grid" style={{ borderTop: '1px solid rgb(36 51 47 / 10%)', paddingTop: 14 }}>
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
                  <label htmlFor="internal-notes">Private admin note</label>
                  <textarea
                    id="internal-notes"
                    rows={2}
                    value={notesEdit}
                    onChange={(e) => setNotesEdit(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    disabled={busy}
                    onClick={() => void handleAction('update')}
                  >
                    Save Deposit &amp; Note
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
                  {booking.booking_status !== 'CANCELLED' && !confirmCancelOpen && (
                    <button
                      type="button"
                      className="admin-btn admin-btn-danger"
                      disabled={busy}
                      onClick={() => setConfirmCancelOpen(true)}
                    >
                      <XCircle size={16} aria-hidden="true" /> Cancel Booking
                    </button>
                  )}
                </div>
                {confirmCancelOpen && booking.booking_status !== 'CANCELLED' && (
                  <div
                    role="region"
                    aria-label="Confirm booking cancellation"
                    style={{
                      marginTop: 4,
                      padding: 12,
                      borderRadius: 10,
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <p style={{ fontSize: 13, color: '#991b1b', fontWeight: 600 }}>
                      Cancel {booking.booking_reference}? This will release the cabin dates immediately.
                    </p>
                    <div className="admin-field">
                      <label htmlFor="cancel-reason">Cancellation reason (optional)</label>
                      <input
                        id="cancel-reason"
                        value={cancellationReason}
                        onChange={(e) => setCancellationReason(e.target.value)}
                        placeholder="Guest requested cancellation / deposit timeout"
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="admin-btn admin-btn-danger"
                        disabled={busy}
                        onClick={() => void handleAction('cancel')}
                      >
                        Confirm Cancellation
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-secondary"
                        disabled={busy}
                        onClick={() => {
                          setConfirmCancelOpen(false);
                          setCancellationReason('');
                        }}
                      >
                        Keep Booking
                      </button>
                    </div>
                  </div>
                )}
                {booking.booking_status === 'PENDING_PAYMENT' &&
                  booking.verified_paid_lkr < booking.required_deposit_lkr && (
                    <p style={{ fontSize: 12, color: '#854d0e' }}>
                      Record at least {lkr(booking.required_deposit_lkr - booking.verified_paid_lkr)} more on the right to unlock Confirm Booking.
                    </p>
                  )}
              </div>
            </section>

            <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
              <section className="admin-card">
                <h2 style={{ marginBottom: 12 }}>Record Verified Payment</h2>
                {remaining <= 0 || booking.booking_status === 'CANCELLED' ? (
                  <p style={{ fontSize: 13, color: '#5b6d64' }}>
                    {booking.booking_status === 'CANCELLED'
                      ? 'This booking is cancelled.'
                      : 'Paid in full.'}
                  </p>
                ) : (
                  <form onSubmit={handleRecordPayment} className="admin-form-grid">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className="admin-field">
                        <label htmlFor="pay-amt">Amount (LKR)</label>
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
                        <label htmlFor="pay-date">Date</label>
                        <input
                          id="pay-date"
                          type="date"
                          required
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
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
                        <label htmlFor="pay-ref">Slip / WhatsApp ref</label>
                        <input
                          id="pay-ref"
                          value={referenceNote}
                          onChange={(e) => setReferenceNote(e.target.value)}
                          placeholder="Optional ref"
                        />
                      </div>
                    </div>
                    <button type="submit" className="admin-btn admin-btn-dark" disabled={busy}>
                      <CreditCard size={16} aria-hidden="true" />
                      {busy ? 'Saving…' : 'Verify & Record Payment'}
                    </button>
                  </form>
                )}
              </section>

              <section className="admin-card">
                <h2 style={{ marginBottom: 10 }}>Payment History</h2>
                {payments.length === 0 ? (
                  <p style={{ fontSize: 13, color: '#5b6d64' }}>No payments recorded yet.</p>
                ) : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Method</th>
                          <th>Ref</th>
                          <th className="admin-num">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {payments.map((p) => (
                          <tr key={p.id}>
                            <td>{p.payment_date}</td>
                            <td>{p.method.replace('_', ' ')}</td>
                            <td>{p.reference_note || '—'}</td>
                            <td className="admin-num" style={{ fontWeight: 600 }}>{lkr(p.amount_lkr)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          </div>

          <details className="admin-details">
            <summary>
              <span>Activity Log ({auditTrail.length})</span>
              <span style={{ fontSize: 12, color: '#5b6d64', fontWeight: 500 }}>Click to expand</span>
            </summary>
            {auditTrail.length === 0 ? (
              <p style={{ fontSize: 13, color: '#5b6d64' }}>No activity recorded.</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Action</th>
                      <th>By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditTrail.map((a) => (
                      <tr key={a.id}>
                        <td>{new Date(a.created_at).toLocaleString()}</td>
                        <td style={{ fontWeight: 600 }}>{a.action}</td>
                        <td>{a.actor_type}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </details>
        </>
      ) : null}
    </AdminShell>
  );
}
