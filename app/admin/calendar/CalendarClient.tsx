'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import AdminShell from '@/app/admin/_components/AdminShell';

type ViewMode = 'month' | 'week' | 'day';

interface CalendarBooking {
  id: string;
  booking_reference: string;
  cabin_id: number;
  cabin_name: string;
  stay_type: 'day' | 'overnight';
  check_in: string;
  check_out: string;
  effective_end_date: string;
  nights: number;
  customer_name: string;
  customer_phone: string;
  guests_count: number;
  total_amount_lkr: number;
  required_deposit_lkr: number;
  verified_paid_lkr: number;
  booking_status: 'CONFIRMED' | 'PENDING_PAYMENT';
  payment_status: string;
  hold_expires_at?: string | null;
}

interface CalendarResponse {
  start: string;
  end: string;
  cabins: Array<{
    id: number;
    slug: string;
    name: string;
    dayPriceLkr: number;
    nightPriceLkr: number;
    maxGuests: number;
  }>;
  settings: {
    checkInTime: string;
    checkOutTime: string;
    dayStartTime: string;
    dayEndTime: string;
  };
  confirmedBookings: CalendarBooking[];
  pendingHolds: CalendarBooking[];
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

function startOfWeek(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun
  return addDays(iso, -day);
}

function monthGridDates(anchorIso: string): { start: string; end: string; days: string[]; monthLabel: string } {
  const [y, m] = anchorIso.split('-').map(Number);
  const firstOfMonth = `${y}-${String(m).padStart(2, '0')}-01`;
  const gridStart = startOfWeek(firstOfMonth);
  const days: string[] = [];
  for (let i = 0; i < 42; i++) {
    days.push(addDays(gridStart, i));
  }
  const monthLabel = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
  return { start: gridStart, end: addDays(gridStart, 42), days, monthLabel };
}

const lkr = (n: number) => `LKR ${new Intl.NumberFormat('en-LK').format(n)}`;

export default function CalendarClient({
  username,
  csrfToken,
}: {
  username: string;
  csrfToken: string;
}) {
  const [view, setView] = useState<ViewMode>('month');
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [selected, setSelected] = useState<CalendarBooking | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Manual booking form state
  const [cabin, setCabin] = useState('bliss');
  const [stayType, setStayType] = useState<'overnight' | 'day'>('overnight');
  const [checkIn, setCheckIn] = useState(todayIso);
  const [checkOut, setCheckOut] = useState(() => addDays(todayIso(), 1));
  const [guestsCount, setGuestsCount] = useState('2');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [requiredDeposit, setRequiredDeposit] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const range = useMemo(() => {
    if (view === 'month') {
      return monthGridDates(anchorDate);
    }
    if (view === 'week') {
      const s = startOfWeek(anchorDate);
      const days = Array.from({ length: 7 }, (_, i) => addDays(s, i));
      return {
        start: s,
        end: addDays(s, 7),
        days,
        monthLabel: `${s} to ${addDays(s, 6)}`,
      };
    }
    return {
      start: anchorDate,
      end: addDays(anchorDate, 1),
      days: [anchorDate],
      monthLabel: anchorDate,
    };
  }, [anchorDate, view]);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        `/api/admin/calendar?start=${range.start}&end=${range.end}`,
        { cache: 'no-store' }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Unable to load calendar.');
        return;
      }
      setData(json);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, [range.end, range.start]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  function navigate(dir: -1 | 1) {
    if (view === 'month') {
      const [y, m] = anchorDate.split('-').map(Number);
      const next = new Date(Date.UTC(y, m - 1 + dir, 1));
      setAnchorDate(next.toISOString().slice(0, 10));
    } else if (view === 'week') {
      setAnchorDate(addDays(anchorDate, dir * 7));
    } else {
      setAnchorDate(addDays(anchorDate, dir));
    }
  }

  async function handleCreateManualBooking(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/admin/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          cabin,
          stayType,
          checkIn,
          checkOut: stayType === 'day' ? checkIn : checkOut,
          guestsCount: Number(guestsCount),
          customerName,
          customerPhone,
          customerEmail,
          requiredDepositOverrideLkr: requiredDeposit
            ? Number(requiredDeposit)
            : undefined,
          internalNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not create booking.');
        return;
      }
      setShowNew(false);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerEmail('');
      setRequiredDeposit('');
      setInternalNotes('');
      await loadCalendar();
    } catch {
      setError('Network error creating booking.');
    } finally {
      setSubmitting(false);
    }
  }

  const confirmedByDay = (day: string) =>
    (data?.confirmedBookings || []).filter(
      (b) => b.check_in <= day && day < b.effective_end_date
    );

  const holdsByDay = (day: string) =>
    (data?.pendingHolds || []).filter(
      (b) => b.check_in <= day && day < b.effective_end_date
    );

  const currentMonthPrefix = anchorDate.slice(0, 7);

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title="Internal Booking Calendar"
      subtitle="Confirmed stays occupy [check_in, check_out). Pending requests are tracked separately."
      actions={
        <button
          type="button"
          className="admin-btn admin-btn-primary"
          onClick={() => setShowNew((v) => !v)}
        >
          <Plus size={16} aria-hidden="true" /> New Manual Booking
        </button>
      }
    >
      {error && (
        <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {showNew && (
        <section className="admin-card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h2>Create Manual Reservation Hold</h2>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              style={{ minHeight: 36, padding: '6px 10px' }}
              onClick={() => setShowNew(false)}
              aria-label="Close manual booking form"
            >
              <X size={16} />
            </button>
          </div>
          <form
            onSubmit={handleCreateManualBooking}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}
          >
            <div className="admin-field">
              <label htmlFor="m-cabin">Cabin</label>
              <select id="m-cabin" value={cabin} onChange={(e) => setCabin(e.target.value)}>
                {(data?.cabins || [{ slug: 'bliss', name: 'Bliss' }, { slug: 'escape', name: 'Escape' }]).map((c) => (
                  <option key={c.slug} value={c.slug}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="admin-field">
              <label htmlFor="m-type">Stay type</label>
              <select
                id="m-type"
                value={stayType}
                onChange={(e) => {
                  const next = e.target.value as 'day' | 'overnight';
                  setStayType(next);
                  if (next === 'day') setCheckOut(checkIn);
                  else if (checkOut <= checkIn) setCheckOut(addDays(checkIn, 1));
                }}
              >
                <option value="overnight">Overnight</option>
                <option value="day">Day retreat</option>
              </select>
            </div>
            <div className="admin-field">
              <label htmlFor="m-in">Check-in</label>
              <input
                id="m-in"
                type="date"
                required
                value={checkIn}
                onChange={(e) => {
                  setCheckIn(e.target.value);
                  if (stayType === 'day') setCheckOut(e.target.value);
                  else if (checkOut <= e.target.value) setCheckOut(addDays(e.target.value, 1));
                }}
              />
            </div>
            {stayType === 'overnight' && (
              <div className="admin-field">
                <label htmlFor="m-out">Check-out</label>
                <input
                  id="m-out"
                  type="date"
                  required
                  min={addDays(checkIn, 1)}
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                />
              </div>
            )}
            <div className="admin-field">
              <label htmlFor="m-guests">Guests</label>
              <select id="m-guests" value={guestsCount} onChange={(e) => setGuestsCount(e.target.value)}>
                <option value="1">1 guest</option>
                <option value="2">2 guests</option>
              </select>
            </div>
            <div className="admin-field">
              <label htmlFor="m-name">Customer name</label>
              <input id="m-name" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </div>
            <div className="admin-field">
              <label htmlFor="m-phone">Phone</label>
              <input id="m-phone" required value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="+9477..." />
            </div>
            <div className="admin-field">
              <label htmlFor="m-email">Email (optional)</label>
              <input id="m-email" type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} />
            </div>
            <div className="admin-field">
              <label htmlFor="m-deposit">Custom deposit LKR (optional)</label>
              <input id="m-deposit" type="number" min={0} value={requiredDeposit} onChange={(e) => setRequiredDeposit(e.target.value)} placeholder="Auto from %" />
            </div>
            <div className="admin-field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="m-notes">Internal notes</label>
              <input id="m-notes" value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} placeholder="Walk-in / WhatsApp note" />
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="admin-btn admin-btn-primary" disabled={submitting}>
                {submitting ? 'Creating hold…' : 'Create Booking Hold'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="admin-card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => navigate(-1)} aria-label="Previous period">
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setAnchorDate(todayIso())}>
              Today
            </button>
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => navigate(1)} aria-label="Next period">
              <ChevronRight size={16} />
            </button>
            <strong style={{ marginLeft: 8, fontSize: 16 }}>{range.monthLabel}</strong>
          </div>

          <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Calendar view mode">
            {(['month', 'week', 'day'] as ViewMode[]).map((v) => (
              <button
                key={v}
                type="button"
                className={`admin-btn ${view === v ? 'admin-btn-dark' : 'admin-btn-secondary'}`}
                onClick={() => setView(v)}
                style={{ textTransform: 'capitalize' }}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, marginBottom: 14 }}>
          <span className="status-pill status-confirmed">Confirmed Reservation</span>
          <span className="status-pill status-pending">Active Pending Hold (Not Confirmed)</span>
        </div>

        {loading && !data ? (
          <p>Loading calendar…</p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                view === 'day'
                  ? '1fr'
                  : 'repeat(7, minmax(115px, 1fr))',
              gap: 8,
              overflowX: 'auto',
            }}
          >
            {view !== 'day' &&
              ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#53655c', padding: '4px 6px' }}>
                  {d}
                </div>
              ))}

            {range.days.map((day) => {
              const confirmed = confirmedByDay(day);
              const holds = holdsByDay(day);
              const isOutsideMonth = view === 'month' && !day.startsWith(currentMonthPrefix);
              return (
                <div
                  key={day}
                  style={{
                    minHeight: view === 'day' ? 160 : 108,
                    padding: 8,
                    borderRadius: 12,
                    border: day === todayIso() ? '2px solid #36594b' : '1px solid rgb(36 51 47 / 12%)',
                    background: isOutsideMonth ? '#f7f9f7' : '#fff',
                    opacity: isOutsideMonth ? 0.65 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600 }}>
                    <span>{view === 'day' ? day : Number(day.slice(8))}</span>
                    {confirmed.length === 0 && holds.length === 0 && (
                      <span style={{ fontSize: 10, color: '#6b7d74' }}>Open</span>
                    )}
                  </div>

                  {confirmed.map((b) => (
                    <button
                      key={`c-${b.id}`}
                      type="button"
                      onClick={() => setSelected(b)}
                      style={{
                        textAlign: 'left',
                        padding: '5px 7px',
                        borderRadius: 7,
                        background: '#dcfce7',
                        color: '#166534',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      {b.cabin_name} · {b.stay_type === 'day' ? 'Day' : 'Night'} · {b.customer_name}
                    </button>
                  ))}

                  {holds.map((b) => (
                    <button
                      key={`h-${b.id}`}
                      type="button"
                      onClick={() => setSelected(b)}
                      style={{
                        textAlign: 'left',
                        padding: '5px 7px',
                        borderRadius: 7,
                        background: '#fef3c7',
                        color: '#92400e',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      Hold: {b.cabin_name} · {b.booking_reference}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {selected && (
        <section className="admin-card" aria-label="Selected booking details" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2>
              {selected.booking_reference} — {selected.cabin_name} ({selected.stay_type})
            </h2>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              style={{ minHeight: 36, padding: '6px 10px' }}
              onClick={() => setSelected(null)}
            >
              Close
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, fontSize: 13 }}>
            <div><strong>Guest:</strong> {selected.customer_name} ({selected.customer_phone})</div>
            <div><strong>Check-in:</strong> {selected.check_in}</div>
            <div><strong>Check-out:</strong> {selected.check_out}</div>
            <div><strong>Status:</strong> {selected.booking_status}</div>
            <div><strong>Total:</strong> {lkr(selected.total_amount_lkr)}</div>
            <div><strong>Verified Paid:</strong> {lkr(selected.verified_paid_lkr)} / {lkr(selected.required_deposit_lkr)} deposit</div>
          </div>
          <div style={{ marginTop: 14 }}>
            <Link href={`/admin/bookings/${selected.id}`} className="admin-btn admin-btn-dark">
              Manage Payments &amp; Confirmation →
            </Link>
          </div>
        </section>
      )}

      <section className="admin-card">
        <h2 style={{ marginBottom: 12 }}>Separate Pending Requests in Range ({data?.pendingHolds.length ?? 0})</h2>
        {!data || data.pendingHolds.length === 0 ? (
          <p style={{ fontSize: 13, color: '#5b6d64' }}>No active pending holds in this period.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Cabin</th>
                  <th>Check-in</th>
                  <th>Check-out</th>
                  <th>Customer</th>
                  <th>Deposit / Paid</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.pendingHolds.map((h) => (
                  <tr key={h.id}>
                    <td style={{ fontWeight: 600 }}>{h.booking_reference}</td>
                    <td>{h.cabin_name} ({h.stay_type})</td>
                    <td>{h.check_in}</td>
                    <td>{h.check_out}</td>
                    <td>{h.customer_name} · {h.customer_phone}</td>
                    <td>{lkr(h.required_deposit_lkr)} / {lkr(h.verified_paid_lkr)}</td>
                    <td>
                      <Link href={`/admin/bookings/${h.id}`} className="admin-btn admin-btn-secondary" style={{ minHeight: 36, padding: '6px 10px' }}>
                        Open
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
