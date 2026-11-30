import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, minTouch, radius, spacing, type } from '@/theme';
import { useDevSettings, useDevToolsEnabled } from './devSettings';

/** Floating entry to the dev menu: debug builds, or release builds in demo mode. Hideable for demos. */
export function DevButton() {
  const { t } = useTranslation();
  const enabled = useDevToolsEnabled();
  const show = useDevSettings((s) => s.showDevButton);
  const insets = useSafeAreaInsets();
  if (!enabled || !show) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('dev.title')}
      onPress={() => router.push('/dev-menu')}
      style={[styles.pill, { top: insets.top + spacing.xs }]}
    >
      <Text style={[type.small, styles.label]}>{t('dev.button')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    left: spacing.sm,
    minHeight: minTouch,
    minWidth: minTouch,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.dev,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.85,
  },
  label: { color: colors.onDev, fontWeight: '700' },
});
