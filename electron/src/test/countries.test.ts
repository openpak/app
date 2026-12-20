import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES, getCountryOptions } from '../utils/countries';

describe('countries', () => {
  it('includes the full ISO 3166-1 country list including Chile and LATAM', () => {
    expect(COUNTRY_CODES.length).toBeGreaterThanOrEqual(249);
    const latam = [
      'AR', 'BO', 'BR', 'CL', 'CO', 'CR', 'CU', 'DO', 'EC', 'SV',
      'GT', 'HN', 'MX', 'NI', 'PA', 'PY', 'PE', 'PR', 'UY', 'VE',
    ];
    for (const code of latam) {
      expect(COUNTRY_CODES).toContain(code);
    }
  });

  it('returns localized sorted options', () => {
    const es = getCountryOptions('es');
    expect(es.length).toBe(COUNTRY_CODES.length);
    expect(es.find((c) => c.code === 'CL')?.name).toBe('Chile');
    expect(es.find((c) => c.code === 'PE')?.name).toBe('Perú');
    expect(es.find((c) => c.code === 'BR')?.name).toBe('Brasil');
  });
});
