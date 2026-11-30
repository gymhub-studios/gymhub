import { z } from 'zod';

/** Opaque identifier. */
export const Id = z.string().min(1);

/** ISO 8601 date-time WITH offset, e.g. 2027-07-03T18:00:00+02:00 (NFR-07). */
export const IsoDateTime = z.iso.datetime({ offset: true });

/** ISO 8601 calendar date in the hub's timezone, e.g. 2027-07-03. */
export const IsoDate = z.iso.date();

/** Local wall-clock time "HH:mm". "24:00" is allowed as a closing time. */
export const LocalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/);

/** Money: CHF as integer Rappen (1 CHF = 100). Format only at display time. */
export const Rappen = z.int();

export const Currency = z.literal('CHF');

/** Supported UI languages (cfg.i18n.languages). [Later] fr, it. */
export const Language = z.enum(['de', 'en']);
export type Language = z.infer<typeof Language>;

/** User-facing text that the backend serves in every supported language. */
export const LocalizedText = z.object({
  de: z.string(),
  en: z.string(),
  fr: z.string().optional(),
  it: z.string().optional(),
});
export type LocalizedText = z.infer<typeof LocalizedText>;

export const Photo = z.object({
  url: z.string(),
  alt: LocalizedText.optional(),
});
export type Photo = z.infer<typeof Photo>;

export const Address = z.object({
  street: z.string(),
  number: z.string(),
  postcode: z.string(),
  city: z.string(),
  /** ISO 3166-1 alpha-2. TBD-42: non-Swiss addresses allowed. */
  country: z.string().length(2),
});
export type Address = z.infer<typeof Address>;

export const Geo = z.object({ lat: z.number(), lng: z.number() });

export const Weekday = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export type Weekday = z.infer<typeof Weekday>;

/** Opening hours per weekday in the hub's local time. Missing day = closed. */
export const WeeklyHours = z.partialRecord(
  Weekday,
  z.object({ open: LocalTime, close: LocalTime }),
);
export type WeeklyHours = z.infer<typeof WeeklyHours>;

export const Ok = z.object({ ok: z.literal(true) });
