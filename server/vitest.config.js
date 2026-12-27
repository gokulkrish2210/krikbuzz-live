import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false, // tests share one database
    testTimeout: 30000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      // Tests WIPE this database. Never point it at production.
      DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgresql://postgres@localhost:5433/krik_test',
      JWT_SECRET: 'test-only-secret-that-is-at-least-32-characters',
      BCRYPT_ROUNDS: '4',
      AUTH_RATE_LIMIT: '10000',
      OVERS_PER_INNINGS: '2',
      BREAK_TICKS: '1',
      AI_PROVIDER: 'none',
    },
  },
});
