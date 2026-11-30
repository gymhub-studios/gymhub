import { useTranslation } from 'react-i18next';
import { useMe, useUpcomingBookings } from '@/api/hooks';
import { Body, Card, Screen, Title } from '@/components/ui';
import { currentLanguage } from '@/i18n';
import { formatDateTime } from '@/i18n/format';

// Placeholder Home. Proves the pipeline (session → MockApi → contract → i18n formatting).
// The real Home (HOME-01..03) is a phase 1 feature slice.

export default function HomeScreen() {
  const { t } = useTranslation();
  const me = useMe().data;
  const next = useUpcomingBookings().data?.[0];
  const lang = currentLanguage();
  const missing = me?.readiness.missing.length ?? 0;

  return (
    <Screen>
      <Title>
        {me?.firstName ? t('home.greeting', { name: me.firstName }) : t('home.greetingAnon')}
      </Title>
      {me && missing > 0 && (
        <Card>
          <Body>{t('home.setupBanner', { count: missing })}</Body>
        </Card>
      )}
      {me && (
        <Card>
          <Body muted>{t('home.nextBooking')}</Body>
          <Body>
            {next
              ? t('home.nextBookingAt', {
                  studio: next.studio.name,
                  when: formatDateTime(next.start, next.hub.timezone, lang),
                })
              : t('home.noBooking')}
          </Body>
        </Card>
      )}
      <Body muted>{t('home.placeholder')}</Body>
    </Screen>
  );
}
