import { z } from 'zod';
import { LocalizedText, WeeklyHours } from './common';
import { Level, UserRole } from './domain/user';

// Section 4. Keys mirror the spec's cfg.* names exactly (cfg.booking.max_advance_days →
// config.booking.max_advance_days). Never hardcode these values elsewhere.
//
// Shape served by GET /config:
//   { version, values (global), overrides: { hubs, roles, levels } }
// Resolution order: global → hub → role → level (level perks are the most specific).

const BookingCfg = z.object({
  slot_duration_min: z.int().positive(),
  slot_alignment: z.literal('hour'),
  max_advance_days: z.int().positive(), // TBD-10
  min_lead_time_min: z.int().min(0), // TBD-11
  /** TBD-11: a slot already in progress can be booked until :NN past the hour. Added key. */
  late_booking_cutoff_min: z.int().min(0),
  max_consecutive_slots: z.int().positive(), // TBD-12
  max_active_bookings: z.int().positive(), // TBD-12 (role override for coaches)
  payment_hold_min: z.int().positive(),
});

const SessionCfg = z.object({
  max_people_without_coach: z.int().positive(),
  max_people_with_coach: z.int().positive(),
  max_coaches_per_session: z.int().positive(),
  coach_clients_require_account: z.boolean(),
  partner_requires_verified_account: z.boolean(),
});

const AccessCfg = z.object({
  hub_entry_before_min: z.int().min(0),
  /** Applies only if the previous slot in the studio is free (TURN-01). */
  studio_entry_before_min: z.int().min(0),
  exit_grace_after_min: z.int().min(0), // TBD-20
});

const CancelCfg = z.object({
  full_refund_before_h: z.number().min(0),
  partial_refund_before_h: z.number().min(0),
  partial_refund_pct: z.number().min(0).max(100),
  refund_as: z.enum(['original_method', 'credit']), // TBD-31
});

const ExtendCfg = z.object({
  offer_before_end_min: z.int().positive(),
  max_extra_slots: z.int().positive(),
});

const NotifyCfg = z.object({
  reminder_before_min: z.array(z.int().positive()),
  end_warning_before_min: z.int().positive(),
});

const HubCfg = z.object({
  opening_hours: WeeklyHours,
});

const IdCfg = z.object({
  min_age_years: z.int().positive(), // TBD-40
  max_attempts: z.int().positive(),
  /** IDV-07 "Usually takes under X minutes". Added key. */
  review_eta_min: z.int().positive(),
});

const AuthCfg = z.object({
  otp_length: z.int().positive(),
  otp_ttl_min: z.int().positive(),
  otp_max_attempts: z.int().positive(),
  biometric_relock_after_min: z.int().min(0),
});

const PricingCfg = z.object({
  currency: z.literal('CHF'),
  vat_rate_pct: z.number(), // TBD-50
});

/** TBD-60. Thresholds in hours booked within window_days; perks via level overrides. */
const LevelsCfg = z.object({
  window_days: z.int().positive(),
  thresholds_hours: z.object({ silver: z.number(), gold: z.number() }),
  /** Display-only perk; prices themselves always come from the backend. */
  discount_pct: z.number().min(0).max(100),
});

const AccountCfg = z.object({
  deletion_grace_days: z.int().min(0), // TBD-70
});

const I18nCfg = z.object({
  languages: z.array(z.enum(['de', 'en'])),
  default_language: z.enum(['de', 'en']),
});

const SupportCfg = z.object({
  email: z.string(), // TBD-80
  emergency_phone: z.string(), // TBD-80
  /** EMRG-02: public emergency numbers, shown first. Added key (hubs in other countries). */
  public_emergency_numbers: z.array(z.object({ number: z.string(), label: LocalizedText })),
  response_time_h: z.int().positive(),
});

const AppCfg = z.object({
  /** NFR-09: forced-update screen below this version. */
  min_supported_version: z.string(),
  /** NFR-09: maintenance-mode screen. Added key. */
  maintenance: z.object({ enabled: z.boolean(), message: LocalizedText.optional() }),
});

export const ConfigValues = z.object({
  booking: BookingCfg,
  session: SessionCfg,
  access: AccessCfg,
  cancel: CancelCfg,
  extend: ExtendCfg,
  notify: NotifyCfg,
  hub: HubCfg,
  id: IdCfg,
  auth: AuthCfg,
  pricing: PricingCfg,
  levels: LevelsCfg,
  account: AccountCfg,
  i18n: I18nCfg,
  support: SupportCfg,
  app: AppCfg,
});
export type ConfigValues = z.infer<typeof ConfigValues>;

export const ConfigOverride = z
  .object({
    booking: BookingCfg.partial(),
    session: SessionCfg.partial(),
    access: AccessCfg.partial(),
    cancel: CancelCfg.partial(),
    extend: ExtendCfg.partial(),
    notify: NotifyCfg.partial(),
    hub: HubCfg.partial(),
    id: IdCfg.partial(),
    auth: AuthCfg.partial(),
    pricing: PricingCfg.partial(),
    levels: LevelsCfg.partial(),
    account: AccountCfg.partial(),
    i18n: I18nCfg.partial(),
    support: SupportCfg.partial(),
    app: AppCfg.partial(),
  })
  .partial();
export type ConfigOverride = z.infer<typeof ConfigOverride>;

export const RemoteConfig = z.object({
  version: z.string(),
  values: ConfigValues,
  overrides: z.object({
    hubs: z.record(z.string(), ConfigOverride),
    roles: z.partialRecord(UserRole, ConfigOverride),
    levels: z.partialRecord(Level, ConfigOverride),
  }),
});
export type RemoteConfig = z.infer<typeof RemoteConfig>;

export interface ConfigScope {
  hubId?: string | undefined;
  role?: UserRole | undefined;
  level?: Level | undefined;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Deep merge: objects merge key by key; arrays and scalars replace; undefined is ignored. */
export function deepMerge<T>(base: T, override: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return (override === undefined ? base : override) as T;
  }
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    out[key] = deepMerge(out[key], value);
  }
  return out as T;
}

/** Applies global → hub → role → level overrides. */
export function resolveConfig(remote: RemoteConfig, scope: ConfigScope = {}): ConfigValues {
  const layers: (ConfigOverride | undefined)[] = [
    scope.hubId ? remote.overrides.hubs[scope.hubId] : undefined,
    scope.role ? remote.overrides.roles[scope.role] : undefined,
    scope.level ? remote.overrides.levels[scope.level] : undefined,
  ];
  return layers.reduce<ConfigValues>((acc, layer) => deepMerge(acc, layer), remote.values);
}

/**
 * Built-in defaults (section 4 proposed values), used when GET /config fails and nothing is
 * cached. The mock's config.json starts from the same values.
 */
export const defaultConfig: RemoteConfig = {
  version: 'builtin-1',
  values: {
    booking: {
      slot_duration_min: 60,
      slot_alignment: 'hour',
      max_advance_days: 14,
      min_lead_time_min: 0,
      late_booking_cutoff_min: 30,
      max_consecutive_slots: 3,
      max_active_bookings: 6,
      payment_hold_min: 10,
    },
    session: {
      max_people_without_coach: 2,
      max_people_with_coach: 3,
      max_coaches_per_session: 1,
      coach_clients_require_account: false,
      partner_requires_verified_account: true,
    },
    access: { hub_entry_before_min: 15, studio_entry_before_min: 15, exit_grace_after_min: 10 },
    cancel: {
      full_refund_before_h: 24,
      partial_refund_before_h: 6,
      partial_refund_pct: 50,
      refund_as: 'original_method',
    },
    extend: { offer_before_end_min: 15, max_extra_slots: 1 },
    notify: { reminder_before_min: [1440, 60], end_warning_before_min: 10 },
    hub: {
      opening_hours: {
        mon: { open: '06:00', close: '24:00' },
        tue: { open: '06:00', close: '24:00' },
        wed: { open: '06:00', close: '24:00' },
        thu: { open: '06:00', close: '24:00' },
        fri: { open: '06:00', close: '24:00' },
        sat: { open: '06:00', close: '24:00' },
        sun: { open: '06:00', close: '24:00' },
      },
    },
    id: { min_age_years: 18, max_attempts: 3, review_eta_min: 5 },
    auth: { otp_length: 6, otp_ttl_min: 10, otp_max_attempts: 5, biometric_relock_after_min: 5 },
    pricing: { currency: 'CHF', vat_rate_pct: 8.1 },
    levels: { window_days: 90, thresholds_hours: { silver: 10, gold: 30 }, discount_pct: 0 },
    account: { deletion_grace_days: 0 },
    i18n: { languages: ['de', 'en'], default_language: 'de' },
    support: {
      email: 'support@gymhub.studio', // TBD-80 placeholder
      emergency_phone: '+41000000000', // TBD-80 placeholder, not a real number
      public_emergency_numbers: [
        { number: '144', label: { de: 'Sanität', en: 'Ambulance' } },
        { number: '112', label: { de: 'Notruf', en: 'Emergency' } },
        { number: '117', label: { de: 'Polizei', en: 'Police' } },
      ],
      response_time_h: 24,
    },
    app: { min_supported_version: '0.0.0', maintenance: { enabled: false } },
  },
  overrides: {
    hubs: {},
    roles: { coach: { booking: { max_active_bookings: 40 } } },
    levels: {
      silver: { booking: { max_advance_days: 21 }, levels: { discount_pct: 5 } },
      gold: {
        booking: { max_advance_days: 28 },
        levels: { discount_pct: 10 },
        cancel: { full_refund_before_h: 6 },
      },
    },
  },
};
