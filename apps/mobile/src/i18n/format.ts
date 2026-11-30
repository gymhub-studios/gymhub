import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import { de, enGB } from 'date-fns/locale';
import type { Language } from '@gymhub/contract';

// NFR-06 / NFR-07 / SET-01: locale formatting, always in the hub's timezone, 24-hour clock.
// Implemented with date-fns (not Intl) so output is identical on Hermes iOS and Android.

const locales = { de, en: enGB } as const;

/** Money: integer Rappen → "CHF 1’250.00" (de-CH) / "CHF 1,250.00" (en). Negative: "– CHF 5.00". */
export function formatMoney(rappen: number, lang: Language): string {
  const sign = rappen < 0 ? '– ' : '';
  const abs = Math.abs(rappen);
  const francs = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  const sep = lang === 'de' ? '’' : ',';
  const grouped = String(francs).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return `${sign}CHF ${grouped}.${cents}`;
}

/** "Di, 3. März" / "Tue 3 Mar". */
export function formatDate(iso: string | Date, tz: string, lang: Language): string {
  const d = new TZDate(new Date(iso).getTime(), tz);
  return lang === 'de'
    ? format(d, 'EEEEEE, d. MMMM', { locale: locales.de })
    : format(d, 'EEE d MMM', { locale: locales.en });
}

/** "18:00". */
export function formatTime(iso: string | Date, tz: string): string {
  return format(new TZDate(new Date(iso).getTime(), tz), 'HH:mm');
}

/** "Di, 3. März, 18:00" / "Tue 3 Mar, 18:00". */
export function formatDateTime(iso: string | Date, tz: string, lang: Language): string {
  return `${formatDate(iso, tz, lang)}, ${formatTime(iso, tz)}`;
}
