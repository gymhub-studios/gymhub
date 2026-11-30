import { z } from 'zod';
import { Id, IsoDateTime, LocalizedText, Rappen } from '../common';
import { HubRef, StudioRef } from './catalogue';
import { Party, PriceBreakdown } from './pricing';

// Section 3 (Booking, Participant), 7.5–7.9, 8.2.

/** Section 3 booking status lifecycle. */
export const BookingStatus = z.enum([
  'pending_payment',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled_by_user',
  'cancelled_by_gymhub',
  'no_show',
  'expired',
]);
export type BookingStatus = z.infer<typeof BookingStatus>;

export const ParticipantRole = z.enum(['owner', 'coach', 'client', 'guest']);
export const InviteStatus = z.enum(['invited', 'accepted', 'declined', 'expired', 'left']);

export const Participant = z.object({
  id: Id,
  /** Absent for coach clients without an account (MULTI-06). */
  userId: Id.optional(),
  /** First name, or the invitee's contact while pending. TBD-27: first name only for clients. */
  displayName: z.string(),
  invitedEmail: z.string().optional(),
  invitedPhone: z.string().optional(),
  role: ParticipantRole,
  inviteStatus: InviteStatus,
  /** False when the person enters with the coach's credential (MULTI-06). */
  hasOwnCredential: z.boolean(),
});
export type Participant = z.infer<typeof Participant>;

/**
 * Rule-derived times, computed by the backend so the app never re-implements them.
 * Used on the review screen (section 7.5 step 4), the booking detail and the Unlock card.
 */
export const BookingPolicy = z.object({
  /** CANC-01: 100% refund if cancelled before this time. */
  fullRefundUntil: IsoDateTime,
  /** CANC-01: partialRefundPct refund if cancelled before this time. */
  partialRefundUntil: IsoDateTime,
  partialRefundPct: z.number(),
});

/** ACCESS-01, TURN-01..05. */
export const AccessWindow = z.object({
  hubFrom: IsoDateTime,
  hubUntil: IsoDateTime,
  studioFrom: IsoDateTime,
  studioUntil: IsoDateTime,
  /** TURN-01/02: the previous slot is free, so the studio opens early. */
  studioEarlyEntry: z.boolean(),
});
export type AccessWindow = z.infer<typeof AccessWindow>;

export const Booking = z.object({
  id: Id,
  hub: HubRef,
  studio: StudioRef,
  ownerUserId: Id,
  /** The current user's role in this booking. */
  myRole: ParticipantRole,
  start: IsoDateTime,
  end: IsoDateTime,
  slotCount: z.int().positive(),
  party: Party,
  participants: z.array(Participant),
  status: BookingStatus,
  priceBreakdown: PriceBreakdown,
  paymentId: Id.optional(),
  policy: BookingPolicy,
  access: AccessWindow,
  createdAt: IsoDateTime,
  cancelledAt: IsoDateTime.optional(),
  /** SESS-04: the current user already rated this session. */
  rated: z.boolean().optional(),
});
export type Booking = z.infer<typeof Booking>;

/** Checkout hold (AVL-05): the price is locked until expiresAt. */
export const Hold = z.object({
  id: Id,
  hub: HubRef,
  studio: StudioRef,
  start: IsoDateTime,
  end: IsoDateTime,
  slotCount: z.int().positive(),
  party: Party,
  priceBreakdown: PriceBreakdown,
  expiresAt: IsoDateTime,
  policy: BookingPolicy,
  access: AccessWindow,
});
export type Hold = z.infer<typeof Hold>;

/**
 * confirmBooking result. `requires_action` = 3-D Secure; the app hands the client secret to
 * PaymentProvider, then calls confirmBooking again (PAY-01).
 */
export const ConfirmBookingResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('confirmed'), booking: Booking }),
  z.object({ status: z.literal('requires_action'), paymentClientSecret: z.string() }),
]);

/** CANC-01: shown in the cancel dialog. */
export const RefundQuote = z.object({
  bookingId: Id,
  tier: z.enum(['full', 'partial', 'none']),
  refundPct: z.number(),
  amount: Rappen,
  /** Where the money goes (cfg.cancel.refund_as, TBD-31). */
  destination: z.enum(['original_method', 'credit']),
  /** e.g. "Visa •••• 4242". */
  destinationLabel: z.string().optional(),
  validUntil: IsoDateTime,
});
export type RefundQuote = z.infer<typeof RefundQuote>;

/** EXT-01..05. */
export const ExtensionOffer = z.discriminatedUnion('available', [
  z.object({
    available: z.literal(true),
    bookingId: Id,
    extraSlots: z.int().positive(),
    newEnd: IsoDateTime,
    price: PriceBreakdown,
  }),
  z.object({
    available: z.literal(false),
    bookingId: Id,
    reason: z.enum(['next_slot_taken', 'closing_time', 'max_duration', 'too_early', 'ended']),
  }),
]);
export type ExtensionOffer = z.infer<typeof ExtensionOffer>;

export const Door = z.enum(['hub', 'studio']);
export type Door = z.infer<typeof Door>;

/** ACCESS-01..06. V1: a numeric code. Cached on device at booking time (ACCESS-03). */
export const AccessCredential = z.object({
  bookingId: Id,
  participantId: Id,
  kind: z.literal('code'),
  code: z.string(),
  validFrom: IsoDateTime,
  validUntil: IsoDateTime,
  doors: z.array(z.object({ door: Door, validFrom: IsoDateTime, validUntil: IsoDateTime })),
  instructions: LocalizedText,
  /** AccessProvider may support an "Open" button (ACCESS-06). */
  supportsRemoteUnlock: z.boolean(),
});
export type AccessCredential = z.infer<typeof AccessCredential>;

/** Invite as seen by the invitee (MULTI-01, deep link target). */
export const Invite = z.object({
  id: Id,
  bookingId: Id,
  hub: HubRef,
  studio: StudioRef,
  start: IsoDateTime,
  end: IsoDateTime,
  inviterName: z.string(),
  role: ParticipantRole,
  status: InviteStatus,
  expiresAt: IsoDateTime,
});
export type Invite = z.infer<typeof Invite>;

/** How the owner invites someone (MULTI-01, MULTI-06). */
export const InviteContact = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('email'), email: z.email() }),
  z.object({ kind: z.literal('phone'), phone: z.string() }),
  z.object({ kind: z.literal('link') }),
  /** Coach client without an account: first name only (TBD-27). */
  z.object({ kind: z.literal('name_only'), firstName: z.string().min(1) }),
]);
