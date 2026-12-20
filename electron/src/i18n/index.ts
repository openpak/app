import { de } from './locales/de';
import { en, type TranslationKey, type TranslationTable } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { it } from './locales/it';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { nl } from './locales/nl';
import { pl } from './locales/pl';
import { pt } from './locales/pt';
import { ru } from './locales/ru';

export type { TranslationKey, TranslationTable };

export type ResolvedLanguage =
  | 'en'
  | 'de'
  | 'es'
  | 'fr'
  | 'it'
  | 'pt'
  | 'ru'
  | 'ja'
  | 'ko'
  | 'pl'
  | 'nl';

export type AppLanguage = 'auto' | ResolvedLanguage;
export type TranslationParams = Record<string, string | number>;

export const SUPPORTED_LANGUAGES: readonly ResolvedLanguage[] = [
  'en',
  'de',
  'es',
  'fr',
  'it',
  'pt',
  'ru',
  'ja',
  'ko',
  'pl',
  'nl',
] as const;

export const LANGUAGE_OPTIONS: Array<{ value: AppLanguage; label: string }> = [
  { value: 'auto', label: 'System default' },
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt', label: 'Português' },
  { value: 'ru', label: 'Русский' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'pl', label: 'Polski' },
  { value: 'nl', label: 'Nederlands' },
];

const SUPPORTED = new Set<string>(SUPPORTED_LANGUAGES);

export function resolveLanguage(
  pref: AppLanguage | undefined,
  browserLang?: string,
): ResolvedLanguage {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('lang')?.toLowerCase().slice(0, 2);
    if (q && SUPPORTED.has(q)) return q as ResolvedLanguage;
  }
  if (pref && pref !== 'auto' && SUPPORTED.has(pref)) {
    return pref;
  }
  const raw =
    browserLang ||
    (typeof navigator !== 'undefined' ? navigator.language || navigator.languages?.[0] : '') ||
    'en';
  const code = raw.toLowerCase().slice(0, 2);
  if (SUPPORTED.has(code)) return code as ResolvedLanguage;
  return 'en';
}

export const TRANSLATIONS: Record<ResolvedLanguage, TranslationTable> = {
  en,
  de,
  es,
  fr,
  it,
  pt,
  ru,
  ja,
  ko,
  pl,
  nl,
};

export function translate(
  lang: ResolvedLanguage,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  let out = TRANSLATIONS[lang]?.[key] ?? en[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
}
