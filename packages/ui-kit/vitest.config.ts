import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // This package has its own lockfile; the shared cache is cleared whenever the lockfile differs.
    fsModuleCachePath: './node_modules/.vitest-cache',
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'tests/**/*.{test,spec}.{ts,tsx}'],
    passWithNoTests: true,
    testTimeout: 10000,
  },
});
