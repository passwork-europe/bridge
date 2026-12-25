// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Passwork's Bridge pages. The header and the phone menu open them in the
 * language the person chose on this site. Passwork has no Korean, Hindi or
 * Arabic pages, so those three languages open the English pages. Portuguese
 * on Passwork is the `/pt/` pages.
 */
const PORTAL = 'https://passwork.pro';

/** Path prefix on passwork.pro. Empty means the English pages, which have no prefix. */
const PREFIX: Readonly<Record<string, string>> = {
  en: '',
  'zh-Hans': 'zh',
  ja: 'jp',
  ko: '',
  fr: 'fr',
  es: 'es',
  hi: '',
  ar: '',
  'pt-BR': 'pt',
  de: 'de',
};

function portalPath(locale: string, path: '/bridge/' | '/bridge/developers/'): string {
  const prefix = PREFIX[locale] ?? '';
  return prefix === '' ? `${PORTAL}${path}` : `${PORTAL}/${prefix}${path}`;
}

export function portalAboutUrl(locale: string): string {
  return portalPath(locale, '/bridge/');
}

export function portalDevelopersUrl(locale: string): string {
  return portalPath(locale, '/bridge/developers/');
}
