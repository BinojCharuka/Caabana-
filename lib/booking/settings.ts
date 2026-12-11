import type { PoolClient } from 'pg';
import { query } from '@/lib/db/pool';

if (typeof window !== 'undefined') {
  throw new Error('lib/booking/settings must never be imported in client-side code.');
}

import { DEFAULT_SITE_CONTENT, type SiteContent } from '@/lib/booking/site-content';

export interface CabinRecord {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  dayPriceLkr: number;
  nightPriceLkr: number;
  maxGuests: number;
  imageUrl: string;
  photoCaption: string;
  isActive: boolean;
}

export interface AppSettingsRecord {
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  bankBranch: string;
  whatsappNumber: string;
  checkInTime: string;
  checkOutTime: string;
  dayStartTime: string;
  dayEndTime: string;
  defaultDepositPercent: number;
  holdExpirationMinutes: number;
  allowSameDayTurnaround: boolean;
  bookingRestrictions: string;
  bookingInstructions: string;
}

export async function getActiveCabins(client?: PoolClient): Promise<CabinRecord[]> {
  const sql = `
    SELECT id, slug, name, tagline, description, day_price_lkr, night_price_lkr, max_guests,
           image_url, photo_caption, is_active
    FROM cabins
    ORDER BY id ASC
  `;
  const res = client
    ? await client.query(sql)
    : await query(sql);

  return res.rows.map((r) => ({
    id: Number(r.id),
    slug: String(r.slug),
    name: String(r.name),
    tagline: String(r.tagline),
    description: String(r.description),
    dayPriceLkr: Number(r.day_price_lkr),
    nightPriceLkr: Number(r.night_price_lkr),
    maxGuests: Number(r.max_guests),
    imageUrl: String(r.image_url || '/images/hero.webp'),
    photoCaption: String(r.photo_caption || ''),
    isActive: Boolean(r.is_active),
  }));
}

export async function getSiteContent(client?: PoolClient): Promise<SiteContent> {
  const sql = `SELECT content FROM site_content WHERE singleton_guard = TRUE LIMIT 1`;
  const res = client ? await client.query(sql) : await query(sql);
  const raw = res.rows[0]?.content;
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_SITE_CONTENT;
  }
  return { ...DEFAULT_SITE_CONTENT, ...(raw as Partial<SiteContent>) };
}

export async function getAppSettings(client?: PoolClient): Promise<AppSettingsRecord> {
  const sql = `
    SELECT
      bank_name, account_holder, account_number, bank_branch, whatsapp_number,
      check_in_time, check_out_time, day_start_time, day_end_time,
      default_deposit_percent, hold_expiration_minutes, allow_same_day_turnaround,
      booking_restrictions, booking_instructions
    FROM app_settings
    WHERE singleton_guard = TRUE
    LIMIT 1
  `;
  const res = client ? await client.query(sql) : await query(sql);
  const r = res.rows[0];
  if (!r) {
    throw new Error('Application settings are not initialized. Run db:seed.');
  }
  return {
    bankName: String(r.bank_name),
    accountHolder: String(r.account_holder),
    accountNumber: String(r.account_number),
    bankBranch: String(r.bank_branch),
    whatsappNumber: String(r.whatsapp_number),
    checkInTime: String(r.check_in_time),
    checkOutTime: String(r.check_out_time),
    dayStartTime: String(r.day_start_time),
    dayEndTime: String(r.day_end_time),
    defaultDepositPercent: Number(r.default_deposit_percent),
    holdExpirationMinutes: Number(r.hold_expiration_minutes),
    allowSameDayTurnaround: Boolean(r.allow_same_day_turnaround),
    bookingRestrictions: String(r.booking_restrictions),
    bookingInstructions: String(r.booking_instructions),
  };
}
