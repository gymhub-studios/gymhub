import { z } from 'zod';
import { Currency, Id, IsoDate, IsoDateTime, LocalizedText, Rappen } from '../common';

// Section 7.4. TBD-51: the pricing model is open, so the app never computes prices.
// It shows the total and the breakdown lines the backend returns.

export const PriceBadge = z.enum(['off_peak', 'peak']);

export const PriceLine = z.object({
  label: LocalizedText,
  amount: Rappen,
});

export const PriceBreakdown = z.object({
  currency: Currency,
  lines: z.array(PriceLine),
  /** VAT-inclusive total. */
  total: Rappen,
  /** VAT portion included in total (TBD-50). */
  vatAmount: Rappen,
  vatRatePct: z.number(),
});
export type PriceBreakdown = z.infer<typeof PriceBreakdown>;

/**
 * Party for a booking (section 7.5 step 3). The owner counts in the party size (MULTI-02).
 *  - solo: just me (1)
 *  - partner: me + a training partner (2)
 *  - coached: coach + 1–2 clients (2–3), coach role only
 */
export const Party = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('solo') }),
  z.object({ kind: z.literal('partner') }),
  z.object({ kind: z.literal('coached'), clients: z.int().min(1).max(2) }),
]);
export type Party = z.infer<typeof Party>;

export function partySize(party: Party): number {
  switch (party.kind) {
    case 'solo':
      return 1;
    case 'partner':
      return 2;
    case 'coached':
      return 1 + party.clients;
  }
}

/** Section 3: one bookable hour in one studio (computed, not stored). */
export const SlotState = z.enum(['free', 'booked', 'blocked', 'past']);

export const Slot = z.object({
  studioId: Id,
  start: IsoDateTime,
  end: IsoDateTime,
  state: SlotState,
  /** Price for the requested party size; only present when state = free (AVL-02). */
  price: Rappen.optional(),
  badge: PriceBadge.optional(),
  /** The current user holds a booking for this slot. */
  mine: z.boolean().optional(),
});
export type Slot = z.infer<typeof Slot>;

export const Availability = z.object({
  hubId: Id,
  date: IsoDate,
  timezone: z.string(),
  partySize: z.int().positive(),
  /** Last bookable date for this user (AVL-01, level-dependent). */
  bookableUntil: IsoDate,
  studios: z.array(z.object({ studioId: Id, slots: z.array(Slot) })),
});
export type Availability = z.infer<typeof Availability>;
