import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ApiErrorCode, OperationName } from '@gymhub/contract';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// Dev menu state (CLAUDE.md "Dev menu"; spec section 11 "Dev menu scenarios"). Persisted so a
// demo setup survives an app restart. Read by MockApi and the mock vendor providers.

export type IdvOutcome = 'approve' | 'reject' | 'pending';
export type PaymentOutcome = 'succeed' | 'decline' | 'require_3ds';
export type ErrorInjectionMode = 'off' | 'next' | 'random';

export interface ErrorInjection {
  mode: ErrorInjectionMode;
  code: ApiErrorCode;
  /** 'any' or a single operation. */
  operation: OperationName | 'any';
  /** For mode = random: probability 0–1. */
  rate: number;
}

export interface DevSettings {
  /** Release builds: unlocked by tapping the app version 7 times (hidden "demo mode"). */
  demoModeUnlocked: boolean;
  showDevButton: boolean;
  /** Simulated clock: milliseconds added to the real time. */
  clockOffsetMs: number;
  simulateLatency: boolean;
  /** Validate every MockApi response against the contract (dev only). */
  validateResponses: boolean;
  offline: boolean;
  maintenance: boolean;
  forceUpdate: boolean;
  idvOutcome: IdvOutcome;
  paymentOutcome: PaymentOutcome;
  errorInjection: ErrorInjection;
}

const defaults: DevSettings = {
  demoModeUnlocked: false,
  showDevButton: true,
  clockOffsetMs: 0,
  simulateLatency: true,
  validateResponses: true,
  offline: false,
  maintenance: false,
  forceUpdate: false,
  idvOutcome: 'approve',
  paymentOutcome: 'succeed',
  errorInjection: { mode: 'off', code: 'server_error', operation: 'any', rate: 0.2 },
};

interface DevSettingsStore extends DevSettings {
  set: (patch: Partial<DevSettings>) => void;
  reset: () => void;
}

export const useDevSettings = create<DevSettingsStore>()(
  persist(
    (set) => ({
      ...defaults,
      set: (patch) => set(patch),
      reset: () => set({ ...defaults, demoModeUnlocked: true }),
    }),
    {
      name: 'dev.settings.v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ set: _s, reset: _r, ...rest }) => rest,
    },
  ),
);

/** Dev tools are always available in debug builds, and in release builds once demo mode is unlocked. */
export function devToolsEnabled(): boolean {
  return __DEV__ || useDevSettings.getState().demoModeUnlocked;
}

export function useDevToolsEnabled(): boolean {
  const unlocked = useDevSettings((s) => s.demoModeUnlocked);
  return __DEV__ || unlocked;
}
