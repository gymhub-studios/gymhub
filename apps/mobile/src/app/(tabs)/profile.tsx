import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable } from 'react-native';
import { API_MODE } from '@/api';
import { useMe } from '@/api/hooks';
import { Body, Card, Screen, Title } from '@/components/ui';
import { APP_VERSION } from '@/config/config';
import { useDevSettings } from '@/dev/devSettings';

const DEMO_TAPS = 7;

export default function ProfileScreen() {
  const { t } = useTranslation();
  const me = useMe().data;
  const taps = useRef(0);

  // Hidden demo mode for release builds: tap the version 7 times (SET-05 shows the version).
  const onVersionPress = () => {
    taps.current += 1;
    if (taps.current >= DEMO_TAPS) {
      taps.current = 0;
      useDevSettings.getState().set({ demoModeUnlocked: true, showDevButton: true });
      Alert.alert(t('profile.demoModeUnlocked'));
    }
  };

  return (
    <Screen>
      {me ? (
        <Card>
          <Title>{[me.firstName, me.lastName].filter(Boolean).join(' ') || me.email}</Title>
          <Body muted>
            {t(`profile.role.${me.role}`)} · {t(`profile.level.${me.level}`)}
          </Body>
        </Card>
      ) : (
        <Body muted>{t('profile.notSignedIn')}</Body>
      )}
      <Body muted>{t('profile.placeholder')}</Body>
      <Pressable onPress={onVersionPress} accessibilityRole="text">
        <Body muted>{t('profile.version', { version: APP_VERSION, api: API_MODE })}</Body>
      </Pressable>
    </Screen>
  );
}
