import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['tests/**/*.test.{ts,tsx}', 'apps/web/src/**/*.test.tsx'] } });
