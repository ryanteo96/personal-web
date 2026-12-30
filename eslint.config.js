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
  // TypeScript already reports undefined names, and no-undef misses ambient types.
  { files: ['**/*.{ts,astro}', '**/*.astro/*.ts'], rules: { 'no-undef': 'off' } },
);
