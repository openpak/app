import { en, type TranslationKey, type TranslationTable } from './locales/en';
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

const tables: Partial<Record<ResolvedLanguage, TranslationTable>> = { en };
const pending = new Map<ResolvedLanguage, Promise<TranslationTable>>();
const loaders = {
  de: () => import('./locales/de').then((m) => m.de),
  es: () => import('./locales/es').then((m) => m.es),
  fr: () => import('./locales/fr').then((m) => m.fr),
  it: () => import('./locales/it').then((m) => m.it),
  ja: () => import('./locales/ja').then((m) => m.ja),
  ko: () => import('./locales/ko').then((m) => m.ko),
  nl: () => import('./locales/nl').then((m) => m.nl),
  pl: () => import('./locales/pl').then((m) => m.pl),
  pt: () => import('./locales/pt').then((m) => m.pt),
  ru: () => import('./locales/ru').then((m) => m.ru),
};

export function loadLanguage(lang: ResolvedLanguage): Promise<TranslationTable> {
  const cached = tables[lang];
  if (cached) return Promise.resolve(cached);
  if (lang === 'en') return Promise.resolve(en);
  const request = pending.get(lang) ?? loaders[lang]().then((table) => {
    tables[lang] = table;
    return table;
  }).finally(() => pending.delete(lang));
  pending.set(lang, request);
  return request;
}

export function translate(
  lang: ResolvedLanguage,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  let out = tables[lang]?.[key] ?? en[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
}
