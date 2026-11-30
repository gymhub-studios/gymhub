import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, type ColorValue } from 'react-native';
import { colors, minTouch, spacing } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

// Section 7.1: tabs Home · Book · Bookings · Profile. Help (and emergency) is reachable from
// every screen via the header button (section 9).

function HelpButton() {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('common.help')}
      onPress={() => router.push('/help')}
      style={{
        minWidth: minTouch,
        minHeight: minTouch,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: spacing.sm,
      }}
    >
      <Ionicons name="help-circle-outline" size={26} color={colors.text} />
    </Pressable>
  );
}

const tab = (icon: IconName) => ({
  tabBarIcon: ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={icon} color={color as string} size={size} />
  ),
});

export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      screenOptions={{
        headerRight: () => <HelpButton />,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        headerStyle: { backgroundColor: colors.background },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.home'), ...tab('home-outline') }} />
      <Tabs.Screen name="book" options={{ title: t('tabs.book'), ...tab('add-circle-outline') }} />
      <Tabs.Screen
        name="bookings"
        options={{ title: t('tabs.bookings'), ...tab('calendar-outline') }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t('tabs.profile'), ...tab('person-outline') }}
      />
    </Tabs>
  );
}
