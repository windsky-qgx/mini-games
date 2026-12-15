import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    cssCodeSplit: false,
  },
  preview: {
    // 允许通过临时公网隧道（localhost.run 的 *.lhr.life 子域）访问 `vite preview`
    allowedHosts: ['.lhr.life'],
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts'],
      reporter: ['text'],
    },
  },
});
