import { ApiErrorCode } from '@gymhub/contract';
import de from './locales/de-CH.json';
import en from './locales/en.json';
import { formatDate, formatDateTime, formatMoney, formatTime } from './format';

type Tree = { [k: string]: string | Tree };

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
  );
}

function values(tree: Tree): string[] {
  return Object.values(tree).flatMap((v) => (typeof v === 'string' ? [v] : values(v)));
}

describe('i18n (NFR-06, SET-01)', () => {
  it('de-CH and en have exactly the same keys', () => {
    expect(keys(de as Tree).sort()).toEqual(keys(en as Tree).sort());
  });

  it('Swiss Standard German: never "ß"', () => {
    expect(values(de as Tree).filter((v) => v.includes('ß'))).toEqual([]);
  });

  it('every API error code has a message', () => {
    for (const code of ApiErrorCode.options) {
      expect((en as Tree & { errors: Tree }).errors[code]).toBeTruthy();
      expect((de as Tree & { errors: Tree }).errors[code]).toBeTruthy();
    }
  });
});

describe('formatting', () => {
  const tz = 'Europe/Zurich';

  it('money in Rappen → CHF with two decimals', () => {
    expect(formatMoney(3500, 'de')).toBe('CHF 35.00');
    expect(formatMoney(125050, 'de')).toBe('CHF 1’250.50');
    expect(formatMoney(125050, 'en')).toBe('CHF 1,250.50');
    expect(formatMoney(-500, 'en')).toBe('– CHF 5.00');
  });

  it('dates as "Di, 3. März" in German and "Wed 3 Mar" in English', () => {
    expect(formatDate('2027-03-03T18:00:00+01:00', tz, 'de')).toBe('Mi, 3. März');
    expect(formatDate('2026-03-03T18:00:00+01:00', tz, 'de')).toBe('Di, 3. März');
    expect(formatDate('2027-03-03T18:00:00+01:00', tz, 'en')).toBe('Wed 3 Mar');
  });

  it('times in the hub timezone, 24-hour clock', () => {
    expect(formatTime('2027-07-03T16:00:00Z', tz)).toBe('18:00');
    expect(formatDateTime('2027-07-03T22:30:00Z', tz, 'en')).toBe('Sun 4 Jul, 00:30');
  });
});
