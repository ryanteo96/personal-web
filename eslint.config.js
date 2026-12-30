import js from '@eslint/js';
import astro from 'eslint-plugin-astro';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    '**/.astro/',
    '.claude/',
    '.lighthouseci/',
    '.wrangler/',
    'dist/',
    'dist-filled/',
    'playwright-report/',
    'prototype/',
    'test-results/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  astro.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  // Tests reach into `window` for values they planted there.
  { files: ['tests/**'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
  // The page curl draws the next page before it loads, so only styles the layout imports are there.
  // The 404 page never curls.
  {
    files: ['src/pages/**/*.astro'],
    ignores: ['src/pages/404.astro'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['*.css'], message: 'Import page styles in the layout.' }] },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXElement[openingElement.name.name='style']",
          message: 'Put page styles in src/styles and import them in the layout.',
        },
      ],
    },
  },
  // TypeScript already reports undefined names, and no-undef misses ambient types.
  { files: ['**/*.{ts,astro}', '**/*.astro/*.ts'], rules: { 'no-undef': 'off' } },
);
