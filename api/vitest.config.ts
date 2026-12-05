import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['test/global-setup.mts'],
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 120000,
    fileParallelism: false,
    env: { NODE_ENV: 'test', JWT_SECRET: 'test-secret' },
  },
});
