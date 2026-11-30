import { z } from 'zod';
import { Currency, Id, IsoDateTime, LocalizedText, Rappen } from '../common';

// Section 3 (Payment / Refund), 8.1.

export const PaymentMethodType = z.enum(['card', 'twint', 'apple_pay', 'google_pay']);

export const PaymentMethod = z.object({
  id: Id,
  type: PaymentMethodType,
  /** Cards only, e.g. "visa". */
  brand: z.string().optional(),
  last4: z.string().optional(),
  expMonth: z.int().optional(),
  expYear: z.int().optional(),
  isDefault: z.boolean(),
});
export type PaymentMethod = z.infer<typeof PaymentMethod>;

/** Payment-provider setup session (Stripe SetupIntent later). Opaque to the UI. */
export const SetupIntent = z.object({
  clientSecret: z.string(),
  customerId: z.string().optional(),
  ephemeralKey: z.string().optional(),
});

export const PaymentStatus = z.enum([
  'pending',
  'succeeded',
  'failed',
  'refunded',
  'partially_refunded',
]);

/** PAY-05: one row in payment history (payments and refunds). */
export const Payment = z.object({
  id: Id,
  kind: z.enum(['payment', 'refund']),
  bookingId: Id.optional(),
  amount: Rappen,
  currency: Currency,
  methodLabel: z.string(),
  status: PaymentStatus,
  description: LocalizedText,
  createdAt: IsoDateTime,
  receiptUrl: z.string().optional(),
});
export type Payment = z.infer<typeof Payment>;
