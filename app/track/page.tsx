'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, MessageCircle, Search, XCircle } from 'lucide-react';
import '@/app/admin/admin.css';

interface TrackedBooking {
  bookingReference: string;
  cabinName: string;
  stayType: 'day' | 'overnight';
  checkIn: string;
  checkOut: string;
  nights: number;
  guestsCount: number;
  bookingStatus: string;
  paymentStatus: string;
  totalAmountLkr: number;
  requiredDepositLkr: number;
  verifiedPaidLkr: number;
  remainingBalanceLkr: number;
  holdExpiresAt: string | null;
  instructions: string;
  restrictions: string;
  checkInTime: string;
  checkOutTime: string;
}

interface BankDetails {
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  bankBranch: string;
}

const lkr = (n: number) => `LKR ${new Intl.NumberFormat('en-LK').format(n)}`;

function bookingStatusLabel(status: string) {
  if (status === 'CONFIRMED') return 'Confirmed';
  if (status === 'PENDING_PAYMENT') return 'Waiting for deposit';
  if (status === 'CANCELLED') return 'Cancelled';
  if (status === 'EXPIRED') return 'Expired';
  return status.replace('_', ' ');
}

export default function TrackBookingPage() {
  const [bookingReference, setBookingReference] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    booking: TrackedBooking;
    bankDetails: BankDetails | null;
    whatsappUrl: string | null;
  } | null>(null);

  useEffect(() => {
    const refParam = new URLSearchParams(window.location.search).get('ref');
    if (refParam) {
      setBookingReference(refParam.toUpperCase());
    }
  }, []);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await fetch('/api/bookings/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingReference, phoneNumber }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Unable to find a matching booking.');
        return;
      }
      setResult(json);
    } catch {
      setError('Unable to reach server. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="admin-login-page">
      <div className="admin-login-card" style={{ maxWidth: 620 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              fontWeight: 600,
              color: '#36594b',
              minHeight: 44,
            }}
          >
            <ArrowLeft size={15} aria-hidden="true" /> Back to Caabana
          </Link>
          <span className="admin-badge" style={{ background: '#e7ece8', color: '#24332f' }}>
            Track My Booking
          </span>
        </div>

        <h1>Check your reservation</h1>
        <p>
          Enter your booking code and registered phone number to view stay status, verified payments, and remaining balance.
        </p>

        <form onSubmit={handleLookup} className="admin-form-grid" style={{ marginBottom: 18 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
            <div className="admin-field">
              <label htmlFor="track-ref">Booking reference</label>
              <input
                id="track-ref"
                required
                value={bookingReference}
                onChange={(e) => setBookingReference(e.target.value.toUpperCase())}
                placeholder="KBN-2026-00841"
              />
            </div>
            <div className="admin-field">
              <label htmlFor="track-phone">Registered phone number</label>
              <input
                id="track-phone"
                type="tel"
                autoComplete="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+94 77 123 4567"
              />
            </div>
          </div>
          <button type="submit" className="admin-btn admin-btn-primary" disabled={loading}>
            <Search size={16} aria-hidden="true" />
            {loading ? 'Checking…' : 'Track Booking'}
          </button>
        </form>

        {error && (
          <div className="admin-alert admin-alert-error" role="alert" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div role="status" style={{ display: 'grid', gap: 14, borderTop: '1px solid rgb(36 51 47 / 12%)', paddingTop: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: 18 }}>{result.booking.bookingReference}</strong>
              <span
                className={`status-pill ${
                  result.booking.bookingStatus === 'CONFIRMED'
                    ? 'status-confirmed'
                    : result.booking.bookingStatus === 'PENDING_PAYMENT'
                    ? 'status-pending'
                    : 'status-cancelled'
                }`}
              >
                {result.booking.bookingStatus === 'CONFIRMED' ? (
                  <CheckCircle2 size={13} aria-hidden="true" />
                ) : result.booking.bookingStatus === 'PENDING_PAYMENT' ? (
                  <Clock size={13} aria-hidden="true" />
                ) : (
                  <XCircle size={13} aria-hidden="true" />
                )}
                {bookingStatusLabel(result.booking.bookingStatus)}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, fontSize: 13, background: '#f6f8f6', padding: 14, borderRadius: 12 }}>
              <div><strong>Cabin:</strong> {result.booking.cabinName} ({result.booking.stayType})</div>
              <div>
                <strong>Dates:</strong> {result.booking.checkIn}
                {result.booking.checkOut !== result.booking.checkIn ? ` → ${result.booking.checkOut}` : ''}
              </div>
              <div><strong>Nights:</strong> {result.booking.nights}</div>
              <div><strong>Guests:</strong> {result.booking.guestsCount}</div>
              <div><strong>Check-in / Out:</strong> {result.booking.checkInTime} – {result.booking.checkOutTime}</div>
              <div><strong>Payment Status:</strong> {result.booking.paymentStatus}</div>
              <div><strong>Total Amount:</strong> {lkr(result.booking.totalAmountLkr)}</div>
              <div><strong>Required Deposit:</strong> {lkr(result.booking.requiredDepositLkr)}</div>
              <div><strong>Verified Paid:</strong> {lkr(result.booking.verifiedPaidLkr)}</div>
              <div><strong>Remaining Balance:</strong> {lkr(result.booking.remainingBalanceLkr)}</div>
            </div>

            <div style={{ fontSize: 13, lineHeight: 1.55, color: '#3b4b43' }}>
              <p><strong>Instructions:</strong> {result.booking.instructions}</p>
              <p style={{ marginTop: 6 }}><strong>Guidelines:</strong> {result.booking.restrictions}</p>
            </div>

            {result.bankDetails && (
              <div style={{ padding: 14, borderRadius: 12, background: '#e7ece8', fontSize: 13, display: 'grid', gap: 4 }}>
                <strong>Bank Deposit Details</strong>
                <div>Bank: {result.bankDetails.bankName} ({result.bankDetails.bankBranch})</div>
                <div>Account Holder: {result.bankDetails.accountHolder}</div>
                <div>Account Number: <code>{result.bankDetails.accountNumber}</code></div>
                <div>Reference to include: <strong>{result.booking.bookingReference}</strong></div>
              </div>
            )}

            {result.whatsappUrl && (
              <a
                href={result.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="admin-btn admin-btn-dark"
              >
                <MessageCircle size={16} aria-hidden="true" /> Send Payment Receipt via WhatsApp
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
