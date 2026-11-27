// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { argumentsOf, format, pluralsOf, tagsOf } from '@/i18n/icu';
import { LOCALES, matchLocale } from '@/i18n/locales';

const dir = join(process.cwd(), 'src/i18n/messages');
const read = (name: string): Record<string, string> => JSON.parse(readFileSync(join(dir, name), 'utf8')) as Record<string, string>;
const en = read('en.json');
const untranslated = new Set<string>((() => {
  try {
    return Object.keys(read('untranslated.json'));
  } catch {
    return [];
  }
})());
const hidden = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f-\\u009f\\u061c\\u200b\\u200e\\u200f\\u202a-\\u202e\\u2060\\u2066-\\u2069\\ufeff]', 'u');

describe('message format', () => {
  it('fills placeholders and numbers', () => {
    expect(format('en', 'Hello {name}, {n, number} new', { name: 'Ada', n: 12345 })).toBe('Hello Ada, 12,345 new');
  });
  it('chooses plural forms by language', () => {
    const m = '{n, plural, =0 {none} one {# file} other {# files}}';
    expect(format('en', m, { n: 0 })).toBe('none');
    expect(format('en', m, { n: 1 })).toBe('1 file');
    expect(format('en', m, { n: 2 })).toBe('2 files');
    const ru = '{n, plural, one {# файл} few {# файла} many {# файлов} other {# файла}}';
    expect(format('ru', ru, { n: 21 })).toBe('21 файл');
    expect(format('ru', ru, { n: 3 })).toBe('3 файла');
    expect(format('ru', ru, { n: 11 })).toBe('11 файлов');
  });
  it('nests placeholders in plural cases and quotes braces', () => {
    expect(format('en', "{n, plural, one {{who} sent # file} other {{who} sent # files}} '{raw}'", { n: 2, who: 'Ann' })).toBe('Ann sent 2 files {raw}');
  });
  it('refuses malformed messages', () => {
    expect(() => format('en', 'Hello {name', { name: 'x' })).toThrow();
    expect(() => format('en', 'Hello {name}', {})).toThrow();
    expect(() => format('en', '{n, plural, one {x}}', { n: 1 })).toThrow();
  });
  it('lists arguments, plurals and tags', () => {
    const m = 'Read <link>{what}</link>: {n, plural, one {# line} other {# lines}}';
    expect(argumentsOf(m)).toEqual(['n', 'what']);
    expect(pluralsOf(m)).toEqual([{ argument: 'n', selectors: ['one', 'other'] }]);
    expect(tagsOf(m)).toEqual(['link']);
  });
});

describe('language choice', () => {
  it('matches the browser list to our languages', () => {
    expect(matchLocale(['de-AT', 'en'])).toBe('de');
    expect(matchLocale(['pt-PT'])).toBe('pt-BR');
    expect(matchLocale(['zh-TW'])).toBe('zh-Hans');
    expect(matchLocale(['ru', 'fr-CA'])).toBe('fr');
    expect(matchLocale(['ru'])).toBe('en');
    expect(matchLocale([])).toBe('en');
  });
  it('has ten languages with a right-to-left Arabic', () => {
    expect(LOCALES).toHaveLength(10);
    expect(LOCALES.find((locale) => locale.code === 'ar')?.dir).toBe('rtl');
  });
});

describe('the source catalogue', () => {
  it('parses, with a plural for every count', () => {
    for (const [key, message] of Object.entries(en)) {
      const params = Object.fromEntries(argumentsOf(message).map((name) => [name, 5]));
      expect(() => format('en', message, params), key).not.toThrow();
      for (const plural of pluralsOf(message)) expect(plural.selectors, key).toContain('other');
    }
  });
});

describe.each(LOCALES.filter((locale) => locale.code !== 'en'))('catalogue $code', ({ code, intl }) => {
  const messages = ((): Record<string, string> => {
    try {
      return read(`${code}.json`);
    } catch {
      return {};
    }
  })();
  it('has exactly the keys of English', () => {
    expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
  });
  it('keeps arguments, plurals and tags of English and has every plural form of the language', () => {
    const need = new Intl.PluralRules(intl).resolvedOptions().pluralCategories;
    for (const [key, source] of Object.entries(en)) {
      const message = messages[key];
      if (message === undefined) continue;
      expect(argumentsOf(message), key).toEqual(argumentsOf(source));
      expect(tagsOf(message), key).toEqual(tagsOf(source));
      const params = Object.fromEntries(argumentsOf(message).map((name) => [name, 5]));
      expect(() => format(intl, message, params), key).not.toThrow();
      expect(hidden.test(message), `${key} holds a hidden character`).toBe(false);
      const sourcePlurals = pluralsOf(source);
      const plurals = pluralsOf(message);
      expect(plurals.map((p) => p.argument), key).toEqual(sourcePlurals.map((p) => p.argument));
      for (const plural of plurals) for (const category of need) expect(plural.selectors, `${key}: ${category}`).toContain(category);
    }
  });
  it('translates every message (or lists it as untranslated on purpose)', () => {
    const same = Object.entries(messages).filter(([key, message]) => message === en[key] && !untranslated.has(key));
    expect(same.map(([key]) => key)).toEqual([]);
  });
});

/** Japanese and Chinese are written without spaces between words: a line break needs none before it there, and one would show as a gap. */
const unspaced = new Set<string>(['ja', 'zh-Hans']);

describe('a line break written into a message', () => {
  it.each(LOCALES.map((locale) => locale.code))('has a space before it in a language written with spaces, and none in one that is not (%s)', (code) => {
    // a screen that does not draw the break (the wide layout for a phone's break, a short frame for the lead of the code screen:
    // docs/specs/app-frame.md, FRAME-FIT-02) must not run the words on its two sides together
    const broken = Object.entries(read(`${code}.json`)).filter(([, message]) => message.includes('<br>'));
    expect(broken.length).toBeGreaterThan(0);
    for (const [key, message] of broken) {
      const before = message.split('<br></br>').slice(0, -1);
      expect(before.length, `${code}, ${key}: the break is written <br></br>`).toBeGreaterThan(0);
      for (const words of before) expect(/\s$/u.test(words), `${code}, ${key}`).toBe(!unspaced.has(code));
    }
  });
});
