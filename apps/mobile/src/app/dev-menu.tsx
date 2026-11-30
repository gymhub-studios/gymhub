import type { ApiErrorCode, Level, UserRole } from '@gymhub/contract';
import { useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { api, API_MODE, mockBackend, persistMockState, resetMockState } from '@/api';
import { useMe } from '@/api/hooks';
import { seedUsers } from '@/api/mock/state';
import { refreshConfig, useConfigStore } from '@/config/config';
import { Action, Info, Section, Segmented, Toggle } from '@/dev/controls';
import { useDevSettings, useDevToolsEnabled, type DevSettings } from '@/dev/devSettings';
import { currentLanguage, setLanguage } from '@/i18n';
import { formatDateTime } from '@/i18n/format';
import { useNow } from '@/services/clock';
import { useSession } from '@/services/session';
import { vendors } from '@/services/vendors';
import { HOUR, MINUTE } from '@/lib/time';
import { colors, spacing } from '@/theme';

// Dev menu (CLAUDE.md; spec section 11 "Dev menu scenarios"): debug builds, and release builds
// in hidden demo mode. Everything here goes through the same interfaces the real app uses.

const TZ = 'Europe/Zurich';

const PUSH_EVENTS = [
  'booking_confirmed',
  'reminder',
  'access_ready',
  'session_ending',
  'extension_available',
  'invite_received',
  'booking_cancelled_by_gymhub',
  'refund_processed',
  'payment_failed',
  'idv_decided',
  'level_changed',
  'hub_opening',
] as const;

const ERROR_CODES: ApiErrorCode[] = [
  'network',
  'server_error',
  'unauthorized',
  'slot_taken',
  'hold_expired',
  'payment_declined',
  'not_booking_ready',
];

function formatOffset(ms: number): string {
  if (ms === 0) return '0';
  const sign = ms < 0 ? '−' : '+';
  const abs = Math.abs(ms);
  const d = Math.floor(abs / (24 * HOUR));
  const h = Math.floor((abs % (24 * HOUR)) / HOUR);
  const m = Math.round((abs % HOUR) / MINUTE);
  return `${sign}${d ? `${d}d ` : ''}${h}h ${m}m`;
}

export default function DevMenu() {
  const { t } = useTranslation();
  const enabled = useDevToolsEnabled();
  const settings = useDevSettings();
  const set = (patch: Partial<DevSettings>) => settings.set(patch);
  const qc = useQueryClient();
  const session = useSession((s) => s.session);
  const me = useMe().data;
  const now = useNow(1000);
  const configSource = useConfigStore((s) => s.source);
  const lang = currentLanguage();

  if (!enabled) return <Redirect href="/" />;

  const refreshAll = async () => {
    await refreshConfig(api);
    await qc.invalidateQueries();
  };

  const signInAs = async (userId: string) => {
    if (!mockBackend) return;
    const s = mockBackend.signInAs(userId);
    persistMockState();
    qc.clear();
    await useSession.getState().setSession(s);
  };

  const signOut = async () => {
    await vendors.auth.signOut();
    await useSession.getState().setSession(null);
    qc.clear();
  };

  const setProfile = async (patch: { level?: Level; role?: UserRole }) => {
    if (!mockBackend || !session) return;
    mockBackend.setUserProfile(session.userId, patch);
    persistMockState();
    await refreshAll();
  };

  const jumpRelativeToNextBooking = (which: 'beforeStart' | 'beforeEnd') => {
    if (!mockBackend || !session) return;
    const next = mockBackend.nextBookingOf(session.userId);
    if (!next) {
      Alert.alert(t('dev.noNextBooking'));
      return;
    }
    const target =
      which === 'beforeStart'
        ? next.start.getTime() - 10 * MINUTE
        : next.end.getTime() - 15 * MINUTE;
    set({ clockOffsetMs: target - Date.now() });
    void qc.invalidateQueries();
  };

  const shiftClock = (ms: number | null) => {
    set({ clockOffsetMs: ms === null ? 0 : settings.clockOffsetMs + ms });
    void qc.invalidateQueries();
  };

  const resetData = () => {
    Alert.alert(t('dev.resetData'), t('dev.resetDataConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('dev.resetData'),
        style: 'destructive',
        onPress: async () => {
          await resetMockState();
          await useSession.getState().setSession(null);
          set({ clockOffsetMs: 0 });
          qc.clear();
          Alert.alert(t('dev.resetDone'));
        },
      },
    ]);
  };

  const meName = me
    ? [me.firstName, me.lastName].filter(Boolean).join(' ') || me.email || me.id
    : '';

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      style={{ backgroundColor: colors.background }}
    >
      <Info>{t('dev.info', { api: API_MODE, config: t(`dev.configSource.${configSource}`) })}</Info>

      <Section title={t('dev.session')}>
        <Info>{session ? t('dev.signedInAs', { name: meName }) : t('dev.signedOut')}</Info>
        {mockBackend &&
          seedUsers.map((u) => (
            <Action
              key={u.id}
              label={`${session?.userId === u.id ? '✓ ' : ''}${u.label}`}
              onPress={() => signInAs(u.id)}
            />
          ))}
        {session && <Action label={t('dev.signOut')} onPress={signOut} danger />}
      </Section>

      {session && me && mockBackend && (
        <Section title={t('dev.levelRole')}>
          <Segmented<Level>
            options={(['bronze', 'silver', 'gold'] as const).map((l) => ({
              value: l,
              label: t(`profile.level.${l}`),
            }))}
            value={me.level}
            onChange={(level) => setProfile({ level })}
          />
          <Segmented<UserRole>
            options={(['individual', 'coach'] as const).map((r) => ({
              value: r,
              label: t(`profile.role.${r}`),
            }))}
            value={me.role}
            onChange={(role) => setProfile({ role })}
          />
        </Section>
      )}

      <Section title={t('dev.clock')}>
        <Info>{t('dev.clockNow', { time: formatDateTime(now, TZ, lang) })}</Info>
        <Info>{t('dev.clockOffset', { offset: formatOffset(settings.clockOffsetMs) })}</Info>
        <Action label={t('dev.clockReal')} onPress={() => shiftClock(null)} />
        <Action label={t('dev.clockPlusHour')} onPress={() => shiftClock(HOUR)} />
        <Action label={t('dev.clockPlusDay')} onPress={() => shiftClock(24 * HOUR)} />
        {session && (
          <Action
            label={t('dev.clockBeforeNext')}
            onPress={() => jumpRelativeToNextBooking('beforeStart')}
          />
        )}
        {session && (
          <Action
            label={t('dev.clockBeforeEnd')}
            onPress={() => jumpRelativeToNextBooking('beforeEnd')}
          />
        )}
      </Section>

      <Section title={t('dev.language')}>
        <Segmented
          options={[
            { value: 'de', label: 'Deutsch' },
            { value: 'en', label: 'English' },
          ]}
          value={lang}
          onChange={(l) => void setLanguage(l)}
        />
      </Section>

      <Section title={t('dev.vendors')}>
        <Segmented
          label={t('dev.idv')}
          options={(['approve', 'reject', 'pending'] as const).map((v) => ({
            value: v,
            label: t(`dev.idvOutcome.${v}`),
          }))}
          value={settings.idvOutcome}
          onChange={(idvOutcome) => set({ idvOutcome })}
        />
        <Segmented
          label={t('dev.payment')}
          options={(['succeed', 'decline', 'require_3ds'] as const).map((v) => ({
            value: v,
            label: t(`dev.paymentOutcome.${v}`),
          }))}
          value={settings.paymentOutcome}
          onChange={(paymentOutcome) => set({ paymentOutcome })}
        />
      </Section>

      <Section title={t('dev.api')}>
        <Toggle
          label={t('dev.latency')}
          value={settings.simulateLatency}
          onChange={(v) => set({ simulateLatency: v })}
        />
        <Toggle
          label={t('dev.validate')}
          value={settings.validateResponses}
          onChange={(v) => set({ validateResponses: v })}
        />
        <Toggle
          label={t('dev.offline')}
          value={settings.offline}
          onChange={(v) => set({ offline: v })}
        />
        <Segmented
          label={t('dev.errorInjection')}
          options={(['off', 'next', 'random'] as const).map((m) => ({
            value: m,
            label: t(`dev.errorMode.${m}`),
          }))}
          value={settings.errorInjection.mode}
          onChange={(mode) => set({ errorInjection: { ...settings.errorInjection, mode } })}
        />
        <Segmented
          label={t('dev.errorCode')}
          options={ERROR_CODES.map((c) => ({ value: c, label: c }))}
          value={settings.errorInjection.code}
          onChange={(code) => set({ errorInjection: { ...settings.errorInjection, code } })}
        />
      </Section>

      <Section title={t('dev.appStates')}>
        <Toggle
          label={t('dev.maintenance')}
          value={settings.maintenance}
          onChange={(v) => {
            set({ maintenance: v });
            void refreshAll();
          }}
        />
        <Toggle
          label={t('dev.forceUpdate')}
          value={settings.forceUpdate}
          onChange={(v) => {
            set({ forceUpdate: v });
            void refreshAll();
          }}
        />
      </Section>

      <Section title={t('dev.push')}>
        {PUSH_EVENTS.map((e) => (
          <Action
            key={e}
            label={t(`notifications.${e}.title`)}
            onPress={() =>
              Alert.alert(
                `${t('dev.pushPreview')}: ${t(`notifications.${e}.title`)}`,
                t(`notifications.${e}.body`),
              )
            }
          />
        ))}
      </Section>

      <Section title={t('dev.data')}>
        {mockBackend && <Action label={t('dev.resetData')} onPress={resetData} danger />}
        <Action label={t('dev.resetSettings')} onPress={() => settings.reset()} />
        <Toggle
          label={t('dev.showButton')}
          value={settings.showDevButton}
          onChange={(v) => set({ showDevButton: v })}
        />
        {!__DEV__ && (
          <Action
            label={t('dev.lockDemo')}
            onPress={() => set({ demoModeUnlocked: false })}
            danger
          />
        )}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
});
