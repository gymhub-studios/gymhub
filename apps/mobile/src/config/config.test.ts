import { defaultConfig, RemoteConfig, resolveConfig } from '@gymhub/contract';
import configJson from '@/api/mock/seed/config.json';
import { appGateState, compareVersions } from './config';

describe('config module (section 4, NFR-09)', () => {
  it('the mock config.json satisfies the contract', () => {
    expect(RemoteConfig.safeParse(configJson).success).toBe(true);
  });

  it('compares versions numerically', () => {
    expect(compareVersions('0.1.0', '0.1.0')).toBe(0);
    expect(compareVersions('0.9.0', '0.10.0')).toBe(-1);
    expect(compareVersions('1.0', '0.99.99')).toBe(1);
  });

  it('gate: ok, maintenance, forced update (update wins)', () => {
    const cfg = resolveConfig(defaultConfig);
    expect(appGateState(cfg, '0.1.0')).toBe('ok');
    const maint = { ...cfg, app: { ...cfg.app, maintenance: { enabled: true } } };
    expect(appGateState(maint, '0.1.0')).toBe('maintenance');
    const both = { ...maint, app: { ...maint.app, min_supported_version: '1.0.0' } };
    expect(appGateState(both, '0.1.0')).toBe('update');
  });
});
