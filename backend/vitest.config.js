import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    sequence: {
      sequential: true, // Run test files sequentially to avoid DB locks
    },
    include: ['tests/**/*.test.js'],
    environment: 'node',
  },
});