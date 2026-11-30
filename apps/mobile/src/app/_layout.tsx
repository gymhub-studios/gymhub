import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api, loadMockState } from '@/api';
import { queryClient } from '@/api/queryClient';
import { AppGate } from '@/components/AppGate';
import { loadConfig, refreshConfig } from '@/config/config';
import { DevButton } from '@/dev/DevButton';
import { useDevSettings } from '@/dev/devSettings';
import { restoreLanguage } from '@/i18n';
import { useSession } from '@/services/session';
import { colors } from '@/theme';

async function bootstrap() {
  await Promise.all([
    useDevSettings.persist.rehydrate(),
    restoreLanguage(),
    useSession.getState().hydrate(),
    loadMockState(),
  ]);
  await loadConfig(api);
}

export default function RootLayout() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    bootstrap().finally(() => setReady(true));
    // Refresh config when the app returns to the foreground.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshConfig(api);
    });
    return () => sub.remove();
  }, []);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.background,
        }}
      >
        <ActivityIndicator accessibilityLabel={t('common.loading')} />
      </View>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <AppGate>
          <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="help" options={{ presentation: 'modal', title: t('help.title') }} />
            <Stack.Screen
              name="dev-menu"
              options={{ presentation: 'modal', title: t('dev.title') }}
            />
          </Stack>
        </AppGate>
        <DevButton />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
