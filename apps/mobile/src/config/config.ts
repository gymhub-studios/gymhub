import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  defaultConfig,
  RemoteConfig,
  resolveConfig,
  type ConfigValues,
  type GymHubApi,
} from '@gymhub/contract';
import Constants from 'expo-constants';
import { useMemo } from 'react';
import { create } from 'zustand';
import { useMe } from '@/api/hooks';

// Section 4 config module. Source of truth: GET /config (mock: config.json), cached on the
// device, with built-in defaults if both the fetch and the cache fail. Never hardcode cfg.* values.

export type ConfigSource = 'builtin' | 'cache' | 'network';

interface ConfigStore {
  remote: RemoteConfig;
  source: ConfigSource;
}

export const useConfigStore = create<ConfigStore>()(() => ({
  remote: defaultConfig,
  source: 'builtin',
}));

const CACHE_KEY = 'config.cache.v1';

/** Loads the cached config, then refreshes from the API. Never throws. */
export async function loadConfig(api: GymHubApi): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw) {
      const cached = RemoteConfig.safeParse(JSON.parse(raw));
      if (cached.success) useConfigStore.setState({ remote: cached.data, source: 'cache' });
    }
  } catch {
    // ignore a corrupt cache
  }
  await refreshConfig(api);
}

export async function refreshConfig(api: GymHubApi): Promise<void> {
  try {
    const fresh = RemoteConfig.parse(await api.getConfig());
    useConfigStore.setState({ remote: fresh, source: 'network' });
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
  } catch {
    // Keep the cached or built-in config (offline, server error, invalid payload).
  }
}

/** Config resolved for the current user (role, level) and, optionally, a hub. */
export function useConfig(hubId?: string): ConfigValues {
  const remote = useConfigStore((s) => s.remote);
  const me = useMe().data;
  return useMemo(
    () => resolveConfig(remote, { hubId, role: me?.role, level: me?.level }),
    [remote, hubId, me?.role, me?.level],
  );
}

/** Numeric semver comparison: -1, 0, 1. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';

/** NFR-09: which blocking screen, if any, the config asks for. */
export function appGateState(
  cfg: ConfigValues,
  appVersion = APP_VERSION,
): 'ok' | 'maintenance' | 'update' {
  if (compareVersions(appVersion, cfg.app.min_supported_version) < 0) return 'update';
  if (cfg.app.maintenance.enabled) return 'maintenance';
  return 'ok';
}
