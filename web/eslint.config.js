// SPDX-License-Identifier: AGPL-3.0-only
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

// Cryptography lives in src/crypto/ and nowhere else (ADR 0004): the rest of the app imports `@/crypto` only, and does not
// reach for Web Crypto, the CSPRNG or a crypto library itself.
const OUTSIDE_PRIMITIVES = [
  { object: 'crypto', property: 'subtle', message: 'Use @/crypto; Web Crypto is called only inside web/src/crypto/ (ADR 0004).' },
  { object: 'crypto', property: 'getRandomValues', message: 'Use randomBytes from @/crypto (ADR 0004).' },
  { object: 'globalThis', property: 'crypto', message: 'Use @/crypto; Web Crypto is called only inside web/src/crypto/ (ADR 0004).' },
  { object: 'window', property: 'crypto', message: 'Use @/crypto; Web Crypto is called only inside web/src/crypto/ (ADR 0004).' },
  { object: 'self', property: 'crypto', message: 'Use @/crypto; Web Crypto is called only inside web/src/crypto/ (ADR 0004).' },
];
const NO_MATH_RANDOM = { object: 'Math', property: 'random', message: 'Math.random is not for anything secret: use randomBytes, randomId or randomConnectCode from @/crypto (ADR 0004).' };

export default tseslint.config(
  { ignores: ['dist/**', 'dist-demo/**', 'coverage/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
    },
  },
  { files: ['*.ts', '*.js', 'test/**', 'e2e/**'], ...tseslint.configs.disableTypeChecked },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/crypto/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'node:crypto', message: 'Crypto libraries are imported only inside web/src/crypto/ (ADR 0004).' }, { name: 'crypto', message: 'Crypto libraries are imported only inside web/src/crypto/ (ADR 0004).' }],
          patterns: [
            { group: ['@noble/*'], message: 'Crypto libraries are imported only inside web/src/crypto/ (ADR 0004).' },
            { group: ['@/crypto/*', '**/crypto/*'], message: 'Import from @/crypto, its one public entry (ADR 0004).' },
          ],
        },
      ],
      'no-restricted-globals': ['error', { name: 'crypto', message: 'Use @/crypto; Web Crypto is called only inside web/src/crypto/ (ADR 0004).' }],
      'no-restricted-properties': ['error', ...OUTSIDE_PRIMITIVES, NO_MATH_RANDOM],
    },
  },
  {
    // Not secrets: animation, retry jitter, a demo's made-up device names.
    files: ['src/hooks/useFlies.ts', 'src/components/EmojiReels.tsx', 'src/components/DecryptText.tsx', 'src/api/sse.ts'],
    rules: { 'no-restricted-properties': ['error', ...OUTSIDE_PRIMITIVES] },
  },
  {
    files: ['src/crypto/**/*.ts'],
    rules: { 'no-restricted-properties': ['error', NO_MATH_RANDOM] },
  },
);
