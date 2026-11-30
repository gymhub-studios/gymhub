import type { Session } from '@gymhub/contract';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

// AUTH-01: the session (refresh token) lives in the Keychain / Keystore via expo-secure-store.
// AUTH-05: logging out clears it.

const KEY = 'gymhub.session.v1';

interface SessionStore {
  session: Session | null;
  hydrated: boolean;
  setSession: (s: Session | null) => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useSession = create<SessionStore>()((set) => ({
  session: null,
  hydrated: false,
  setSession: async (session) => {
    set({ session });
    try {
      if (session) await SecureStore.setItemAsync(KEY, JSON.stringify(session));
      else await SecureStore.deleteItemAsync(KEY);
    } catch {
      // Secure storage unavailable (e.g. tests): keep the in-memory session.
    }
  },
  hydrate: async () => {
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      set({ session: raw ? (JSON.parse(raw) as Session) : null, hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },
}));

export const getAccessToken = () => useSession.getState().session?.accessToken ?? null;
