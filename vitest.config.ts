import { defineConfig } from 'vitest/config';

// Everything except the elements (the components and the admin pages), which need a real browser: see
// web-test-runner.config.js.
export default defineConfig({
    test: {
        environment: 'jsdom',
        include: ['src/**/*.test.ts'],
        exclude: ['src/components/**', 'src/admin/*-page.test.ts', 'node_modules/**'],
        globals: false,
    },
});
