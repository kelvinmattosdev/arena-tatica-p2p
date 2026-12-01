import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', 'artifacts/**', 'playwright-report/**'] },
  ...tseslint.configs.recommended,
];
