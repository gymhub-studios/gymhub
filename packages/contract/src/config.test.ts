import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultConfig, deepMerge, RemoteConfig, resolveConfig } from './config';

describe('config (section 4)', () => {
  it('built-in defaults satisfy the schema', () => {
    assert.doesNotThrow(() => RemoteConfig.parse(defaultConfig));
  });

  it('global values apply without scope', () => {
    const c = resolveConfig(defaultConfig);
    assert.equal(c.booking.max_advance_days, 14);
    assert.equal(c.booking.max_active_bookings, 6);
  });

  it('TBD-12: coach role raises max_active_bookings', () => {
    const c = resolveConfig(defaultConfig, { role: 'coach' });
    assert.equal(c.booking.max_active_bookings, 40);
    assert.equal(c.booking.max_advance_days, 14);
  });

  it('TBD-60: level perks override booking horizon and cancellation', () => {
    const gold = resolveConfig(defaultConfig, { level: 'gold' });
    assert.equal(gold.booking.max_advance_days, 28);
    assert.equal(gold.cancel.full_refund_before_h, 6);
    assert.equal(gold.cancel.partial_refund_pct, 50, 'untouched siblings are kept');
  });

  it('order is global → hub → role → level', () => {
    const remote: RemoteConfig = {
      ...defaultConfig,
      overrides: {
        hubs: { zh: { booking: { max_advance_days: 7, max_active_bookings: 2 } } },
        roles: { coach: { booking: { max_active_bookings: 40 } } },
        levels: { gold: { booking: { max_advance_days: 28 } } },
      },
    };
    assert.equal(resolveConfig(remote, { hubId: 'zh' }).booking.max_advance_days, 7);
    const all = resolveConfig(remote, { hubId: 'zh', role: 'coach', level: 'gold' });
    assert.equal(all.booking.max_advance_days, 28);
    assert.equal(all.booking.max_active_bookings, 40);
  });

  it('deepMerge replaces arrays instead of concatenating', () => {
    const merged = deepMerge({ a: [1, 2], b: { c: 1, d: 2 } }, { a: [3], b: { d: 5 } });
    assert.deepEqual(merged, { a: [3], b: { c: 1, d: 5 } });
  });

  it('rejects a malformed remote config', () => {
    const bad = structuredClone(defaultConfig) as unknown as {
      values: { booking: { max_advance_days: unknown } };
    };
    bad.values.booking.max_advance_days = 'fourteen';
    assert.equal(RemoteConfig.safeParse(bad).success, false);
  });
});
