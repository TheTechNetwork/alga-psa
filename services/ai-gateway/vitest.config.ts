import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // This package has its own lockfile; the shared cache is cleared whenever the lockfile differs.
    fsModuleCachePath: './node_modules/.vitest-cache',
    environment: 'node',
    include: ['src/test/**/*.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
});
