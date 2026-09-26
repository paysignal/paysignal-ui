import resolve from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';

// Lit is a peer dependency: the npm build never bundles it. A function covers sub-path imports
// such as lit/decorators.js that a plain string array would miss.
const esmExternal = (id) =>
    /^(lit|@lit|tslib)/.test(id);

/** @type {import('rollup').RollupOptions[]} */
export default [
    // ESM build (npm)
    {
        input: 'src/index.ts',
        external: esmExternal,
        output: {
            dir: 'dist/esm',
            format: 'esm',
            sourcemap: true,
            preserveModules: true,
        },
        plugins: [
            resolve(),
            typescript({ tsconfig: './tsconfig.json', declaration: true, declarationDir: 'dist/esm' }),
        ],
    },
    // Browser build for pages with no build step, such as the checkout page: one script that
    // carries Lit and registers both elements.
    {
        input: 'src/browser.ts',
        output: {
            file: 'dist/browser/paysignal-ui.js',
            format: 'iife',
            // Unminified and one file: copied beside a page as it is, where a map would not follow.
            sourcemap: false,
        },
        plugins: [
            resolve(),
            typescript({ tsconfig: './tsconfig.json', declaration: false, declarationMap: false }),
        ],
    },
];
