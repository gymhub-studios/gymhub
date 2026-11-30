import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { appGateState, useConfig } from '@/config/config';
import { Body, Screen, Title } from './ui';

/** NFR-09: blocking maintenance and forced-update screens, driven by config. */
export function AppGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const cfg = useConfig();
  const state = appGateState(cfg);
  if (state === 'ok') return <>{children}</>;
  const key = state === 'update' ? 'update' : 'maintenance';
  return (
    <Screen scroll={false}>
      <Title>{t(`gate.${key}Title`)}</Title>
      <Body muted>{t(`gate.${key}Body`)}</Body>
    </Screen>
  );
}
