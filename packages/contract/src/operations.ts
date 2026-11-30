import { z } from 'zod';
import { Id, IsoDate, IsoDateTime, Language, Ok } from './common';
import { RemoteConfig } from './config';
import { ApiErrorCode } from './errors';
import { AuthMethod, OtpChallenge, Session, StartAuthResult, VerifyOtpResult } from './domain/auth';
import {
  AccessCredential,
  Booking,
  ConfirmBookingResult,
  Door,
  ExtensionOffer,
  Hold,
  Invite,
  InviteContact,
  Participant,
  RefundQuote,
} from './domain/booking';
import { Hub, HubDetail, Studio } from './domain/catalogue';
import {
  Created,
  EmergencyInput,
  Faq,
  FeedbackInput,
  IdVerificationSession,
  ImageUpload,
  LegalDoc,
  LegalDocId,
  LostItemInput,
  ReportIssueInput,
} from './domain/content';
import { Payment, PaymentMethod, SetupIntent } from './domain/payment';
import { Availability, Party } from './domain/pricing';
import { CoachApplicationInput, IdVerification, UpdateMeInput, User } from './domain/user';

// Section 11: the GymHubApi contract. Each operation declares its HTTP mapping so that the
// future backend, HttpApi and the generated OpenAPI file all derive from this one table.
//
// HTTP mapping rule (used by HttpApi and the OpenAPI generator):
//   - `{name}` segments in `path` are taken from the input object;
//   - remaining input fields go to the query string for GET/DELETE, and to the JSON body otherwise.

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** none = public; optional = works logged out, personalised when logged in; required = 401 without a session. */
export type AuthMode = 'none' | 'optional' | 'required';

export interface OperationDef<
  I extends z.ZodObject | undefined = z.ZodObject | undefined,
  O extends z.ZodType = z.ZodType,
> {
  method: HttpMethod;
  path: string;
  auth: AuthMode;
  summary: string;
  /** Spec requirement IDs this operation serves. */
  refs: readonly string[];
  input: I;
  output: O;
  errors: readonly ApiErrorCode[];
}

function op<I extends z.ZodObject | undefined, O extends z.ZodType>(
  def: OperationDef<I, O>,
): OperationDef<I, O> {
  return def;
}

const bookingId = z.object({ bookingId: Id });

/** CANC-01/03: the cancelled booking and the refund payment, if any. */
const CancelResult = z.object({ booking: Booking, refund: Payment.optional() });

export const operations = {
  // ── Config ────────────────────────────────────────────────────────────
  getConfig: op({
    method: 'GET',
    path: '/config',
    auth: 'none',
    summary: 'All cfg.* values with hub/role/level overrides (section 4)',
    refs: ['NFR-09'],
    input: undefined,
    output: RemoteConfig,
    errors: [],
  }),

  // ── Auth ──────────────────────────────────────────────────────────────
  startAuth: op({
    method: 'POST',
    path: '/auth/start',
    auth: 'none',
    summary: 'Start sign-up or login. Email sends a code; Apple/Google exchange an identity token.',
    refs: ['ACC-01', 'ACC-02', 'AUTH-01'],
    input: z.object({
      method: AuthMethod,
      /** Email address, or the provider identity token for apple/google. */
      identifier: z.string().min(1),
    }),
    output: StartAuthResult,
    errors: ['validation_failed', 'rate_limited'],
  }),
  startPhoneVerification: op({
    method: 'POST',
    path: '/me/phone/verification',
    auth: 'required',
    summary: 'Send an SMS code to verify the phone number (Twilio Verify, via backend)',
    refs: ['ACC-03', 'ACC-04', 'AUTH-04'],
    input: z.object({ phone: z.string().min(1) }),
    output: OtpChallenge,
    errors: ['phone_taken', 'validation_failed', 'rate_limited'],
  }),
  verifyOtp: op({
    method: 'POST',
    path: '/auth/verify',
    auth: 'optional',
    summary: 'Verify an email code (returns a session) or an SMS code (marks the phone verified)',
    refs: ['ACC-02', 'ACC-03'],
    input: z.object({ channel: z.enum(['email', 'sms']), challengeId: Id, code: z.string() }),
    output: VerifyOtpResult,
    errors: ['otp_invalid', 'otp_expired', 'otp_attempts_exceeded'],
  }),
  refreshSession: op({
    method: 'POST',
    path: '/auth/refresh',
    auth: 'none',
    summary: 'Exchange a refresh token for a new session',
    refs: ['AUTH-01'],
    input: z.object({ refreshToken: z.string() }),
    output: Session,
    errors: ['unauthorized'],
  }),
  logout: op({
    method: 'POST',
    path: '/auth/logout',
    auth: 'required',
    summary: 'Revoke the current session',
    refs: ['AUTH-05'],
    input: undefined,
    output: Ok,
    errors: [],
  }),

  // ── Profile ───────────────────────────────────────────────────────────
  getMe: op({
    method: 'GET',
    path: '/me',
    auth: 'required',
    summary: 'Current user, including booking-readiness',
    refs: ['PROF-01', 'ACC-07', 'HOME-03'],
    input: undefined,
    output: User,
    errors: [],
  }),
  updateMe: op({
    method: 'PATCH',
    path: '/me',
    auth: 'required',
    summary: 'Update profile, settings, consents and billing details',
    refs: ['PROF-03', 'SET-01', 'SET-03', 'SET-04', 'PAY-06'],
    input: UpdateMeInput,
    output: User,
    errors: ['identity_locked', 'email_taken', 'phone_taken', 'validation_failed'],
  }),
  uploadPhoto: op({
    method: 'PUT',
    path: '/me/photo',
    auth: 'required',
    summary: 'Upload the profile photo',
    refs: ['PROF-02'],
    input: ImageUpload,
    output: User,
    errors: ['validation_failed'],
  }),
  deleteAccount: op({
    method: 'DELETE',
    path: '/me',
    auth: 'required',
    summary: 'Delete the account; upcoming bookings are cancelled under normal refund rules',
    refs: ['DEL-01', 'DEL-02', 'DEL-03'],
    input: undefined,
    output: Ok,
    errors: [],
  }),

  // ── Legal ─────────────────────────────────────────────────────────────
  getLegalDocs: op({
    method: 'GET',
    path: '/legal-docs',
    auth: 'none',
    summary: 'Current legal documents with versions',
    refs: ['LEGAL-01'],
    input: undefined,
    output: z.array(LegalDoc),
    errors: [],
  }),
  acceptDocuments: op({
    method: 'POST',
    path: '/me/accepted-documents',
    auth: 'required',
    summary: 'Record acceptance of document versions',
    refs: ['ACC-05', 'LEGAL-02'],
    input: z.object({ documents: z.array(z.object({ id: LegalDocId, version: z.string() })) }),
    output: User,
    errors: ['validation_failed'],
  }),

  // ── ID verification ──────────────────────────────────────────────────
  startIdVerification: op({
    method: 'POST',
    path: '/me/id-verification',
    auth: 'required',
    summary: 'Create a vendor session for IdVerificationProvider',
    refs: ['IDV-01', 'IDV-06'],
    input: undefined,
    output: IdVerificationSession,
    errors: ['idv_attempts_exceeded', 'idv_not_allowed'],
  }),
  getIdVerificationStatus: op({
    method: 'GET',
    path: '/me/id-verification',
    auth: 'required',
    summary: 'Current ID verification status',
    refs: ['IDV-02', 'IDV-06', 'IDV-07'],
    input: undefined,
    output: IdVerification,
    errors: [],
  }),

  // ── Catalogue ─────────────────────────────────────────────────────────
  listHubs: op({
    method: 'GET',
    path: '/hubs',
    auth: 'optional',
    summary: 'All hubs (open and coming soon)',
    refs: ['HUB-01', 'HUB-02'],
    input: undefined,
    output: z.array(Hub),
    errors: [],
  }),
  getHub: op({
    method: 'GET',
    path: '/hubs/{hubId}',
    auth: 'optional',
    summary: 'Hub page with its studios',
    refs: ['HUB-03'],
    input: z.object({ hubId: Id }),
    output: HubDetail,
    errors: ['not_found'],
  }),
  getStudio: op({
    method: 'GET',
    path: '/studios/{studioId}',
    auth: 'optional',
    summary: 'Studio page with the full equipment list',
    refs: ['STU-01', 'STU-02', 'STU-04'],
    input: z.object({ studioId: Id }),
    output: Studio,
    errors: ['not_found'],
  }),
  setHubOpeningNotification: op({
    method: 'PUT',
    path: '/hubs/{hubId}/opening-notification',
    auth: 'required',
    summary: '"Notify me when it opens" for a coming_soon hub',
    refs: ['HUB-02'],
    input: z.object({ hubId: Id, enabled: z.boolean() }),
    output: Hub,
    errors: ['not_found'],
  }),

  // ── Availability & booking ───────────────────────────────────────────
  getAvailability: op({
    method: 'GET',
    path: '/hubs/{hubId}/availability',
    auth: 'optional',
    summary: 'Slot grid for one day with prices for the party size',
    refs: ['AVL-01', 'AVL-02', 'AVL-03', 'AVL-04'],
    input: z.object({ hubId: Id, date: IsoDate, partySize: z.coerce.number().int().min(1).max(3) }),
    output: Availability,
    errors: ['not_found', 'outside_booking_window'],
  }),
  holdBooking: op({
    method: 'POST',
    path: '/holds',
    auth: 'required',
    summary: 'Hold consecutive slots and lock the price for cfg.booking.payment_hold_min',
    refs: ['AVL-05', 'BOOK-02', 'BOOK-03'],
    input: z.object({
      studioId: Id,
      start: IsoDateTime,
      slotCount: z.int().min(1),
      party: Party,
    }),
    output: Hold,
    errors: [
      'slot_taken',
      'overlapping_booking',
      'max_active_bookings',
      'outside_booking_window',
      'invalid_party',
    ],
  }),
  confirmBooking: op({
    method: 'POST',
    path: '/holds/{holdId}/confirm',
    auth: 'required',
    summary: 'Pay for a hold and create the booking',
    refs: ['BOOK-01', 'PAY-01', 'PAY-07'],
    input: z.object({ holdId: Id, paymentMethodId: Id }),
    output: ConfirmBookingResult,
    errors: ['hold_expired', 'not_booking_ready', 'payment_declined', 'slot_taken'],
  }),
  getRefundQuote: op({
    method: 'GET',
    path: '/bookings/{bookingId}/refund-quote',
    auth: 'required',
    summary: 'Refund amount and destination if cancelled now',
    refs: ['CANC-01'],
    input: bookingId,
    output: RefundQuote,
    errors: ['not_found', 'cancellation_not_allowed'],
  }),
  cancelBooking: op({
    method: 'POST',
    path: '/bookings/{bookingId}/cancel',
    auth: 'required',
    summary: 'Cancel a booking as a whole; participants are notified',
    refs: ['CANC-01', 'CANC-02', 'CANC-04', 'ACCESS-05'],
    input: bookingId,
    output: CancelResult,
    errors: ['not_found', 'cancellation_not_allowed'],
  }),
  listBookings: op({
    method: 'GET',
    path: '/bookings',
    auth: 'required',
    summary: 'Upcoming or past bookings (owned or participating)',
    refs: ['BOOK-04', 'HOME-01'],
    input: z.object({ scope: z.enum(['upcoming', 'past']) }),
    output: z.array(Booking),
    errors: [],
  }),
  getBooking: op({
    method: 'GET',
    path: '/bookings/{bookingId}',
    auth: 'required',
    summary: 'Booking detail',
    refs: ['BOOK-04'],
    input: bookingId,
    output: Booking,
    errors: ['not_found'],
  }),

  // ── Multi-person ─────────────────────────────────────────────────────
  inviteParticipant: op({
    method: 'POST',
    path: '/bookings/{bookingId}/participants',
    auth: 'required',
    summary: 'Invite a partner or client, or add a coach client by first name',
    refs: ['MULTI-01', 'MULTI-02', 'MULTI-05', 'MULTI-06'],
    input: z.object({ bookingId: Id, contact: InviteContact }),
    output: z.object({ participant: Participant, shareUrl: z.string().optional() }),
    errors: ['party_full', 'partner_not_verified', 'not_found'],
  }),
  removeParticipant: op({
    method: 'DELETE',
    path: '/bookings/{bookingId}/participants/{participantId}',
    auth: 'required',
    summary: 'Owner removes a participant',
    refs: ['MULTI-04'],
    input: z.object({ bookingId: Id, participantId: Id }),
    output: Booking,
    errors: ['not_found', 'forbidden'],
  }),
  leaveBooking: op({
    method: 'POST',
    path: '/bookings/{bookingId}/leave',
    auth: 'required',
    summary: 'A non-owner participant leaves (no refund effect)',
    refs: ['TBD-23'],
    input: bookingId,
    output: Ok,
    errors: ['not_found', 'forbidden'],
  }),
  getInvite: op({
    method: 'GET',
    path: '/invites/{inviteId}',
    auth: 'optional',
    summary: 'Invite details for the deep-link landing screen',
    refs: ['MULTI-01', 'NOTIF-03'],
    input: z.object({ inviteId: Id }),
    output: Invite,
    errors: ['not_found', 'invite_expired'],
  }),
  respondToInvite: op({
    method: 'POST',
    path: '/invites/{inviteId}/response',
    auth: 'required',
    summary: 'Accept or decline an invite',
    refs: ['MULTI-01', 'MULTI-04'],
    input: z.object({ inviteId: Id, accept: z.boolean() }),
    output: Invite,
    errors: ['not_found', 'invite_expired', 'partner_not_verified', 'overlapping_booking'],
  }),

  // ── Extension ────────────────────────────────────────────────────────
  getExtensionOffer: op({
    method: 'GET',
    path: '/bookings/{bookingId}/extension-offer',
    auth: 'required',
    summary: 'Whether the next slot can be added, and its price',
    refs: ['EXT-01', 'EXT-03', 'EXT-04'],
    input: bookingId,
    output: ExtensionOffer,
    errors: ['not_found'],
  }),
  extendBooking: op({
    method: 'POST',
    path: '/bookings/{bookingId}/extension',
    auth: 'required',
    summary: 'Pay and extend; all credentials are extended',
    refs: ['EXT-02', 'EXT-03', 'EXT-05', 'ACCESS-05'],
    input: z.object({ bookingId: Id, paymentMethodId: Id.optional() }),
    output: Booking,
    errors: ['extension_unavailable', 'payment_declined', 'not_found'],
  }),

  // ── Access ───────────────────────────────────────────────────────────
  getAccessCredential: op({
    method: 'GET',
    path: '/bookings/{bookingId}/access-credential',
    auth: 'required',
    summary: "The current user's credential for a booking (cached on device)",
    refs: ['ACCESS-01', 'ACCESS-03', 'ACCESS-06'],
    input: bookingId,
    output: AccessCredential,
    errors: ['not_found', 'access_not_available'],
  }),
  remoteUnlock: op({
    method: 'POST',
    path: '/bookings/{bookingId}/unlock',
    auth: 'required',
    summary: 'Optional "Open" button, if the lock supports it',
    refs: ['ACCESS-06'],
    input: z.object({ bookingId: Id, door: Door }),
    output: z.object({ opened: z.boolean(), at: IsoDateTime }),
    errors: ['access_not_available', 'not_found'],
  }),

  // ── Payments ─────────────────────────────────────────────────────────
  listPaymentMethods: op({
    method: 'GET',
    path: '/me/payment-methods',
    auth: 'required',
    summary: 'Saved payment methods',
    refs: ['PAY-02'],
    input: undefined,
    output: z.array(PaymentMethod),
    errors: [],
  }),
  createSetupIntent: op({
    method: 'POST',
    path: '/me/payment-methods/setup-intent',
    auth: 'required',
    summary: 'Start adding a payment method through PaymentProvider',
    refs: ['PAY-02'],
    input: undefined,
    output: SetupIntent,
    errors: [],
  }),
  removePaymentMethod: op({
    method: 'DELETE',
    path: '/me/payment-methods/{paymentMethodId}',
    auth: 'required',
    summary: 'Remove a saved payment method',
    refs: ['PAY-02', 'PAY-03', 'PAY-04'],
    input: z.object({ paymentMethodId: Id }),
    output: z.array(PaymentMethod),
    errors: ['last_payment_method_required', 'not_found'],
  }),
  setDefaultPaymentMethod: op({
    method: 'PUT',
    path: '/me/payment-methods/{paymentMethodId}/default',
    auth: 'required',
    summary: 'Set the default payment method',
    refs: ['PAY-02'],
    input: z.object({ paymentMethodId: Id }),
    output: z.array(PaymentMethod),
    errors: ['not_found'],
  }),
  listPayments: op({
    method: 'GET',
    path: '/me/payments',
    auth: 'required',
    summary: 'Payment and refund history with receipts',
    refs: ['PAY-05'],
    input: undefined,
    output: z.array(Payment),
    errors: [],
  }),

  // ── Support ──────────────────────────────────────────────────────────
  reportIssue: op({
    method: 'POST',
    path: '/issues',
    auth: 'required',
    summary: 'Check-in issue or "Report a problem"',
    refs: ['SESS-01', 'SESS-05'],
    input: ReportIssueInput,
    output: Created,
    errors: ['validation_failed'],
  }),
  submitFeedback: op({
    method: 'POST',
    path: '/feedback',
    auth: 'required',
    summary: 'Product feedback',
    refs: ['HELP-05'],
    input: FeedbackInput,
    output: Created,
    errors: ['validation_failed'],
  }),
  rateSession: op({
    method: 'POST',
    path: '/bookings/{bookingId}/rating',
    auth: 'required',
    summary: 'Rate a session; the backend says whether to show the store review prompt',
    refs: ['SESS-04', 'HELP-06'],
    input: z.object({ bookingId: Id, stars: z.int().min(1).max(5), text: z.string().optional() }),
    output: z.object({ promptStoreReview: z.boolean() }),
    errors: ['not_found'],
  }),
  reportLostItem: op({
    method: 'POST',
    path: '/lost-items',
    auth: 'required',
    summary: '"Forgot something?" form',
    refs: ['SESS-04'],
    input: LostItemInput,
    output: Created,
    errors: ['validation_failed'],
  }),
  logEmergency: op({
    method: 'POST',
    path: '/emergency-events',
    auth: 'optional',
    summary: 'Log an emergency sheet action with context',
    refs: ['EMRG-03'],
    input: EmergencyInput,
    output: Created,
    errors: [],
  }),

  // ── Misc ─────────────────────────────────────────────────────────────
  getFaq: op({
    method: 'GET',
    path: '/faq',
    auth: 'none',
    summary: 'FAQ content in one language',
    refs: ['HELP-02'],
    input: z.object({ lang: Language }),
    output: Faq,
    errors: [],
  }),
  applyForCoach: op({
    method: 'POST',
    path: '/me/coach-application',
    auth: 'required',
    summary: 'Apply for the coach role (manual review; mock auto-approves)',
    refs: ['ROLE-02', 'ROLE-03'],
    input: CoachApplicationInput,
    output: User,
    errors: ['validation_failed'],
  }),
  registerPushToken: op({
    method: 'POST',
    path: '/me/push-tokens',
    auth: 'required',
    summary: 'Register an Expo/APNs/FCM push token for this device',
    refs: ['NOTIF-01'],
    input: z.object({ token: z.string(), platform: z.enum(['ios', 'android']) }),
    output: Ok,
    errors: [],
  }),
} as const;

export type Operations = typeof operations;
export type OperationName = keyof Operations;

type InputSchema<K extends OperationName> = Operations[K]['input'];
export type OpInput<K extends OperationName> =
  InputSchema<K> extends z.ZodObject ? z.input<InputSchema<K>> : void;
export type OpOutput<K extends OperationName> = z.output<Operations[K]['output']>;

/**
 * The only API surface the app talks to. Implemented by MockApi (phase 1) and HttpApi (phase 3).
 */
export type GymHubApi = {
  [K in OperationName]: InputSchema<K> extends z.ZodObject
    ? (input: OpInput<K>) => Promise<OpOutput<K>>
    : () => Promise<OpOutput<K>>;
};

export const operationNames = Object.keys(operations) as OperationName[];

/** Extracts `{param}` names from an operation path. */
export function pathParams(path: string): string[] {
  return [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
}
