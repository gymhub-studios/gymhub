import { ApiError } from '@gymhub/contract';
import { Alert } from 'react-native';
import { api, mockBackend, persistMockState } from '@/api';
import i18n from '@/i18n';
import type {
  AccessProvider,
  AuthProvider,
  IdVerificationProvider,
  PaymentProvider,
  Telemetry,
} from './types';

// Mock vendor implementations. Where a real SDK would show its own UI (Stripe sheet, ID scan),
// a native alert stands in. Where a vendor would call our backend by webhook, the mock calls
// MockBackend directly.

const t = (key: string) => i18n.t(key);

function ask<T extends string>(
  title: string,
  body: string,
  buttons: { label: string; value: T; style?: 'cancel' | 'destructive' }[],
): Promise<T> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      body,
      buttons.map((b) => ({ text: b.label, style: b.style, onPress: () => resolve(b.value) })),
      { cancelable: false },
    );
  });
}

function requireMock() {
  if (!mockBackend) throw new ApiError('server_error', 'mock vendor used without MockApi');
  return mockBackend;
}

export const mockAuthProvider: AuthProvider = {
  async signInWithEmail(email) {
    const r = await api.startAuth({ method: 'email', identifier: email });
    if (r.kind !== 'otp_sent') throw new ApiError('server_error');
    return r.challenge;
  },
  async verifyEmailCode(challengeId, code) {
    const r = await api.verifyOtp({ channel: 'email', challengeId, code });
    if (r.channel !== 'email') throw new ApiError('server_error');
    return r.session;
  },
  async signInWithApple() {
    const r = await api.startAuth({ method: 'apple', identifier: 'mock:apple-user@example.com' });
    if (r.kind !== 'session') throw new ApiError('server_error');
    return r.session;
  },
  async signInWithGoogle() {
    const r = await api.startAuth({ method: 'google', identifier: 'mock:google-user@example.com' });
    if (r.kind !== 'session') throw new ApiError('server_error');
    return r.session;
  },
  refresh: (refreshToken) => api.refreshSession({ refreshToken }),
  async signOut() {
    await api.logout().catch(() => {});
  },
};

export const mockPaymentProvider: PaymentProvider = {
  async addPaymentMethod(secret) {
    const r = await ask(t('mockVendors.addCardTitle'), t('mockVendors.addCardBody'), [
      { label: t('common.cancel'), value: 'canceled', style: 'cancel' },
      { label: t('mockVendors.addCard'), value: 'added' },
    ]);
    if (r === 'added') {
      requireMock().attachCard(secret);
      persistMockState();
    }
    return r;
  },
  async handleNextAction(secret) {
    const r = await ask(t('mockVendors.threeDsTitle'), t('mockVendors.threeDsBody'), [
      { label: t('mockVendors.fail'), value: 'failed', style: 'destructive' },
      { label: t('mockVendors.approve'), value: 'succeeded' },
    ]);
    requireMock().authenticatePayment(secret, r === 'succeeded');
    return r;
  },
  walletType: () => null,
};

export const mockIdVerificationProvider: IdVerificationProvider = {
  async run(session) {
    const r = await ask(t('mockVendors.idvTitle'), t('mockVendors.idvBody'), [
      { label: t('common.cancel'), value: 'canceled', style: 'cancel' },
      { label: t('mockVendors.idvComplete'), value: 'completed' },
    ]);
    if (r === 'completed') {
      requireMock().completeIdv(session.sessionId);
      persistMockState();
    }
    return r;
  },
};

export const mockAccessProvider: AccessProvider = {
  getCredential: (bookingId) => api.getAccessCredential({ bookingId }),
  async remoteUnlock(bookingId, door) {
    const r = await api.remoteUnlock({ bookingId, door });
    return r.opened;
  },
};

export const consoleTelemetry: Telemetry = {
  setConsent() {},
  track(event, props) {
    if (__DEV__) console.log(`[telemetry] ${event}`, props ?? {});
  },
  captureError(error) {
    if (__DEV__) console.warn('[telemetry] error', error);
  },
};
