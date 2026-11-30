import { z } from 'zod';
import { Id, IsoDate, IsoDateTime, LocalizedText } from '../common';

// Section 9.3 (FAQ), 9.5 (legal), 6.3 (ID verification sessions), 9.3–9.4 support payloads.

export const LegalDocId = z.enum([
  'terms',
  'privacy',
  'house_rules',
  'waiver',
  'impressum',
  'cookies',
]);
export type LegalDocId = z.infer<typeof LegalDocId>;

/** LEGAL-01: served as web pages so they can change without a release. */
export const LegalDoc = z.object({
  id: LegalDocId,
  version: z.string(),
  effectiveDate: IsoDate,
  title: LocalizedText,
  url: LocalizedText,
  /** ACC-05: must be accepted at sign-up and re-accepted on version change (LEGAL-02). */
  requiresAcceptance: z.boolean(),
});
export type LegalDoc = z.infer<typeof LegalDoc>;

/** HELP-02: FAQ in the requested language. */
export const Faq = z.object({
  language: z.string(),
  categories: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      items: z.array(z.object({ id: z.string(), question: z.string(), answer: z.string() })),
    }),
  ),
});

/** IDV-01: session for the vendor SDK (IdVerificationProvider). */
export const IdVerificationSession = z.object({
  sessionId: Id,
  provider: z.string(),
  sdkToken: z.string(),
  expiresAt: IsoDateTime,
});

/** Photos are sent as base64 in V1 (small, client-compressed). */
export const ImageUpload = z.object({
  contentType: z.enum(['image/jpeg', 'image/png']),
  dataBase64: z.string(),
});

/** SESS-01 / SESS-05. */
export const IssueCategory = z.enum(['equipment', 'cleanliness', 'door_lock', 'other']);
export const ReportIssueInput = z.object({
  context: z.enum(['check_in', 'report']),
  bookingId: Id.optional(),
  studioId: Id.optional(),
  category: IssueCategory,
  text: z.string().optional(),
  photos: z.array(ImageUpload).max(5).optional(),
});

/** HELP-05. */
export const FeedbackCategory = z.enum([
  'equipment',
  'time_slots_pricing',
  'new_location',
  'app',
  'other',
]);
export const FeedbackInput = z.object({
  categories: z.array(FeedbackCategory),
  text: z.string().min(1),
  screenshot: ImageUpload.optional(),
});

/** SESS-04. */
export const LostItemInput = z.object({
  item: z.string().min(1),
  description: z.string().optional(),
  studioId: Id,
  date: IsoDate,
  bookingId: Id.optional(),
});

/** EMRG-03: every emergency tap is logged with context. Works logged out. */
export const EmergencyAction = z.enum([
  'opened',
  'call_144',
  'call_112',
  'call_117',
  'call_safety_line',
]);
export const EmergencyInput = z.object({
  action: EmergencyAction,
  bookingId: Id.optional(),
  hubId: Id.optional(),
  studioId: Id.optional(),
  at: IsoDateTime,
});

export const Created = z.object({ id: Id });
