import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactPlugin from 'eslint-plugin-react';
import reactHooksPlugin from 'eslint-plugin-react-hooks';
import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

const firebaseRulesRecommended = firebaseRulesPlugin.configs['flat/recommended'];
const firebaseRulesConfigs = Array.isArray(firebaseRulesRecommended)
  ? firebaseRulesRecommended
  : [firebaseRulesRecommended];

export default [
  {
    ignores: [
      'dist/**/*',
      'dev-dist/**/*',
      'api/_server.mjs',
      'node_modules/**/*',
      '.aistudio/**/*',
      '.private-vault/**/*',
      '.local-pgdata/**/*',
    ],
  },
  ...firebaseRulesConfigs,
  {
    files: ['src/**/*.{ts,tsx}', 'server.ts', 'firestore.rules.test.ts'],
    ...js.configs.recommended,
  },
  ...tseslint.configs.recommended.map((cfg) => ({
    ...cfg,
    files: cfg.files || ['src/**/*.{ts,tsx}', 'server.ts', 'firestore.rules.test.ts'],
  })),
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      react: reactPlugin,
      'react-hooks': reactHooksPlugin,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
    rules: {
      ...reactHooksPlugin.configs.recommended.rules,
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react/jsx-key': 'error',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    files: ['src/server/**/*.{ts,tsx}', 'src/db/**/*.ts', 'server.ts', 'firestore.rules.test.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
];
