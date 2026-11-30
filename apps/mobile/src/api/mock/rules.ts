import type {
  AccessWindow,
  ConfigValues,
  Party,
  PriceBreakdown,
  WeeklyHours,
} from '@gymhub/contract';
import { partySize } from '@gymhub/contract';
import { HOUR, MINUTE, toZonedIso, zonedHour, zonedInstant, zonedWeekday } from '@/lib/time';
import { TZDate } from '@date-fns/tz';

// Business rules the real backend will own. They live here only because MockApi plays the
// backend in phase 1; the UI must never import this file.

/**
 * Placeholder prices from spec section 11 (TBD-51), CHF/h VAT incl.:
 *  - 29 off-peak: Mon–Fri 09–16
 *  - 41 peak: Mon–Fri 17–21
 *  - 36 standard: everything else, incl. weekends (gaps in the spec rules default to standard)
 *  - + CHF 5 per extra person
 */
export function basePrice(
  start: Date,
  tz: string,
): { amount: number; badge?: 'off_peak' | 'peak' } {
  const day = new TZDate(start, tz).getDay();
  const weekend = day === 0 || day === 6;
  const h = zonedHour(start, tz);
  if (!weekend && h >= 9 && h < 16) return { amount: 2900, badge: 'off_peak' };
  if (!weekend && h >= 17 && h < 21) return { amount: 4100, badge: 'peak' };
  return { amount: 3600 };
}

export const EXTRA_PERSON = 500;

export function slotPrice(start: Date, tz: string, size: number) {
  const base = basePrice(start, tz);
  return { amount: base.amount + EXTRA_PERSON * (size - 1), badge: base.badge };
}

function hhmm(d: Date, tz: string) {
  const z = new TZDate(d, tz);
  return `${String(z.getHours()).padStart(2, '0')}:${String(z.getMinutes()).padStart(2, '0')}`;
}

export function vatIncluded(total: number, ratePct: number): number {
  return Math.round((total * ratePct) / (100 + ratePct));
}

export function priceBreakdown(
  start: Date,
  slotCount: number,
  party: Party,
  tz: string,
  cfg: ConfigValues,
): PriceBreakdown {
  const size = partySize(party);
  const lines: PriceBreakdown['lines'] = [];
  let subtotal = 0;
  for (let i = 0; i < slotCount; i++) {
    const s = new Date(start.getTime() + i * HOUR);
    const e = new Date(s.getTime() + HOUR);
    const { amount } = basePrice(s, tz);
    const label = `${hhmm(s, tz)}–${hhmm(e, tz)}`;
    lines.push({ label: { de: `Studio ${label}`, en: `Studio ${label}` }, amount });
    subtotal += amount;
  }
  if (size > 1) {
    const extra = EXTRA_PERSON * (size - 1) * slotCount;
    lines.push({
      label: {
        de: `${size - 1} zusätzliche Person${size > 2 ? 'en' : ''}`,
        en: `${size - 1} extra ${size > 2 ? 'people' : 'person'}`,
      },
      amount: extra,
    });
    subtotal += extra;
  }
  const pct = cfg.levels.discount_pct;
  if (pct > 0) {
    const discount = -Math.round((subtotal * pct) / 100);
    lines.push({
      label: { de: `Level-Rabatt ${pct}%`, en: `Level discount ${pct}%` },
      amount: discount,
    });
    subtotal += discount;
  }
  return {
    currency: 'CHF',
    lines,
    total: subtotal,
    vatAmount: vatIncluded(subtotal, cfg.pricing.vat_rate_pct),
    vatRatePct: cfg.pricing.vat_rate_pct,
  };
}

/** Bookable slot starts for a date, from cfg.hub.opening_hours (hourly, aligned on :00). */
export function slotStartsForDate(
  date: string,
  tz: string,
  hours: WeeklyHours,
  slotMin: number,
): Date[] {
  const day = hours[zonedWeekday(date, tz)];
  if (!day) return [];
  const open = zonedInstant(date, day.open, tz).getTime();
  const close = zonedInstant(date, day.close, tz).getTime();
  const out: Date[] = [];
  for (let t = open; t + slotMin * MINUTE <= close; t += slotMin * MINUTE) out.push(new Date(t));
  return out;
}

export function withinOpeningHours(
  start: Date,
  end: Date,
  tz: string,
  hours: WeeklyHours,
): boolean {
  const date = toZonedIso(start, tz).slice(0, 10);
  const day = hours[zonedWeekday(date, tz)];
  if (!day) return false;
  return (
    start.getTime() >= zonedInstant(date, day.open, tz).getTime() &&
    end.getTime() <= zonedInstant(date, day.close, tz).getTime()
  );
}

/** CANC-01 deadlines. */
export function bookingPolicy(start: Date, tz: string, cfg: ConfigValues) {
  return {
    fullRefundUntil: toZonedIso(start.getTime() - cfg.cancel.full_refund_before_h * HOUR, tz),
    partialRefundUntil: toZonedIso(start.getTime() - cfg.cancel.partial_refund_before_h * HOUR, tz),
    partialRefundPct: cfg.cancel.partial_refund_pct,
  };
}

/** ACCESS-01, TURN-01: the studio opens early only if the previous slot in it is free. */
export function accessWindow(
  start: Date,
  end: Date,
  tz: string,
  cfg: ConfigValues,
  previousSlotFree: boolean,
): AccessWindow {
  const early = previousSlotFree && cfg.access.studio_entry_before_min > 0;
  return {
    hubFrom: toZonedIso(start.getTime() - cfg.access.hub_entry_before_min * MINUTE, tz),
    hubUntil: toZonedIso(end.getTime() + cfg.access.exit_grace_after_min * MINUTE, tz),
    studioFrom: toZonedIso(
      start.getTime() - (early ? cfg.access.studio_entry_before_min * MINUTE : 0),
      tz,
    ),
    studioUntil: toZonedIso(end, tz),
    studioEarlyEntry: early,
  };
}

/** CANC-01 refund tier at `now`. */
export function refundTier(start: Date, now: Date, cfg: ConfigValues) {
  const hoursBefore = (start.getTime() - now.getTime()) / HOUR;
  if (hoursBefore >= cfg.cancel.full_refund_before_h) return { tier: 'full' as const, pct: 100 };
  if (hoursBefore >= cfg.cancel.partial_refund_before_h)
    return { tier: 'partial' as const, pct: cfg.cancel.partial_refund_pct };
  return { tier: 'none' as const, pct: 0 };
}

/** Deterministic pseudo-random 0–99 for a string (FNV-1a). */
export function hash100(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % 100;
}

/** Spec section 11: about 30% of slots are pre-booked by "other members". */
export function isPrebooked(studioId: string, start: Date): boolean {
  return hash100(`${studioId}|${start.toISOString()}`) < 30;
}

/** Deterministic 6-digit door code (ACCESS-06 mock). */
export function doorCode(bookingId: string, participantId: string): string {
  let h = 0x811c9dc5;
  const s = `${bookingId}|${participantId}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return String((h >>> 0) % 1_000_000).padStart(6, '0');
}
