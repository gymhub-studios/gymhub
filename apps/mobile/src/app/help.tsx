import { useTranslation } from 'react-i18next';
import { Body, Card, Screen, Title } from '@/components/ui';
import { useConfig } from '@/config/config';
import { currentLanguage } from '@/i18n';

// Placeholder Help (section 9.3–9.4). Numbers are shown but not dialled from here: EMRG-02
// requires a confirmation sheet to avoid pocket dials; that comes with the Emergency slice.

export default function HelpScreen() {
  const { t } = useTranslation();
  const cfg = useConfig();
  const lang = currentLanguage();
  return (
    <Screen>
      <Card>
        <Title>{t('help.emergency')}</Title>
        <Body>{t('help.emergencyHint')}</Body>
        {cfg.support.public_emergency_numbers.map((n) => (
          <Body key={n.number}>
            {n.number} · {n.label[lang]}
          </Body>
        ))}
      </Card>
      <Body muted>{t('help.placeholder')}</Body>
    </Screen>
  );
}
