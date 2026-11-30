import { z } from 'zod';
import { Id, IsoDateTime } from '../common';

// Section 6.2, 6.4. With Supabase Auth (phase 3) the app may authenticate against the auth
// provider directly; the app only uses the AuthProvider interface, so the UI is unaffected.

export const AuthMethod = z.enum(['email', 'apple', 'google']);

export const Session = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: IsoDateTime,
  userId: Id,
  isNewUser: z.boolean(),
});
export type Session = z.infer<typeof Session>;

export const OtpChannel = z.enum(['email', 'sms']);

export const OtpChallenge = z.object({
  challengeId: Id,
  channel: OtpChannel,
  /** Masked destination, e.g. "a•••@example.com". */
  destination: z.string(),
  codeLength: z.int(),
  expiresAt: IsoDateTime,
});
export type OtpChallenge = z.infer<typeof OtpChallenge>;

/** email → a code is sent; apple/google → the identity token is exchanged for a session. */
export const StartAuthResult = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('otp_sent'), challenge: OtpChallenge }),
  z.object({ kind: z.literal('session'), session: Session }),
]);

export const VerifyOtpResult = z.discriminatedUnion('channel', [
  /** Email login/sign-up: returns a session. */
  z.object({ channel: z.literal('email'), session: Session }),
  /** Phone verification for a logged-in user (ACC-03). */
  z.object({ channel: z.literal('sms'), phoneVerified: z.literal(true) }),
]);
