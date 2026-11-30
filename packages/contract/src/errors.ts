import { z } from 'zod';

/**
 * Every error the API can return. The UI maps each code to a translated message
 * (`errors.<code>` in the i18n files). MockApi's error injection uses the same codes.
 */
export const ApiErrorCode = z.enum([
  // transport / generic
  'network',
  'server_error',
  'rate_limited',
  'maintenance',
  'upgrade_required',
  'unauthorized',
  'forbidden',
  'not_found',
  'validation_failed',
  // auth (ACC-*, AUTH-*)
  'otp_invalid',
  'otp_expired',
  'otp_attempts_exceeded',
  'email_taken',
  'phone_taken',
  'identity_locked',
  // ID verification (IDV-*)
  'idv_attempts_exceeded',
  'idv_not_allowed',
  // booking (BOOK-*, AVL-*)
  'not_booking_ready',
  'slot_taken',
  'hold_expired',
  'overlapping_booking',
  'max_active_bookings',
  'outside_booking_window',
  'invalid_party',
  'cancellation_not_allowed',
  'extension_unavailable',
  // multi-person (MULTI-*)
  'invite_expired',
  'party_full',
  'partner_not_verified',
  // payments (PAY-*)
  'payment_declined',
  'last_payment_method_required',
  // access (ACCESS-*)
  'access_not_available',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

/** Error body returned by the API. */
export const ApiErrorBody = z.object({
  code: ApiErrorCode,
  /** Developer-facing message. Never shown to users. */
  message: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;

/** HTTP status for each error code, used by HttpApi, the OpenAPI file and the future backend. */
export const errorHttpStatus: Record<ApiErrorCode, number> = {
  network: 0,
  server_error: 500,
  rate_limited: 429,
  maintenance: 503,
  upgrade_required: 426,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  validation_failed: 400,
  otp_invalid: 400,
  otp_expired: 400,
  otp_attempts_exceeded: 429,
  email_taken: 409,
  phone_taken: 409,
  identity_locked: 409,
  idv_attempts_exceeded: 409,
  idv_not_allowed: 409,
  not_booking_ready: 409,
  slot_taken: 409,
  hold_expired: 410,
  overlapping_booking: 409,
  max_active_bookings: 409,
  outside_booking_window: 409,
  invalid_party: 400,
  cancellation_not_allowed: 409,
  extension_unavailable: 409,
  invite_expired: 410,
  party_full: 409,
  partner_not_verified: 409,
  payment_declined: 402,
  last_payment_method_required: 409,
  access_not_available: 409,
};

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: ApiErrorCode, message?: string, details?: Record<string, unknown>) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }

  get httpStatus(): number {
    return errorHttpStatus[this.code];
  }

  toBody(): ApiErrorBody {
    return { code: this.code, message: this.message, details: this.details };
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}
