import { z } from 'zod';
import { Address, Id, IsoDate, IsoDateTime, Language } from '../common';

// Section 3 (User), 5 (roles, levels), 6 (account, identity), 9.1–9.2.

export const UserRole = z.enum(['individual', 'coach']);
export type UserRole = z.infer<typeof UserRole>;

export const Level = z.enum(['bronze', 'silver', 'gold']);
export type Level = z.infer<typeof Level>;

/** IDV-02. */
export const IdVerificationStatus = z.enum([
  'not_started',
  'in_progress',
  'pending_review',
  'approved',
  'rejected',
  'retry_required',
]);
export type IdVerificationStatus = z.infer<typeof IdVerificationStatus>;

/** IDV-06 reason categories. */
export const IdRejectionReason = z.enum([
  'blurry',
  'expired',
  'mismatch',
  'underage',
  'duplicate',
  'other',
]);

export const IdVerification = z.object({
  status: IdVerificationStatus,
  attemptsUsed: z.int().min(0),
  maxAttempts: z.int().positive(),
  rejectionReason: IdRejectionReason.optional(),
  /** IDV-07: "Usually takes under X minutes". */
  reviewEtaMin: z.int().optional(),
  decidedAt: IsoDateTime.optional(),
});
export type IdVerification = z.infer<typeof IdVerification>;

/** Booking-ready steps (section 6.2), computed by the backend. */
export const ReadinessStep = z.enum([
  'email_verified',
  'phone_verified',
  'details_complete',
  'documents_accepted',
  'id_approved',
  'payment_method',
]);
export type ReadinessStep = z.infer<typeof ReadinessStep>;

export const Readiness = z.object({
  bookingReady: z.boolean(),
  missing: z.array(ReadinessStep),
});

export const CoachApplicationStatus = z.enum(['none', 'pending', 'approved', 'rejected']);

export const LevelProgress = z.object({
  hoursInWindow: z.number(),
  windowDays: z.int(),
  nextLevel: Level.optional(),
  hoursToNext: z.number().optional(),
});

export const Consent = z.object({ granted: z.boolean(), at: IsoDateTime.optional() });

export const NotificationPrefs = z.object({
  reminders: z.boolean(),
  extensionOffers: z.boolean(),
  marketing: z.boolean(),
});

/** PAY-06. */
export const BillingDetails = z.object({
  companyName: z.string().optional(),
  address: Address.optional(),
  /** Swiss UID / VAT number. */
  uid: z.string().optional(),
});
export type BillingDetails = z.infer<typeof BillingDetails>;

export const AcceptedDocument = z.object({
  docId: z.string(),
  version: z.string(),
  acceptedAt: IsoDateTime,
});
export type AcceptedDocument = z.infer<typeof AcceptedDocument>;

export const User = z.object({
  id: Id,
  role: UserRole,
  coachApplication: CoachApplicationStatus,
  level: Level,
  levelProgress: LevelProgress,
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  email: z.string().optional(),
  emailVerified: z.boolean(),
  phone: z.string().optional(),
  phoneVerified: z.boolean(),
  address: Address.optional(),
  dateOfBirth: IsoDate.optional(),
  photoUrl: z.string().optional(),
  language: Language,
  idVerification: IdVerification,
  /** IDV-03: name and date of birth are locked after ID approval. */
  identityLocked: z.boolean(),
  acceptedDocuments: z.array(AcceptedDocument),
  /** LEGAL-02: documents whose current version the user has not accepted yet. */
  documentsToAccept: z.array(z.string()),
  consents: z.object({ marketing: Consent, analytics: Consent }),
  notificationPrefs: NotificationPrefs,
  billing: BillingDetails.optional(),
  readiness: Readiness,
  /** ONB-04: show the "Your first visit" screen before the first booking. */
  hasCompletedBooking: z.boolean(),
  createdAt: IsoDateTime,
});
export type User = z.infer<typeof User>;

/** updateMe(patch). Name/DOB are rejected with identity_locked after ID approval (IDV-03). */
export const UpdateMeInput = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  dateOfBirth: IsoDate.optional(),
  address: Address.optional(),
  /** Changing email or phone requires re-verification (PROF-03, AUTH-04). */
  email: z.email().optional(),
  phone: z.string().optional(),
  language: Language.optional(),
  notificationPrefs: NotificationPrefs.partial().optional(),
  consents: z.object({ marketing: z.boolean(), analytics: z.boolean() }).partial().optional(),
  billing: BillingDetails.optional(),
});
export type UpdateMeInput = z.infer<typeof UpdateMeInput>;

/** ROLE-02. */
export const CoachApplicationInput = z.object({
  businessName: z.string().min(1),
  uid: z.string().optional(),
  websiteOrInstagram: z.string().optional(),
  qualification: z.string().min(1),
});
