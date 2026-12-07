import { defineConfig } from 'eslint/config';
import globals from 'globals';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

// Native functions whose last bits differ between JS engines. The simulation must give the same
// bits on the server (V8) and in every client (V8, JavaScriptCore, SpiderMonkey); use detmath.
const NONDETERMINISTIC_MATH = [
  'exp', 'expm1', 'log', 'log1p', 'log2', 'log10', 'pow', 'cbrt', 'hypot',
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'random',
].map((property) => ({
  object: 'Math',
  property,
  message: 'Not bit-identical across JS engines. Use the function from src/shared/sim/detmath.ts.',
}));

export default defineConfig([
  {
    ignores: ['**/node_modules/**', '**/dist/**', 'eslint.config.js', '*.config.ts'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2023 },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/server/**/*.ts'],
    languageOptions: {
      globals: globals.node,
      parserOptions: { project: ['./tools/tsconfig.server.json'], tsconfigRootDir: import.meta.dirname },
    },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    files: ['src/shared/**/*.ts'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { project: ['./tools/tsconfig.shared.json'], tsconfigRootDir: import.meta.dirname },
    },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    files: ['src/client/**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { project: ['./tools/tsconfig.client.json'], tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    // The simulation is replayed on the server to score attempts: it must be pure and deterministic.
    files: ['src/shared/sim/**/*.ts'],
    ignores: ['src/shared/sim/**/*.test.ts'],
    rules: {
      'no-restricted-properties': ['error', ...NONDETERMINISTIC_MATH],
      'no-restricted-globals': [
        'error',
        ...['Date', 'performance', 'crypto', 'window', 'document', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'fetch', 'localStorage'].map(
          (name) => ({ name, message: 'The simulation must not read clocks, randomness or the environment.' })
        ),
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "BinaryExpression[operator='**']", message: '** is Math.pow: not deterministic. Multiply or use detmath.pow.' },
        { selector: "AssignmentExpression[operator='**=']", message: '**= is Math.pow: not deterministic.' },
      ],
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['three', 'react', 'react-*', '@devvit/*', 'hono', 'hono/*', 'node:*'], message: 'The simulation is a pure module.' }] },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.node },
  },
]);
