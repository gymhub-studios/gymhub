import { useTranslation } from 'react-i18next';
import { Body, Screen } from '@/components/ui';

export default function BookingsScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <Body muted>{t('bookings.placeholder')}</Body>
    </Screen>
  );
}
