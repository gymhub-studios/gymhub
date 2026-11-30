import type { AccessCredential, Door, OtpChallenge, Session } from '@gymhub/contract';

// Every vendor SDK sits behind one of these interfaces (CLAUDE.md "Third parties"). Phase 1
// ships mock implementations; phase 3 swaps in Supabase, Stripe, the Swiss ID vendor (TBD-43),
// the lock vendor (TBD-24), Sentry and PostHog without UI changes.

/** Supabase Auth later. */
export interface AuthProvider {
  signInWithEmail(email: string): Promise<OtpChallenge>;
  verifyEmailCode(challengeId: string, code: string): Promise<Session>;
  signInWithApple(): Promise<Session>;
  signInWithGoogle(): Promise<Session>;
  refresh(refreshToken: string): Promise<Session>;
  signOut(): Promise<void>;
}

/** Stripe later (cards, Apple Pay, Google Pay, TWINT; PAY-01). */
export interface PaymentProvider {
  /** Opens the provider's sheet to save a card. The backend learns about it via webhook. */
  addPaymentMethod(setupIntentClientSecret: string): Promise<'added' | 'canceled'>;
  /** 3-D Secure or other required action for a payment. */
  handleNextAction(paymentClientSecret: string): Promise<'succeeded' | 'failed' | 'canceled'>;
  walletType(): 'apple_pay' | 'google_pay' | null;
}

/** Swiss ID + liveness vendor later (IDV-01, TBD-43). */
export interface IdVerificationProvider {
  /** Runs the vendor flow; the result reaches the backend via webhook. */
  run(session: { sessionId: string; sdkToken: string }): Promise<'completed' | 'canceled'>;
}

/** Door lock later (ACCESS-06, TBD-24): "show a code, maybe an Open button". */
export interface AccessProvider {
  getCredential(bookingId: string): Promise<AccessCredential>;
  remoteUnlock?(bookingId: string, door: Door): Promise<boolean>;
}

/** Sentry / PostHog EU later, only after consent (NFR-08). Never pass personal data. */
export interface Telemetry {
  setConsent(analytics: boolean): void;
  track(event: string, props?: Record<string, string | number | boolean>): void;
  captureError(error: unknown): void;
}
