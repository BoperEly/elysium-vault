import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', '**/node_modules/**', 'out/**', 'cache/**', '**/.wrangler/**', '.tools/**', '.codex/**', 'playwright-report/**', 'test-results/**'] },
  ...tseslint.configs.recommended,
];
