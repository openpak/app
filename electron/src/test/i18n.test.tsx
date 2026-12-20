import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import {
  LANGUAGE_OPTIONS,
  SUPPORTED_LANGUAGES,
  loadLanguage,
  resolveLanguage,
  translate,
  type TranslationKey,
} from '../i18n';

beforeEach(() => {
  localStorage.clear();
});

describe('Multi-language i18n coverage (all 11 Community languages)', () => {
  it('ships complete, non-empty translations and matching interpolation placeholders across all 11 locales', async () => {
    expect(SUPPORTED_LANGUAGES).toEqual([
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
    ]);
    // System default + 11 languages
    expect(LANGUAGE_OPTIONS).toHaveLength(12);

    const en = await loadLanguage('en');
    const enKeys = Object.keys(en) as TranslationKey[];
    expect(enKeys.length).toBeGreaterThan(100);

    const placeholders = (str: string) =>
      [...str.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();

    for (const lang of SUPPORTED_LANGUAGES) {
      const table = await loadLanguage(lang);
      expect(table).toBeDefined();
      for (const key of enKeys) {
        const val = table[key];
        expect(val, `${lang}.${key} should be non-empty`).toBeTruthy();
        expect(
          placeholders(val),
          `${lang}.${key} placeholders must match en.${key}`,
        ).toEqual(placeholders(en[key]));
      }
    }
  });

  it('resolves BCP-47 browser locales and interpolates parameters', async () => {
    await Promise.all([loadLanguage('ru'), loadLanguage('ja')]);
    expect(resolveLanguage('auto', 'ru-RU')).toBe('ru');
    expect(resolveLanguage('auto', 'ja-JP')).toBe('ja');
    expect(resolveLanguage('auto', 'ko-KR')).toBe('ko');
    expect(resolveLanguage('auto', 'pl-PL')).toBe('pl');
    expect(resolveLanguage('auto', 'nl-BE')).toBe('nl');
    expect(resolveLanguage('auto', 'pt-BR')).toBe('pt');
    expect(resolveLanguage('auto', 'es-419')).toBe('es');
    expect(resolveLanguage('auto', 'zh-CN')).toBe('en');
    expect(resolveLanguage('ru', 'en-US')).toBe('ru');

    expect(translate('ru', 'mobile.friendsOnline', { count: 4 })).toBe('4 в сети');
    expect(translate('ja', 'update.ready', { version: '0.47.0' })).toContain('v0.47.0');
  });

  it('switches the live app interface between Russian and Japanese from Preferences', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('Friends');

    // Open Preferences -> Appearance & Notifications
    fireEvent.click(within(nav).getByRole('button', { name: 'Preferences' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preferences' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Appearance & Notifications' }));

    // Switch to Russian
    fireEvent.click(within(dialog).getByRole('button', { name: 'Русский' }));
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('ru');
      expect(within(nav).getByText('Друзья')).toBeInTheDocument();
      expect(within(nav).getByText('События')).toBeInTheDocument();
      expect(within(nav).getByText('Форум помощи')).toBeInTheDocument();
      expect(within(dialog).getByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
    });

    // Switch to Japanese
    fireEvent.click(within(dialog).getByRole('button', { name: '日本語' }));
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('ja');
      expect(within(nav).getByText('フレンド')).toBeInTheDocument();
      expect(within(nav).getByText('イベント')).toBeInTheDocument();
      expect(within(nav).getByText('ヘルプフォーラム')).toBeInTheDocument();
      expect(within(dialog).getByRole('heading', { name: '設定' })).toBeInTheDocument();
    });
  });
});
