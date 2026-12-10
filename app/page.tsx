'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Coffee,
  Utensils,
  Sun,
  Moon,
  TreePine,
  Users,
  BedDouble,
  CalendarDays,
  Check,
  MessageCircle,
  Pause,
  Play,
} from 'lucide-react';

const initialCabins = {
  Bliss: {
    line: 'A little room. A whole lot of quiet.',
    description:
      'For unhurried mornings and a little time together. Your own wooden hideaway, wrapped in green.',
    day: 12500,
    night: 22500,
    image: '/images/hero.webp',
  },
  Escape: {
    line: 'Go a little further from ordinary.',
    description:
      'Make room for a slower kind of day. A secluded A-frame, warm wooden interiors and nothing on your agenda.',
    day: 15500,
    night: 28500,
    image: '/images/escape.webp',
  },
};
type Cabin = keyof typeof initialCabins;

const slides: { name: Cabin; image: string; caption: string }[] = [
  { name: 'Bliss', image: '/images/hero.webp', caption: 'A little closer to nowhere.' },
  { name: 'Escape', image: '/images/escape.webp', caption: 'Somewhere you can just be.' },
  { name: 'Bliss', image: '/images/forest.jpg', caption: 'Less rush. More green.' },
  { name: 'Escape', image: '/images/coffee.jpg', caption: 'Stay for the slow mornings.' },
];

const money = (n: number) => new Intl.NumberFormat('en-LK').format(n);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const addOneDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

interface AvailabilityCheckState {
  available: boolean;
  reason: string | null;
  cabinName: string;
  stayType: 'day' | 'overnight';
  checkIn: string;
  checkOut: string;
  nights: number;
  totalAmountLkr: number;
  suggestedDepositLkr: number;
}

interface SubmittedBookingResponse {
  booking: {
    bookingReference: string;
    cabinName: string;
    stayType: 'day' | 'overnight';
    checkIn: string;
    checkOut: string;
    nights: number;
    guestsCount: number;
    totalAmountLkr: number;
    requiredDepositLkr: number;
    remainingBalanceLkr: number;
    bookingStatus: string;
    holdExpiresAt: string | null;
  };
  bankDetails: {
    bankName: string;
    accountHolder: string;
    accountNumber: string;
    bankBranch: string;
    instructions: string;
  };
  whatsappUrl: string;
}

export default function Home() {
  const [cabins, setCabins] = useState(initialCabins);
  const [scene, setScene] = useState({ current: 0, previous: 0 });
  const [loadedSlides, setLoadedSlides] = useState<number[]>([0]);
  const [bookingBgLoaded, setBookingBgLoaded] = useState(false);
  const bookingSectionRef = useRef<HTMLElement>(null);
  const slide = scene.current;
  const setSlide = (next: number | ((current: number) => number)) =>
    setScene((current) => ({
      previous: current.current,
      current: typeof next === 'function' ? next(current.current) : next,
    }));
  const [paused, setPaused] = useState(false),
    [scrolled, setScrolled] = useState(false),
    [menu, setMenu] = useState(false);
  const [cabin, setCabin] = useState<Cabin>('Bliss'),
    [period, setPeriod] = useState<'day' | 'night'>('night');
  const [date, setDate] = useState(''),
    [checkOutDate, setCheckOutDate] = useState(''),
    [guests, setGuests] = useState('2');
  const [availabilityResult, setAvailabilityResult] =
    useState<AvailabilityCheckState | null>(null);
  const [availabilityError, setAvailabilityError] = useState('');
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [bookingResult, setBookingResult] =
    useState<SubmittedBookingResponse | null>(null);
  const [bookingError, setBookingError] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [minimum, setMinimum] = useState('');
  const [introActive, setIntroActive] = useState(true),
    [introLeaving, setIntroLeaving] = useState(false),
    [hydrated, setHydrated] = useState(false);
  const introSeen = useRef<boolean | null>(null);

  useEffect(() => {
    setHydrated(true);
    let seen = false;
    try {
      if (introSeen.current === null)
        introSeen.current = sessionStorage.getItem('caabana-intro-seen') === 'yes';
      seen = introSeen.current;
      sessionStorage.setItem('caabana-intro-seen', 'yes');
    } catch {}
    if (seen || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setIntroActive(false);
      return;
    }
    const leave = setTimeout(() => setIntroLeaving(true), 1300);
    const finish = setTimeout(() => setIntroActive(false), 2050);
    return () => {
      clearTimeout(leave);
      clearTimeout(finish);
    };
  }, []);

  useEffect(() => {
    if (!introActive || !hydrated) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [introActive, hydrated]);

  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const availabilityToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMinimum(today());
    const fn = () => setScrolled(window.scrollY > 60);
    fn();
    window.addEventListener('scroll', fn, { passive: true });
    return () => window.removeEventListener('scroll', fn);
  }, []);

  useEffect(() => {
    fetch('/api/cabins')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.cabins) return;
        setCabins((prev) => {
          const updated = { ...prev };
          for (const c of data.cabins as Array<{
            name: string;
            dayPriceLkr: number;
            nightPriceLkr: number;
          }>) {
            if (c.name === 'Bliss' || c.name === 'Escape') {
              updated[c.name] = {
                ...updated[c.name],
                day: c.dayPriceLkr,
                night: c.nightPriceLkr,
              };
            }
          }
          return updated;
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoadedSlides((prev) => (prev.includes(slide) ? prev : [...prev, slide]));
    if (introActive) return;
    const timer = setTimeout(() => {
      setLoadedSlides([0, 1, 2, 3]);
    }, 600);
    return () => clearTimeout(timer);
  }, [slide, introActive]);

  useEffect(() => {
    const el = bookingSectionRef.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      setBookingBgLoaded(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setBookingBgLoaded(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (
      paused ||
      introActive ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const timer = setInterval(
      () =>
        setSlide(
          (s) => (s + 1 + Math.floor(Math.random() * (slides.length - 1))) % slides.length
        ),
      3500
    );
    return () => clearInterval(timer);
  }, [paused, introActive]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
        document.querySelector<HTMLButtonElement>('.menu-toggle')?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [menu]);

  const current = cabins[cabin];
  const choose = (name: Cabin) => {
    setCabin(name);
    setAvailabilityResult(null);
    setAvailabilityError('');
    setBookingResult(null);
  };

  function handleCheckInChange(val: string) {
    setDate(val);
    if (val && period === 'night' && (!checkOutDate || checkOutDate <= val)) {
      setCheckOutDate(addOneDay(val));
    }
    setAvailabilityResult(null);
    setAvailabilityError('');
  }

  async function handleCheckAvailability(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const selectedDate = String(new FormData(e.currentTarget).get('arrival') || date || '');
    if (!selectedDate) return;
    const effectiveOut =
      period === 'day'
        ? selectedDate
        : checkOutDate && checkOutDate > selectedDate
        ? checkOutDate
        : addOneDay(selectedDate);
    setDate(selectedDate);
    if (period === 'night') setCheckOutDate(effectiveOut);

    setCheckingAvailability(true);
    setAvailabilityError('');
    setAvailabilityResult(null);
    try {
      const res = await fetch('/api/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cabin,
          stayType: period === 'night' ? 'overnight' : 'day',
          checkIn: selectedDate,
          checkOut: effectiveOut,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAvailabilityError(json.error || 'Unable to check availability.');
        return;
      }
      setAvailabilityResult(json);
    } catch {
      setAvailabilityError('Unable to reach server. Please try again.');
    } finally {
      setCheckingAvailability(false);
    }
  }

  async function submitBookingRequest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const arrival = String(data.get('date') || date || '');
    const departure =
      period === 'day'
        ? arrival
        : String(data.get('checkout') || checkOutDate || addOneDay(arrival));

    setSubmittingBooking(true);
    setBookingError('');
    setBookingResult(null);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cabin,
          stayType: period === 'night' ? 'overnight' : 'day',
          checkIn: arrival,
          checkOut: departure,
          guestsCount: Number(guests),
          customerName: String(data.get('name') || ''),
          customerPhone: String(data.get('phone') || ''),
          customerEmail: String(data.get('email') || ''),
          specialRequests: String(data.get('message') || ''),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBookingError(json.error || 'Unable to submit booking request.');
        return;
      }
      setBookingResult(json);
      form.reset();
    } catch {
      setBookingError('Network error submitting your booking request.');
    } finally {
      setSubmittingBooking(false);
    }
  }

  return (
    <>
      {introActive && (
        <div
          className={`arrival-intro ${introLeaving ? 'is-leaving' : ''}`}
          role="status"
          aria-label="Welcome to Caabana"
        >
          <div className="arrival-emblem" aria-hidden="true">
            <svg viewBox="0 0 120 120">
              <path className="arrival-roof" d="M16 100 60 16 104 100Z" />
              <path className="arrival-door" d="M48 100V68h24v32" />
            </svg>
          </div>
          <div className="arrival-name">caabana.</div>
          <p>A little closer to nature.</p>
          <div className="arrival-line" aria-hidden="true" />
          <button
            className="arrival-skip"
            type="button"
            onClick={() => setIntroActive(false)}
          >
            Enter Caabana <ArrowUpRight size={16} />
          </button>
        </div>
      )}
      <noscript>
        <style>{'.arrival-intro{display:none!important}'}</style>
      </noscript>
      <div
        className={introActive ? 'site-arriving' : 'site-ready'}
        inert={introActive && hydrated}
      >
        <a className="skip" href="#packages">
          Skip to packages
        </a>
        <header className={`navbar ${scrolled ? 'floating' : ''}`}>
          <a className="brand" href="#home" aria-label="Caabana home">
            <span className="brand-mark">Λ</span> caabana
            <span className="brand-dot">.</span>
          </a>
          <nav
            id="main-navigation"
            aria-label="Main navigation"
            className={menu ? 'open' : ''}
          >
            {[
              ['The cabins', '#packages'],
              ['The experience', '#experience'],
              ['Little moments', '#moments'],
            ].map(([name, href]) => (
              <a key={href} href={href} onClick={() => setMenu(false)}>
                {name}
              </a>
            ))}
          </nav>
          <a className="button nav-cta" href="#booking">
            Plan your escape <ArrowUpRight size={16} />
          </a>
          <button
            className="menu-toggle"
            aria-label={menu ? 'Close menu' : 'Open menu'}
            aria-expanded={menu}
            aria-controls="main-navigation"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </header>
        <main>
          <section id="home" className="hero" aria-label="Cabin slideshow">
            <div className="hero-images">
              {slides.map((s, i) =>
                loadedSlides.includes(i) ? (
                  <img
                    key={s.image}
                    src={s.image}
                    alt=""
                    loading={i === 0 ? 'eager' : 'lazy'}
                    fetchPriority={i === 0 ? 'high' : 'low'}
                    decoding="async"
                    className={`hero-image ${
                      slide === i ? 'active' : scene.previous === i ? 'previous' : ''
                    }`}
                  />
                ) : null
              )}
            </div>
            <div className="hero-shade" />
            <div className="hero-title">
              <h1
                key={slide}
                aria-label={`${slides[slide].name} — A-frame cabins in Sri Lanka`}
              >
                {slides[slide].name.toUpperCase()}
              </h1>
            </div>
            {slide === 0 && <div className="depth-layer" aria-hidden="true" />}
            <div className="hero-bottom">
              <div className="hero-copy">
                <p className="hero-caption" key={slide}>
                  {slides[slide].caption}
                </p>
                <p>
                  Private A-frame cabin stays in Sri Lanka.
                  <br />
                  Two cabins. A slower pace.
                </p>
                <a href="#packages" className="hero-link">
                  Find your kind of escape <ArrowDown size={17} />
                </a>
                <div className="slide-controls">
                  <button
                    aria-label="Previous slide"
                    onClick={() => setSlide((slide + 3) % 4)}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  {slides.map((s, i) => (
                    <button
                      key={i}
                      className={i === slide ? 'selected' : ''}
                      aria-label={`Slide ${i + 1}: ${s.name}`}
                      aria-pressed={i === slide}
                      onClick={() => setSlide(i)}
                    >
                      {String(i + 1).padStart(2, '0')}
                    </button>
                  ))}
                  <button
                    aria-label="Next slide"
                    onClick={() => setSlide((slide + 1) % 4)}
                  >
                    <ChevronRight size={18} />
                  </button>
                  <button
                    aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
                    onClick={() => setPaused(!paused)}
                  >
                    {paused ? <Play size={14} /> : <Pause size={14} />}
                  </button>
                </div>
              </div>
              <div
                className={`availability availability-expandable ${
                  availabilityOpen ? 'is-open' : ''
                }`}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setAvailabilityOpen(true);
                }}
                onPointerLeave={(e) => {
                  if (
                    e.pointerType === 'mouse' &&
                    !e.currentTarget.contains(document.activeElement)
                  )
                    setAvailabilityOpen(false);
                }}
                onFocusCapture={(e) => {
                  if (e.target.matches(':focus-visible')) setAvailabilityOpen(true);
                }}
                onBlurCapture={(e) => {
                  if (
                    !e.currentTarget.contains(e.relatedTarget as Node) &&
                    !e.currentTarget.matches(':hover')
                  )
                    setAvailabilityOpen(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    availabilityToggle.current?.focus();
                    setAvailabilityOpen(false);
                  }
                }}
              >
                <button
                  ref={availabilityToggle}
                  type="button"
                  className="availability-toggle"
                  aria-expanded={availabilityOpen}
                  aria-controls="availability-fields"
                  onClick={() => setAvailabilityOpen((open) => !open)}
                >
                  <span className="availability-toggle-icon">
                    <CalendarDays size={22} />
                  </span>
                  <span>
                    <strong>Plan a little escape</strong>
                    <small>
                      {cabin} · {period === 'day' ? 'Day retreat' : 'Overnight'}
                    </small>
                  </span>
                  <ChevronRight className="availability-chevron" size={20} />
                </button>
                <div
                  id="availability-fields"
                  className="availability-expand-region"
                  inert={!availabilityOpen}
                >
                  <div className="availability-expand-inner">
                    <form
                      className="availability-form"
                      onSubmit={handleCheckAvailability}
                    >
                      <div className="availability-heading">
                        <h2>A date with nature.</h2>
                        <TreePine size={22} />
                      </div>
                      <p>Check live cabin availability.</p>
                      <label>
                        Your cabin
                        <select
                          value={cabin}
                          onChange={(e) => choose(e.target.value as Cabin)}
                        >
                          <option>Bliss</option>
                          <option>Escape</option>
                        </select>
                      </label>
                      <div className="form-pair">
                        <label>
                          Arrival date
                          <input
                            aria-label="Arrival date"
                            name="arrival"
                            type="date"
                            value={date}
                            required
                            min={minimum}
                            onInput={(e) => handleCheckInChange(e.currentTarget.value)}
                            onChange={(e) => handleCheckInChange(e.target.value)}
                          />
                        </label>
                        <label>
                          Your stay
                          <select
                            value={period}
                            onChange={(e) => {
                              const next = e.target.value as 'day' | 'night';
                              setPeriod(next);
                              if (next === 'night' && date && (!checkOutDate || checkOutDate <= date)) {
                                setCheckOutDate(addOneDay(date));
                              }
                              setAvailabilityResult(null);
                              setAvailabilityError('');
                            }}
                          >
                            <option value="night">Overnight</option>
                            <option value="day">Day retreat</option>
                          </select>
                        </label>
                      </div>
                      {period === 'night' && (
                        <label style={{ marginBottom: 14 }}>
                          Check-out date
                          <input
                            aria-label="Check-out date"
                            type="date"
                            value={checkOutDate}
                            required
                            min={date ? addOneDay(date) : minimum}
                            onChange={(e) => {
                              setCheckOutDate(e.target.value);
                              setAvailabilityResult(null);
                            }}
                          />
                        </label>
                      )}
                      <button
                        className="button primary"
                        type="submit"
                        disabled={checkingAvailability}
                      >
                        {checkingAvailability ? 'Checking…' : 'Check availability'}{' '}
                        <CalendarDays size={17} />
                      </button>
                      {availabilityError ? (
                        <div className="availability-result" role="alert" style={{ color: '#991b1b' }}>
                          {availabilityError}
                        </div>
                      ) : availabilityResult ? (
                        <div className="availability-result" role="status">
                          {availabilityResult.available ? (
                            <>
                              <strong>{availabilityResult.cabinName} is available!</strong>{' '}
                              Total: LKR {money(availabilityResult.totalAmountLkr)} (Deposit: LKR{' '}
                              {money(availabilityResult.suggestedDepositLkr)}).
                              <a href="#booking">Continue to booking request</a>
                            </>
                          ) : (
                            <span style={{ color: '#991b1b' }}>
                              {availabilityResult.reason}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="quiet-note">
                          Live availability checked directly against our booking calendar.
                        </span>
                      )}
                    </form>
                  </div>
                </div>
              </div>
            </div>
            <div className="hero-foot">
              <span>Made for doing a little less.</span>
              <span>Sri Lanka · Naturally yours</span>
            </div>
          </section>
          <section className="packages section" id="packages">
            <div className="section-head reveal">
              <h2>
                Choose your
                <br />
                cabin stay.
              </h2>
              <div>
                <p>
                  Just the day, or a night under the trees.
                  <br />
                  Choose your cabin. Make the time yours.
                </p>
                <div
                  className={`segmented ${period === 'night' ? 'is-night' : ''}`}
                  role="group"
                  aria-label="Stay duration"
                >
                  <span className="segmented-indicator" aria-hidden="true" />
                  <button
                    aria-pressed={period === 'day'}
                    className={period === 'day' ? 'active' : ''}
                    onClick={() => {
                      setPeriod('day');
                      setBookingResult(null);
                    }}
                  >
                    <Sun size={17} />
                    Day retreat
                  </button>
                  <button
                    aria-pressed={period === 'night'}
                    className={period === 'night' ? 'active' : ''}
                    onClick={() => {
                      setPeriod('night');
                      setBookingResult(null);
                    }}
                  >
                    <Moon size={17} />
                    Overnight
                  </button>
                </div>
              </div>
            </div>
            <div className="cabin-grid" key={period}>
              {(Object.keys(cabins) as Cabin[]).map((name, i) => (
                <article
                  key={name}
                  className={`cabin-card package-arrival ${
                    cabin === name ? 'chosen' : ''
                  }`}
                  style={{ animationDelay: `${i * 85}ms` }}
                >
                  <div className="cabin-photo">
                    <img
                      src={cabins[name].image}
                      alt={`${name} wooden A-frame cabin concept`}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="photo-caption">
                      {i === 0 ? 'A quiet kind of happy.' : 'A world of your own.'}
                    </span>
                    <span className="cabin-name">{name}</span>
                  </div>
                  <div className="cabin-info">
                    <div>
                      <h3>
                        {name} {period === 'day' ? 'by day' : 'after dark'}
                      </h3>
                      <p>
                        <Users size={15} /> 2 guests <span>·</span>{' '}
                        {period === 'day' ? '10 am – 5 pm' : '2 pm – 11 am'}
                      </p>
                    </div>
                    <div className="rate">
                      <span>
                        LKR <strong>{money(cabins[name][period])}</strong>
                      </span>
                      <small>/ {period === 'day' ? 'day retreat' : 'night'}</small>
                    </div>
                  </div>
                  <button
                    className={`button ${
                      cabin === name ? 'primary' : 'secondary'
                    }`}
                    onClick={() => choose(name)}
                    aria-pressed={cabin === name}
                  >
                    {cabin === name ? (
                      <>
                        <Check size={17} /> Your selected escape
                      </>
                    ) : (
                      <>
                        Choose {name}
                        <ArrowUpRight size={17} />
                      </>
                    )}
                  </button>
                </article>
              ))}
            </div>
            <p className="sample-note">
              Rates are synchronized live with our reservation calendar. Bank deposit instructions and a WhatsApp slip link are issued on request.
            </p>
          </section>
          <section id="experience" className="experience section">
            <div className="experience-photo reveal">
              <img
                src={current.image}
                alt={`${cabin} cabin concept in the forest`}
                loading="lazy"
                decoding="async"
              />
              <div>
                <span>{cabin}</span>
                <p>
                  {period === 'day'
                    ? 'A day to switch off.'
                    : 'Stay a little longer.'}
                </p>
              </div>
            </div>
            <div className="experience-copy reveal" key={`${cabin}-${period}`}>
              <h2>
                Included in
                <br />
                your stay.
              </h2>
              <span className="selection-label">
                Your {cabin}{' '}
                {period === 'day' ? 'day retreat' : 'overnight stay'}
              </span>
              <p>{current.description}</p>
              <div className="inclusions">
                {[
                  [
                    BedDouble,
                    period === 'night'
                      ? 'Your own cosy A-frame'
                      : 'A cabin, all to yourself',
                    period === 'night'
                      ? 'A double bed and a slow morning.'
                      : 'Your private space for the day.',
                  ],
                  [
                    Coffee,
                    'A warm welcome',
                    'Welcome drinks and freshly brewed coffee.',
                  ],
                  [
                    Utensils,
                    period === 'night'
                      ? 'Good food, slow moments'
                      : 'A little afternoon bite',
                    period === 'night'
                      ? 'Breakfast for two and a hot-dog snack.'
                      : 'A hot-dog snack for each guest.',
                  ],
                  [
                    TreePine,
                    'Room to just be',
                    'Private outdoor seating, wrapped in green.',
                  ],
                ].map(([Icon, title, desc]) => {
                  const I = Icon as typeof Coffee;
                  return (
                    <div key={String(title)} className="inclusion">
                      <I size={23} />
                      <div>
                        <h3>{String(title)}</h3>
                        <p>{String(desc)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <a className="text-link" href="#booking">
                Make this your escape <ArrowUpRight size={18} />
              </a>
            </div>
          </section>
          <section id="moments" className="moments section">
            <div className="section-head reveal">
              <h2>
                Life around
                <br />
                the cabins.
              </h2>
              <p>
                That first sip. The sound of the trees.
                <br />
                The things you wish would last a little longer.
              </p>
            </div>
            <div className="moment-grid">
              <figure className="reveal">
                <img
                  src="/images/coffee.jpg"
                  alt="Coffee for a slow morning"
                  loading="lazy"
                  decoding="async"
                />
              </figure>
              <figure className="reveal">
                <img
                  src="/images/hero.webp"
                  alt="An illuminated cabin surrounded by trees, concept visualization"
                  loading="lazy"
                  decoding="async"
                />
              </figure>
              <figure className="reveal">
                <img
                  src="/images/forest.jpg"
                  alt="Sunlight finding its way through the forest"
                  loading="lazy"
                  decoding="async"
                />
              </figure>
            </div>
          </section>
          <section
            id="booking"
            ref={bookingSectionRef}
            className={`booking section ${bookingBgLoaded ? 'bg-loaded' : ''}`}
          >
            <div className="booking-intro reveal">
              <TreePine size={35} />
              <h2>
                Plan your
                <br />
                cabin stay.
              </h2>
              <p>
                Choose your dates and submit your request.
                <br />
                Receive a booking code, bank details, and a WhatsApp slip link.
              </p>
              <div className="booking-selection" data-ui>
                <span>
                  {cabin} · {period === 'day' ? 'Day retreat' : 'Overnight'}
                </span>
                <strong>LKR {money(current[period])}</strong>
                <small>
                  {period === 'night' ? 'per night' : 'full day'} · {guests} guest{guests === '1' ? '' : 's'}
                </small>
              </div>
            </div>

            {bookingResult ? (
              <div className="booking-form reveal" role="status" style={{ gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <h3 style={{ margin: 0 }}>Request Received</h3>
                  <span style={{ background: '#e7ece8', color: '#24332f', padding: '5px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}>
                    {bookingResult.booking.bookingReference}
                  </span>
                </div>
                <p style={{ fontSize: 14, lineHeight: 1.5 }}>
                  Your dates for <strong>{bookingResult.booking.cabinName}</strong> ({bookingResult.booking.checkIn}
                  {bookingResult.booking.checkOut !== bookingResult.booking.checkIn
                    ? ` → ${bookingResult.booking.checkOut}`
                    : ''}
                  ) are temporarily held pending deposit verification.
                </p>
                <div style={{ display: 'grid', gap: 6, padding: 14, borderRadius: 12, background: '#f6f8f6', fontSize: 13 }}>
                  <div><strong>Booking Reference:</strong> {bookingResult.booking.bookingReference}</div>
                  <div><strong>Total Amount:</strong> LKR {money(bookingResult.booking.totalAmountLkr)}</div>
                  <div><strong>Required Deposit:</strong> LKR {money(bookingResult.booking.requiredDepositLkr)}</div>
                  <div><strong>Remaining Balance:</strong> LKR {money(bookingResult.booking.remainingBalanceLkr)}</div>
                </div>
                <div style={{ display: 'grid', gap: 4, padding: 14, borderRadius: 12, background: '#e7ece8', fontSize: 13 }}>
                  <strong>Bank Deposit Details</strong>
                  <div>{bookingResult.bankDetails.bankName} — {bookingResult.bankDetails.bankBranch}</div>
                  <div>Account Holder: {bookingResult.bankDetails.accountHolder}</div>
                  <div>Account No: <code>{bookingResult.bankDetails.accountNumber}</code></div>
                  <div style={{ marginTop: 4 }}>{bookingResult.bankDetails.instructions}</div>
                </div>
                <a
                  href={bookingResult.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="button primary"
                >
                  <MessageCircle size={17} /> Send Payment Slip on WhatsApp
                </a>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, fontSize: 13 }}>
                  <Link
                    href={`/track?ref=${encodeURIComponent(bookingResult.booking.bookingReference)}`}
                    style={{ fontWeight: 600, textDecoration: 'underline' }}
                  >
                    Track this booking
                  </Link>
                  <button
                    type="button"
                    className="button secondary"
                    style={{ minHeight: 40, padding: '8px 14px' }}
                    onClick={() => setBookingResult(null)}
                  >
                    Make another request
                  </button>
                </div>
                <p className="form-note">
                  Opening WhatsApp submits your slip to our team; your booking is confirmed only after the host verifies the bank deposit.
                </p>
              </div>
            ) : (
              <form className="booking-form reveal" onSubmit={submitBookingRequest}>
                <h3>Plan your escape</h3>
                {bookingError && (
                  <div
                    role="alert"
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: '#fee2e2',
                      color: '#991b1b',
                      fontSize: 13,
                    }}
                  >
                    {bookingError}
                  </div>
                )}
                <div className="form-pair">
                  <label>
                    Your name
                    <input
                      name="name"
                      placeholder="First and last name"
                      autoComplete="name"
                      required
                    />
                  </label>
                  <label>
                    Phone number
                    <input
                      name="phone"
                      placeholder="+94 77 123 4567"
                      autoComplete="tel"
                      type="tel"
                      required
                    />
                  </label>
                </div>
                <label>
                  Email address (optional)
                  <input
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                  />
                </label>
                <div className="form-pair">
                  <label>
                    Arrival date
                    <input
                      type="date"
                      name="date"
                      min={minimum}
                      required
                      value={date}
                      onInput={(e) => handleCheckInChange(e.currentTarget.value)}
                      onChange={(e) => handleCheckInChange(e.target.value)}
                    />
                  </label>
                  {period === 'night' ? (
                    <label>
                      Check-out date
                      <input
                        type="date"
                        name="checkout"
                        min={date ? addOneDay(date) : minimum}
                        required
                        value={checkOutDate}
                        onChange={(e) => setCheckOutDate(e.target.value)}
                      />
                    </label>
                  ) : (
                    <label>
                      Guests
                      <select
                        value={guests}
                        onChange={(e) => setGuests(e.target.value)}
                      >
                        <option value="1">1 guest</option>
                        <option value="2">2 guests</option>
                      </select>
                    </label>
                  )}
                </div>
                {period === 'night' && (
                  <label>
                    Guests
                    <select
                      value={guests}
                      onChange={(e) => setGuests(e.target.value)}
                    >
                      <option value="1">1 guest</option>
                      <option value="2">2 guests</option>
                    </select>
                  </label>
                )}
                <label>
                  Anything on your mind?
                  <textarea
                    name="message"
                    rows={2}
                    placeholder="A special occasion, a question, a little request…"
                  />
                </label>
                <button
                  className="button primary"
                  type="submit"
                  disabled={submittingBooking}
                >
                  {submittingBooking ? 'Submitting request…' : 'Request booking & get deposit code'}{' '}
                  <ArrowUpRight size={17} />
                </button>
                <p className="form-note">
                  Creates a pending reservation hold with a unique booking code and bank deposit instructions.
                </p>
              </form>
            )}
          </section>
        </main>
        <footer>
          <div className="footer-top">
            <a className="brand" href="#home">
              <span className="brand-mark">Λ</span> caabana.
            </a>
            <p>
              A little closer to nature.
              <br />A little closer to yourself.
            </p>
            <div>
              <a href="#packages">Our cabins</a>
              <a href="#experience">The experience</a>
              <a href="#booking">Get in touch</a>
              <Link href="/track">Track My Booking</Link>
            </div>
          </div>
          <div className="footer-wordmark" aria-hidden="true">
            caabana.
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Caabana · Sri Lanka</span>
            <a
              className="designer-credit"
              href="https://www.charudesignstudio.us"
              target="_blank"
              rel="noopener noreferrer"
            >
              Design by <strong>Binoj Charuka</strong>
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>
        </footer>
      </div>
    </>
  );
}
