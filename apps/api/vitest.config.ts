import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: 'test/global-setup.ts',
    // Files share one database and stay independent because each test creates its own rows.
    // The container user cannot write to node_modules.
    fsModuleCache: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
