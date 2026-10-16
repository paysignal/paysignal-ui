// Builds the admin page's bundle (Lit inlined: the page stands alone) and assembles dist/admin/: the
// JS, relayout's CSS and the PaySignal favicon (copied from their own repos, not kept here by hand),
// the hand-written stylesheet and page, and a version stamp. Then copies the folder into the sibling
// paysignal-dotnet repo, which embeds and serves it. That copy is a frozen artifact: a change here
// does nothing until this script runs again and the refreshed copy is committed there.
import { rollup } from 'rollup';
import resolve from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync, cpSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const outDir = join(root, 'dist', 'admin');
const assetsDir = join(outDir, 'assets');

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

rmSync(outDir, { recursive: true, force: true });
mkdirSync(assetsDir, { recursive: true });

// ── JS bundle ──────────────────────────────────────────────────────────────────────────────────────
const bundle = await rollup({
    input: join(root, 'src', 'admin', 'index.ts'),
    plugins: [
        resolve(),
        typescript({ tsconfig: join(root, 'tsconfig.json'), declaration: false, declarationMap: false }),
    ],
});
await bundle.write({
    file: join(assetsDir, 'admin.js'),
    format: 'iife',
    name: 'PaySignalAdmin',
    sourcemap: true,
});
await bundle.close();

// ── Copied from sibling repos ──────────────────────────────────────────────────────────────────────
// paysignal-ui sits at paysignal/repos/paysignal-ui, so three levels up is the folder holding
// relayout and codesense.
const siblings = join(root, '..', '..', '..');
copyFileSync(join(siblings, 'relayout', 'repos', 'relayout', 'dist', 'css', 'relayout.css'), join(assetsDir, 'relayout.css'));
copyFileSync(join(siblings, 'codesense', 'logos', 'dist', 'paysignal-favicon.ico'), join(assetsDir, 'paysignal-favicon.ico'));

// ── Hand-written ───────────────────────────────────────────────────────────────────────────────────
copyFileSync(join(here, 'admin-assets', 'admin.css'), join(assetsDir, 'admin.css'));
copyFileSync(join(here, 'admin-assets', 'index.html'), join(outDir, 'index.html'));

// ── Version stamp ──────────────────────────────────────────────────────────────────────────────────
// Which build of this package the embedded copy came from, for anyone checking it is not stale.
writeFileSync(join(outDir, 'version.txt'), `${pkg.version}\n`);

console.log(`Built dist/admin (@paysignal/ui ${pkg.version})`);

// ── Copy into paysignal-dotnet ─────────────────────────────────────────────────────────────────────
const dotnetTarget = join(root, '..', 'paysignal-dotnet', 'src', 'PaySignal', 'Admin', 'wwwroot');
rmSync(dotnetTarget, { recursive: true, force: true });
mkdirSync(dotnetTarget, { recursive: true });
cpSync(outDir, dotnetTarget, { recursive: true });

console.log(`Copied dist/admin -> ${dotnetTarget}`);
