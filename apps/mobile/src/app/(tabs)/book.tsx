import { useTranslation } from 'react-i18next';
import { Body, Screen } from '@/components/ui';

export default function BookScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <Body muted>{t('book.placeholder')}</Body>
    </Screen>
  );
}
