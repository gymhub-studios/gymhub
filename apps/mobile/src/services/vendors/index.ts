import {
  consoleTelemetry,
  mockAccessProvider,
  mockAuthProvider,
  mockIdVerificationProvider,
  mockPaymentProvider,
} from './mock';
import type {
  AccessProvider,
  AuthProvider,
  IdVerificationProvider,
  PaymentProvider,
  Telemetry,
} from './types';

export type * from './types';

// The app imports vendors only from here. Phase 3 picks real implementations per env.
export const vendors: {
  auth: AuthProvider;
  payments: PaymentProvider;
  idVerification: IdVerificationProvider;
  access: AccessProvider;
  telemetry: Telemetry;
} = {
  auth: mockAuthProvider,
  payments: mockPaymentProvider,
  idVerification: mockIdVerificationProvider,
  access: mockAccessProvider,
  telemetry: consoleTelemetry,
};
