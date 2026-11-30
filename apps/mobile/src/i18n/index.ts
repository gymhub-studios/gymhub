/* eslint-disable import/no-named-as-default-member -- i18next's documented default-instance API */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Language } from '@gymhub/contract';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import de from './locales/de-CH.json';
import en from './locales/en.json';

// SET-01: default = device language if supported, otherwise German (Swiss Standard German:
// "ss", never "ß"). Changes apply immediately, without a restart. NFR-06: all strings here.

export const SUPPORTED: Language[] = ['de', 'en'];
const STORAGE_KEY = 'settings.language';

export function deviceLanguage(): Language {
  const code = getLocales()[0]?.languageCode;
  return code === 'en' ? 'en' : code === 'de' ? 'de' : 'de';
}

i18n.use(initReactI18next).init({
  resources: { de: { translation: de }, en: { translation: en } },
  lng: deviceLanguage(),
  fallbackLng: 'de',
  supportedLngs: SUPPORTED,
  interpolation: { escapeValue: false },
  returnNull: false,
});

/** Applies the saved language choice, if any. */
export async function restoreLanguage() {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved === 'de' || saved === 'en') await i18n.changeLanguage(saved);
  } catch {
    // keep device language
  }
}

export async function setLanguage(lang: Language) {
  await i18n.changeLanguage(lang);
  await AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
}

export function currentLanguage(): Language {
  return i18n.language === 'en' ? 'en' : 'de';
}

export default i18n;
