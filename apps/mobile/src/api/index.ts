import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GymHubApi } from '@gymhub/contract';
import Constants from 'expo-constants';
import { useDevSettings } from '@/dev/devSettings';
import { clock } from '@/services/clock';
import { getAccessToken } from '@/services/session';
import i18n from '@/i18n';
import { createHttpApi } from './http/HttpApi';
import { MockBackend } from './mock/backend';
import { createMockApi } from './mock/MockApi';
import type { MockState } from './mock/state';

// The app talks only to `api` (GymHubApi). EXPO_PUBLIC_API selects the implementation.

export const API_MODE = process.env.EXPO_PUBLIC_API === 'http' ? 'http' : 'mock';

const MOCK_STATE_KEY = 'mock.state.v1';

export const mockBackend: MockBackend | null =
  API_MODE === 'mock'
    ? new MockBackend(
        () => clock.now(),
        () => useDevSettings.getState(),
      )
    : null;

let saveTimer: ReturnType<typeof setTimeout> | undefined;
export function persistMockState() {
  if (!mockBackend) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(MOCK_STATE_KEY, JSON.stringify(mockBackend.state)).catch(() => {});
  }, 300);
}

/** Restores persisted mock state (demo bookings survive restarts). */
export async function loadMockState() {
  if (!mockBackend) return;
  try {
    const raw = await AsyncStorage.getItem(MOCK_STATE_KEY);
    const parsed = raw ? (JSON.parse(raw) as MockState) : null;
    if (parsed?.schema === 1) mockBackend.state = parsed;
  } catch {
    // Corrupt state: keep the fresh seed.
  }
}

export async function resetMockState() {
  if (!mockBackend) return;
  mockBackend.reset();
  await AsyncStorage.setItem(MOCK_STATE_KEY, JSON.stringify(mockBackend.state));
}

export const api: GymHubApi = mockBackend
  ? createMockApi({
      backend: mockBackend,
      getAccessToken,
      settings: () => useDevSettings.getState(),
      onMutation: persistMockState,
      onInjectedErrorConsumed: () => {
        const s = useDevSettings.getState();
        s.set({ errorInjection: { ...s.errorInjection, mode: 'off' } });
      },
    })
  : createHttpApi({
      baseUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
      getAccessToken,
      appVersion: Constants.expoConfig?.version ?? '0.0.0',
      language: () => i18n.language,
    });
