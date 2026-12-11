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
  return addDays(iso, -dt.getUTCDay());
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
  const [cabinFilter, setCabinFilter] = useState<'ALL' | 'Bliss' | 'Escape'>('ALL');
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [selected, setSelected] = useState<CalendarBooking | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
    if (view === 'month') return monthGridDates(anchorDate);
    if (view === 'week') {
      const s = startOfWeek(anchorDate);
      const days = Array.from({ length: 7 }, (_, i) => addDays(s, i));
      return { start: s, end: addDays(s, 7), days, monthLabel: `${s} – ${addDays(s, 6)}` };
    }
    return { start: anchorDate, end: addDays(anchorDate, 1), days: [anchorDate], monthLabel: anchorDate };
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
      setAnchorDate(new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10));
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
          requiredDepositOverrideLkr: requiredDeposit ? Number(requiredDeposit) : undefined,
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
      (b) =>
        (cabinFilter === 'ALL' || b.cabin_name === cabinFilter) &&
        b.check_in <= day &&
        day < b.effective_end_date
    );

  const holdsByDay = (day: string) =>
    (data?.pendingHolds || []).filter(
      (b) =>
        (cabinFilter === 'ALL' || b.cabin_name === cabinFilter) &&
        b.check_in <= day &&
        day < b.effective_end_date
    );

  const currentMonthPrefix = anchorDate.slice(0, 7);

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title="Calendar"
      subtitle="See confirmed stays and pending holds for Bliss and Escape."
      actions={
        <button
          type="button"
          className="admin-btn admin-btn-primary"
          onClick={() => setShowNew((v) => !v)}
        >
          <Plus size={16} aria-hidden="true" /> Add Booking
        </button>
      }
    >
      {error && (
        <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {showNew && (
        <section className="admin-card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h2>Add Manual Booking</h2>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              style={{ minHeight: 36, padding: '6px 10px' }}
              onClick={() => setShowNew(false)}
              aria-label="Close form"
            >
              <X size={16} />
            </button>
          </div>
          <form
            onSubmit={handleCreateManualBooking}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}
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
              <label htmlFor="m-name">Guest name</label>
              <input id="m-name" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </div>
            <div className="admin-field">
              <label htmlFor="m-phone">Phone number</label>
              <input id="m-phone" required value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="+9477..." />
            </div>
            <div className="admin-field">
              <label htmlFor="m-deposit">Deposit required (LKR)</label>
              <input id="m-deposit" type="number" min={0} value={requiredDeposit} onChange={(e) => setRequiredDeposit(e.target.value)} placeholder="Auto (50%)" />
            </div>
            <div className="admin-field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="m-notes">Note (optional)</label>
              <input id="m-notes" value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} placeholder="Phone or WhatsApp booking note" />
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="admin-btn admin-btn-primary" disabled={submitting}>
                {submitting ? 'Saving…' : 'Save Booking'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="admin-card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => navigate(-1)} aria-label="Previous">
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setAnchorDate(todayIso())}>
              Today
            </button>
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => navigate(1)} aria-label="Next">
              <ChevronRight size={16} />
            </button>
            <strong style={{ marginLeft: 8, fontSize: 16 }}>{range.monthLabel}</strong>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <select
              aria-label="Filter calendar by cabin"
              value={cabinFilter}
              onChange={(e) => setCabinFilter(e.target.value as typeof cabinFilter)}
              style={{
                minHeight: 38,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid rgb(36 51 47 / 20%)',
                background: '#fff',
                fontSize: 13,
              }}
            >
              <option value="ALL">All cabins</option>
              <option value="Bliss">Bliss only</option>
              <option value="Escape">Escape only</option>
            </select>
            <div style={{ display: 'flex', gap: 8, fontSize: 12 }}>
              <span className="status-pill status-confirmed">Confirmed</span>
              <span className="status-pill status-pending">Waiting for deposit</span>
            </div>
            <div style={{ display: 'flex', gap: 4 }} role="group" aria-label="Calendar view mode">
              {(['month', 'week', 'day'] as ViewMode[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`admin-btn ${view === v ? 'admin-btn-dark' : 'admin-btn-secondary'}`}
                  onClick={() => setView(v)}
                  style={{ textTransform: 'capitalize', minHeight: 38, padding: '6px 12px' }}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading && !data ? (
          <p>Loading calendar…</p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: view === 'day' ? '1fr' : 'repeat(7, minmax(112px, 1fr))',
              gap: 6,
              overflowX: 'auto',
            }}
          >
            {view !== 'day' &&
              ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', color: '#53655c', padding: '4px 6px' }}>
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
                    minHeight: view === 'day' ? 150 : 102,
                    padding: 8,
                    borderRadius: 8,
                    border: day === todayIso() ? '2px solid #36594b' : '1px solid rgb(36 51 47 / 12%)',
                    background: isOutsideMonth ? '#f8faf8' : '#fff',
                    opacity: isOutsideMonth ? 0.6 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 600, color: day === todayIso() ? '#36594b' : 'inherit' }}>
                    {view === 'day' ? day : Number(day.slice(8))}
                  </div>

                  {confirmed.map((b) => (
                    <button
                      key={`c-${b.id}`}
                      type="button"
                      onClick={() => setSelected(b)}
                      style={{
                        textAlign: 'left',
                        padding: '4px 6px',
                        borderRadius: 5,
                        background: '#e7f6ec',
                        color: '#166534',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      {b.cabin_name} · {b.customer_name}
                    </button>
                  ))}

                  {holds.map((b) => (
                    <button
                      key={`h-${b.id}`}
                      type="button"
                      onClick={() => setSelected(b)}
                      style={{
                        textAlign: 'left',
                        padding: '4px 6px',
                        borderRadius: 5,
                        background: '#fef3c7',
                        color: '#854d0e',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      Hold · {b.cabin_name}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {selected && (
        <section className="admin-card" aria-label="Selected booking details" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2>
              {selected.booking_reference} — {selected.cabin_name} ({selected.stay_type === 'day' ? 'Day retreat' : 'Overnight'})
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, fontSize: 13 }}>
            <div><strong>Guest:</strong> {selected.customer_name} ({selected.customer_phone})</div>
            <div><strong>Dates:</strong> {selected.check_in}{selected.check_out !== selected.check_in ? ` → ${selected.check_out}` : ''}</div>
            <div><strong>Total:</strong> {lkr(selected.total_amount_lkr)}</div>
            <div><strong>Paid / Deposit:</strong> {lkr(selected.verified_paid_lkr)} / {lkr(selected.required_deposit_lkr)}</div>
          </div>
          <div style={{ marginTop: 14 }}>
            <Link href={`/admin/bookings/${selected.id}`} className="admin-btn admin-btn-dark">
              Record Payment / Confirm →
            </Link>
          </div>
        </section>
      )}

      <section className="admin-card">
        <h2 style={{ marginBottom: 10 }}>Waiting for Deposit in This Range ({data?.pendingHolds.length ?? 0})</h2>
        {!data || data.pendingHolds.length === 0 ? (
          <p style={{ fontSize: 13, color: '#5b6d64' }}>No pending holds in this period.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Cabin</th>
                  <th>Dates</th>
                  <th>Guest</th>
                  <th className="admin-num">Deposit</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.pendingHolds.map((h) => (
                  <tr key={h.id}>
                    <td style={{ fontWeight: 600 }}>{h.booking_reference}</td>
                    <td>{h.cabin_name}</td>
                    <td>{h.check_in}{h.check_out !== h.check_in ? ` → ${h.check_out}` : ''}</td>
                    <td>{h.customer_name} · {h.customer_phone}</td>
                    <td className="admin-num">{lkr(h.required_deposit_lkr)}</td>
                    <td style={{ textAlign: 'right' }}>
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
