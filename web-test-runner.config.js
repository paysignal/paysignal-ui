import { esbuildPlugin } from '@web/dev-server-esbuild';
import { playwrightLauncher } from '@web/test-runner-playwright';

export default {
    // The elements: the components, and the admin area's pages.
    files: ['src/components/**/*.test.ts', 'src/admin/*-page.test.ts'],
    nodeResolve: true,
    // The tests and the components they import are TypeScript, and the browser cannot load that.
    // The decorator settings must match tsconfig.json: Lit's @customElement is a legacy decorator,
    // and useDefineForClassFields would overwrite accessor state on construction.
    plugins: [
        esbuildPlugin({
            ts: true,
            target: 'es2020',
            tsconfig: 'tsconfig.json',
        }),
    ],
    browsers: [playwrightLauncher({ product: 'chromium' })],
};
