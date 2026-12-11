'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, ExternalLink, Plus, Save, Trash2, Upload } from 'lucide-react';
import AdminShell from '@/app/admin/_components/AdminShell';
import type { SiteContent } from '@/lib/booking/site-content';

interface CabinEditorItem {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  imageUrl: string;
  photoCaption: string;
  dayPriceLkr: number;
  nightPriceLkr: number;
  maxGuests: number;
}

function ImageField({
  id,
  label,
  value,
  csrfToken,
  onChange,
  onError,
}: {
  id: string;
  label: string;
  value: string;
  csrfToken: string;
  onChange: (nextUrl: string) => void;
  onError: (msg: string) => void;
}) {
  const [uploading, setUploading] = useState(false);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    onError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrfToken },
        body: form,
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; url?: string };
      if (!res.ok || !json.url) {
        onError(json.error || `Image upload failed (HTTP ${res.status}).`);
        return;
      }
      onChange(json.url);
    } catch {
      onError('Network error uploading image.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="admin-field">
      <label htmlFor={id}>{label}</label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <img
          src={value || '/images/hero.webp'}
          alt=""
          width={72}
          height={52}
          loading="lazy"
          decoding="async"
          style={{
            width: 72,
            height: 52,
            objectFit: 'cover',
            borderRadius: 8,
            border: '1px solid rgb(36 51 47 / 14%)',
            background: '#dce3dd',
            flexShrink: 0,
          }}
        />
        <input
          id={id}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="/images/hero.webp or https://..."
          style={{ flex: 1, minWidth: 180 }}
        />
        <label
          className="admin-btn admin-btn-secondary"
          style={{ cursor: uploading ? 'wait' : 'pointer', margin: 0 }}
        >
          <Upload size={15} aria-hidden="true" />
          <span>{uploading ? 'Uploading…' : 'Upload Photo'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileUpload}
            disabled={uploading}
            style={{ display: 'none' }}
          />
        </label>
      </div>
    </div>
  );
}

type SectionTab = 'hero' | 'cabins' | 'experience' | 'moments' | 'booking';

export default function ContentClient({
  username,
  csrfToken,
}: {
  username: string;
  csrfToken: string;
}) {
  const [tab, setTab] = useState<SectionTab>('hero');
  const [content, setContent] = useState<SiteContent | null>(null);
  const [cabins, setCabins] = useState<CabinEditorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch('/api/admin/content', { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || 'Could not load site content.');
          return;
        }
        setContent(json.content);
        setCabins(json.cabins || []);
      } catch {
        setError('Unable to reach server.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!content) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/content', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ content, cabins }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not save site content.');
        return;
      }
      setContent(json.content);
      setCabins(json.cabins || []);
      setNotice('Public website content and images updated.');
    } catch {
      setError('Network error saving site content.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell
      username={username}
      csrfToken={csrfToken}
      title="Site Content & Images"
      subtitle="Edit all text, captions, cabin details, and photos displayed on the public Caabana website."
      actions={
        <Link
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="admin-btn admin-btn-secondary"
        >
          <ExternalLink size={15} aria-hidden="true" /> View Public Site
        </Link>
      }
    >
      {error && (
        <div className="admin-alert admin-alert-error" role="alert" style={{ marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
          <AlertCircle size={16} aria-hidden="true" /> <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="admin-alert admin-alert-success" role="status" style={{ marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
          <CheckCircle2 size={16} aria-hidden="true" /> <span>{notice}</span>
        </div>
      )}

      {loading || !content ? (
        <div className="admin-card" aria-busy="true">Loading site content…</div>
      ) : (
        <form onSubmit={handleSave} style={{ display: 'grid', gap: 16 }}>
          <section className="admin-card" style={{ padding: '14px 16px' }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Content sections">
              {(
                [
                  ['hero', 'Hero & Slideshow'],
                  ['cabins', 'Cabins & Packages'],
                  ['experience', 'Experience & Inclusions'],
                  ['moments', 'Gallery Moments'],
                  ['booking', 'Booking & Footer'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  className={`admin-btn ${tab === key ? 'admin-btn-dark' : 'admin-btn-secondary'}`}
                  style={{ minHeight: 38, padding: '6px 12px' }}
                  onClick={() => setTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          {tab === 'hero' && (
            <section className="admin-card admin-form-grid">
              <h2>Hero Slideshow &amp; Copy</h2>
              <div style={{ display: 'grid', gap: 12 }}>
                {content.slides.map((s, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      background: '#f7f9f7',
                      border: '1px solid rgb(36 51 47 / 10%)',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>Slide {idx + 1}</strong>
                      {content.slides.length > 1 && (
                        <button
                          type="button"
                          className="admin-btn admin-btn-danger"
                          style={{ minHeight: 34, padding: '4px 10px' }}
                          onClick={() =>
                            setContent({
                              ...content,
                              slides: content.slides.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          <Trash2 size={14} aria-hidden="true" /> Remove
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                      <div className="admin-field">
                        <label htmlFor={`slide-cabin-${idx}`}>Hero title (Cabin)</label>
                        <select
                          id={`slide-cabin-${idx}`}
                          value={s.cabinName}
                          onChange={(e) => {
                            const next = [...content.slides];
                            next[idx] = { ...s, cabinName: e.target.value as 'Bliss' | 'Escape' };
                            setContent({ ...content, slides: next });
                          }}
                        >
                          <option value="Bliss">Bliss</option>
                          <option value="Escape">Escape</option>
                        </select>
                      </div>
                      <div className="admin-field">
                        <label htmlFor={`slide-cap-${idx}`}>Headline caption</label>
                        <input
                          id={`slide-cap-${idx}`}
                          required
                          value={s.caption}
                          onChange={(e) => {
                            const next = [...content.slides];
                            next[idx] = { ...s, caption: e.target.value };
                            setContent({ ...content, slides: next });
                          }}
                        />
                      </div>
                    </div>
                    <ImageField
                      id={`slide-img-${idx}`}
                      label="Slide background image"
                      value={s.image}
                      csrfToken={csrfToken}
                      onError={setError}
                      onChange={(url) => {
                        const next = [...content.slides];
                        next[idx] = { ...s, image: url };
                        setContent({ ...content, slides: next });
                      }}
                    />
                  </div>
                ))}
                {content.slides.length < 8 && (
                  <div>
                    <button
                      type="button"
                      className="admin-btn admin-btn-secondary"
                      onClick={() =>
                        setContent({
                          ...content,
                          slides: [
                            ...content.slides,
                            { cabinName: 'Bliss', image: '/images/hero.webp', caption: 'A slower pace.' },
                          ],
                        })
                      }
                    >
                      <Plus size={15} aria-hidden="true" /> Add Hero Slide
                    </button>
                  </div>
                )}
              </div>

              <div className="admin-field">
                <label htmlFor="hero-sub">Hero subtitle</label>
                <textarea
                  id="hero-sub"
                  rows={2}
                  required
                  value={content.heroSubtitle}
                  onChange={(e) => setContent({ ...content, heroSubtitle: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <div className="admin-field">
                  <label htmlFor="hero-cta">Hero link label</label>
                  <input
                    id="hero-cta"
                    required
                    value={content.heroCtaLabel}
                    onChange={(e) => setContent({ ...content, heroCtaLabel: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="hero-fl">Hero footer left</label>
                  <input
                    id="hero-fl"
                    required
                    value={content.heroFootLeft}
                    onChange={(e) => setContent({ ...content, heroFootLeft: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="hero-fr">Hero footer right</label>
                  <input
                    id="hero-fr"
                    required
                    value={content.heroFootRight}
                    onChange={(e) => setContent({ ...content, heroFootRight: e.target.value })}
                  />
                </div>
              </div>
            </section>
          )}

          {tab === 'cabins' && (
            <section className="admin-card admin-form-grid">
              <h2>Packages Section &amp; Cabins</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                <div className="admin-field">
                  <label htmlFor="pkg-head">Packages heading</label>
                  <textarea
                    id="pkg-head"
                    rows={2}
                    required
                    value={content.packagesHeading}
                    onChange={(e) => setContent({ ...content, packagesHeading: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="pkg-sub">Packages subtitle</label>
                  <textarea
                    id="pkg-sub"
                    rows={2}
                    required
                    value={content.packagesSubtitle}
                    onChange={(e) => setContent({ ...content, packagesSubtitle: e.target.value })}
                  />
                </div>
              </div>
              <div className="admin-field">
                <label htmlFor="pkg-note">Packages bottom note</label>
                <input
                  id="pkg-note"
                  required
                  value={content.packagesNote}
                  onChange={(e) => setContent({ ...content, packagesNote: e.target.value })}
                />
              </div>

              {cabins.map((c, idx) => (
                <div
                  key={c.id}
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    background: '#f7f9f7',
                    border: '1px solid rgb(36 51 47 / 10%)',
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  <strong>{c.name} Cabin</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                    <div className="admin-field">
                      <label htmlFor={`cab-cap-${c.id}`}>Photo badge caption</label>
                      <input
                        id={`cab-cap-${c.id}`}
                        required
                        value={c.photoCaption}
                        onChange={(e) => {
                          const next = [...cabins];
                          next[idx] = { ...c, photoCaption: e.target.value };
                          setCabins(next);
                        }}
                      />
                    </div>
                    <div className="admin-field">
                      <label htmlFor={`cab-tag-${c.id}`}>Tagline</label>
                      <input
                        id={`cab-tag-${c.id}`}
                        required
                        value={c.tagline}
                        onChange={(e) => {
                          const next = [...cabins];
                          next[idx] = { ...c, tagline: e.target.value };
                          setCabins(next);
                        }}
                      />
                    </div>
                    <div className="admin-field">
                      <label htmlFor={`cab-day-${c.id}`}>Day retreat rate (LKR)</label>
                      <input
                        id={`cab-day-${c.id}`}
                        type="number"
                        min={500}
                        required
                        value={c.dayPriceLkr}
                        onChange={(e) => {
                          const next = [...cabins];
                          next[idx] = { ...c, dayPriceLkr: Number(e.target.value) };
                          setCabins(next);
                        }}
                      />
                    </div>
                    <div className="admin-field">
                      <label htmlFor={`cab-night-${c.id}`}>Overnight rate (LKR)</label>
                      <input
                        id={`cab-night-${c.id}`}
                        type="number"
                        min={500}
                        required
                        value={c.nightPriceLkr}
                        onChange={(e) => {
                          const next = [...cabins];
                          next[idx] = { ...c, nightPriceLkr: Number(e.target.value) };
                          setCabins(next);
                        }}
                      />
                    </div>
                  </div>
                  <div className="admin-field">
                    <label htmlFor={`cab-desc-${c.id}`}>Experience description</label>
                    <textarea
                      id={`cab-desc-${c.id}`}
                      rows={2}
                      required
                      value={c.description}
                      onChange={(e) => {
                        const next = [...cabins];
                        next[idx] = { ...c, description: e.target.value };
                        setCabins(next);
                      }}
                    />
                  </div>
                  <ImageField
                    id={`cab-img-${c.id}`}
                    label={`${c.name} photo`}
                    value={c.imageUrl}
                    csrfToken={csrfToken}
                    onError={setError}
                    onChange={(url) => {
                      const next = [...cabins];
                      next[idx] = { ...c, imageUrl: url };
                      setCabins(next);
                    }}
                  />
                </div>
              ))}
            </section>
          )}

          {tab === 'experience' && (
            <section className="admin-card admin-form-grid">
              <h2>Experience &amp; Inclusions</h2>
              <div className="admin-field">
                <label htmlFor="exp-head">Section heading</label>
                <textarea
                  id="exp-head"
                  rows={2}
                  required
                  value={content.experienceHeading}
                  onChange={(e) => setContent({ ...content, experienceHeading: e.target.value })}
                />
              </div>
              {content.inclusions.map((inc, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    background: '#f7f9f7',
                    border: '1px solid rgb(36 51 47 / 10%)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: 10,
                  }}
                >
                  <div className="admin-field">
                    <label htmlFor={`inc-tn-${idx}`}>Overnight title #{idx + 1}</label>
                    <input
                      id={`inc-tn-${idx}`}
                      required
                      value={inc.titleNight}
                      onChange={(e) => {
                        const next = [...content.inclusions];
                        next[idx] = { ...inc, titleNight: e.target.value };
                        setContent({ ...content, inclusions: next });
                      }}
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor={`inc-dn-${idx}`}>Overnight description</label>
                    <input
                      id={`inc-dn-${idx}`}
                      required
                      value={inc.descNight}
                      onChange={(e) => {
                        const next = [...content.inclusions];
                        next[idx] = { ...inc, descNight: e.target.value };
                        setContent({ ...content, inclusions: next });
                      }}
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor={`inc-td-${idx}`}>Day retreat title #{idx + 1}</label>
                    <input
                      id={`inc-td-${idx}`}
                      required
                      value={inc.titleDay}
                      onChange={(e) => {
                        const next = [...content.inclusions];
                        next[idx] = { ...inc, titleDay: e.target.value };
                        setContent({ ...content, inclusions: next });
                      }}
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor={`inc-dd-${idx}`}>Day retreat description</label>
                    <input
                      id={`inc-dd-${idx}`}
                      required
                      value={inc.descDay}
                      onChange={(e) => {
                        const next = [...content.inclusions];
                        next[idx] = { ...inc, descDay: e.target.value };
                        setContent({ ...content, inclusions: next });
                      }}
                    />
                  </div>
                </div>
              ))}
            </section>
          )}

          {tab === 'moments' && (
            <section className="admin-card admin-form-grid">
              <h2>Gallery Moments</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                <div className="admin-field">
                  <label htmlFor="mom-head">Moments heading</label>
                  <textarea
                    id="mom-head"
                    rows={2}
                    required
                    value={content.momentsHeading}
                    onChange={(e) => setContent({ ...content, momentsHeading: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="mom-sub">Moments subtitle</label>
                  <textarea
                    id="mom-sub"
                    rows={2}
                    required
                    value={content.momentsSubtitle}
                    onChange={(e) => setContent({ ...content, momentsSubtitle: e.target.value })}
                  />
                </div>
              </div>
              {content.moments.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    background: '#f7f9f7',
                    border: '1px solid rgb(36 51 47 / 10%)',
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  <strong>Gallery Photo #{idx + 1}</strong>
                  <div className="admin-field">
                    <label htmlFor={`mom-alt-${idx}`}>Image description (alt text)</label>
                    <input
                      id={`mom-alt-${idx}`}
                      required
                      value={m.alt}
                      onChange={(e) => {
                        const next = [...content.moments];
                        next[idx] = { ...m, alt: e.target.value };
                        setContent({ ...content, moments: next });
                      }}
                    />
                  </div>
                  <ImageField
                    id={`mom-img-${idx}`}
                    label="Photo"
                    value={m.image}
                    csrfToken={csrfToken}
                    onError={setError}
                    onChange={(url) => {
                      const next = [...content.moments];
                      next[idx] = { ...m, image: url };
                      setContent({ ...content, moments: next });
                    }}
                  />
                </div>
              ))}
            </section>
          )}

          {tab === 'booking' && (
            <section className="admin-card admin-form-grid">
              <h2>Booking Section &amp; Footer</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                <div className="admin-field">
                  <label htmlFor="bk-head">Booking heading</label>
                  <textarea
                    id="bk-head"
                    rows={2}
                    required
                    value={content.bookingHeading}
                    onChange={(e) => setContent({ ...content, bookingHeading: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="bk-sub">Booking subtitle</label>
                  <textarea
                    id="bk-sub"
                    rows={2}
                    required
                    value={content.bookingSubtitle}
                    onChange={(e) => setContent({ ...content, bookingSubtitle: e.target.value })}
                  />
                </div>
              </div>
              <ImageField
                id="bk-bg"
                label="Booking section background photo"
                value={content.bookingBackgroundImage}
                csrfToken={csrfToken}
                onError={setError}
                onChange={(url) => setContent({ ...content, bookingBackgroundImage: url })}
              />
              <div className="admin-field">
                <label htmlFor="ft-tag">Footer tagline</label>
                <textarea
                  id="ft-tag"
                  rows={2}
                  required
                  value={content.footerTagline}
                  onChange={(e) => setContent({ ...content, footerTagline: e.target.value })}
                />
              </div>
            </section>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="admin-btn admin-btn-primary" disabled={saving}>
              <Save size={16} aria-hidden="true" />
              {saving ? 'Saving changes…' : 'Save & Publish to Site'}
            </button>
          </div>
        </form>
      )}
    </AdminShell>
  );
}
