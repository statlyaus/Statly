// eslint.config.js
import js from '@eslint/js';
import globals from 'globals';

import parser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

import reactPlugin from 'eslint-plugin-react';
import reactHooksPlugin from 'eslint-plugin-react-hooks';
import a11yPlugin from 'eslint-plugin-jsx-a11y';
import nextPlugin from '@next/eslint-plugin-next';

import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const advisoryLint = process.env.STATLY_LINT_ADVISORY === '1';
const advisoryLintSeverity = advisoryLint ? 'warn' : 'off';

/** @type {import('eslint').Linter.FlatConfig[]} */
export default [
  {
    linterOptions: {
      reportUnusedDisableDirectives: advisoryLintSeverity,
    },
  },

  // 1) Ignore independently linted packages, junk, and build outputs
  {
    ignores: [
      'etl/**',
      'mobile/**',
      '**/node_modules/**',
      '**/dist/**',
      '.next/**',
      '**/.next/**',
      '.turbo/**',
      '**/.turbo/**',
      '.netlify/**',
      '**/.netlify/**',
      '.vercel/**',
      '**/.vercel/**',
      '.firebase/**',
      '**/.firebase/**',
      '.firebase-data/**',
      '**/.firebase-data/**',
      '.codex/**',
      '**/.codex/**',
      '.superpowers/**',
      '**/.superpowers/**',
      '.vibe/**',
      '**/.vibe/**',
      '**/build/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/public/**',
      '**/out/**',
      '**/Statly.worktrees/**',
      // Agent worktrees and skills; CI never has this folder, local runs OOM walking it.
      '.claude/**',
      '**/firebase-export-*/**',
      '**/graphify-out/**',
      '**/tmp/**',
      // local config/meta files
      'tailwind.config.*',
      'next.config.*',
      'postcss.config.*',
      'index.tsx',
    ],
  },

  // 2) Base pass (no type info) — fast, runs on everything
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    languageOptions: {
      parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      react: reactPlugin,
      'react-hooks': reactHooksPlugin,
      'jsx-a11y': a11yPlugin,
      '@next/next': nextPlugin,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactPlugin.configs.recommended.rules,
      ...a11yPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,

      'react/react-in-jsx-scope': 'off',
      '@next/next/no-html-link-for-pages': 'off',
      '@next/next/no-img-element': advisoryLintSeverity,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',

      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/components/ui',
              message: 'Import the required UI module directly to preserve route-level bundling.',
            },
            {
              name: '@/components/navigation',
              message:
                'Import the required navigation module directly to preserve route-level bundling.',
            },
          ],
        },
      ],

      // Accessibility
      'jsx-a11y/scope': 'error',
    },
  },

  // TypeScript handles symbols through the TypeScript-aware rules below.
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
    },
  },

  // 3) Stricter pass (only for src); type-aware when advisory rules are on
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.{test,spec}.{ts,tsx}', 'src/**/__tests__/**/*.{ts,tsx}'],
    languageOptions: {
      parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
        // Only advisory rules read types, and loading them takes most of a lint run.
        ...(advisoryLint && { project: './tsconfig.json', tsconfigRootDir: __dirname }),
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      'jsx-a11y': a11yPlugin,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      ...a11yPlugin.configs.recommended.rules,

      'react/prop-types': 'off',
      'no-undef': 'off',

      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': advisoryLintSeverity,
      '@typescript-eslint/explicit-module-boundary-types': advisoryLintSeverity,
      '@typescript-eslint/no-floating-promises': [advisoryLintSeverity, { ignoreVoid: true }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-misused-promises': [
        advisoryLintSeverity,
        { checksVoidReturn: { attributes: false } },
      ],

      // Accessibility
      'jsx-a11y/scope': 'error',
    },
  },

  // 3b) Tests (Vitest)
  {
    files: ['**/*.{test,spec}.{ts,tsx,js,jsx}', '**/__tests__/**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.vitest,
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },

  // 3c) Chrome Extension (Manifest V3 browser + WebExtension scripts)
  {
    files: ['extension/**/*.{js,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.webextensions,
      },
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
];
