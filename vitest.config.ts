import { defineConfig } from 'vitest/config';

// Everything except the components, which need a real browser: see web-test-runner.config.js.
export default defineConfig({
    test: {
        environment: 'jsdom',
        include: ['src/**/*.test.ts'],
        exclude: ['src/components/**', 'node_modules/**'],
        globals: false,
    },
});
