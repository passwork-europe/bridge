// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import { portalAboutUrl, portalDevelopersUrl } from '@/components/portalLinks';

describe('Passwork pages for the current language', () => {
  it('opens the matching Passwork language, and English when Passwork has no page', () => {
    expect(portalAboutUrl('en')).toBe('https://passwork.pro/bridge/');
    expect(portalDevelopersUrl('en')).toBe('https://passwork.pro/bridge/developers/');
    expect(portalAboutUrl('zh-Hans')).toBe('https://passwork.pro/zh/bridge/');
    expect(portalDevelopersUrl('zh-Hans')).toBe('https://passwork.pro/zh/bridge/developers/');
    expect(portalAboutUrl('ja')).toBe('https://passwork.pro/jp/bridge/');
    expect(portalDevelopersUrl('ja')).toBe('https://passwork.pro/jp/bridge/developers/');
    expect(portalAboutUrl('fr')).toBe('https://passwork.pro/fr/bridge/');
    expect(portalAboutUrl('es')).toBe('https://passwork.pro/es/bridge/');
    expect(portalAboutUrl('de')).toBe('https://passwork.pro/de/bridge/');
    expect(portalAboutUrl('pt-BR')).toBe('https://passwork.pro/pt/bridge/');
    expect(portalDevelopersUrl('pt-BR')).toBe('https://passwork.pro/pt/bridge/developers/');
    expect(portalAboutUrl('ko')).toBe('https://passwork.pro/bridge/');
    expect(portalAboutUrl('hi')).toBe('https://passwork.pro/bridge/');
    expect(portalAboutUrl('ar')).toBe('https://passwork.pro/bridge/');
    expect(portalDevelopersUrl('ar')).toBe('https://passwork.pro/bridge/developers/');
  });
});
