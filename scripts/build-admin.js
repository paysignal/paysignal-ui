// Builds the admin page's bundle (Lit inlined: the page stands alone) and assembles dist/admin/: the
// JS, Relayout's CSS from the @relayoutui/relayout release pinned in package.json, the PaySignal
// favicon copied from its own repo (neither kept here by hand), and the hand-written stylesheet and
// page. Then copies the folder into the sibling paysignal-dotnet
// repo, which embeds and serves it, with a stamp naming the commit here it was built from. That copy
// is a frozen artifact: a change here does nothing until this script runs again and the refreshed
// copy is committed there.
//
//   node scripts/build-admin.js           build, then copy into paysignal-dotnet and stamp the copy
//   node scripts/build-admin.js --check   build, then fail when paysignal-dotnet's copy differs from it
import { rollup } from 'rollup';
import resolve from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, extname, join } from 'node:path';
import { differences, filesIn, sourceCommit, writeStamp } from './frozen-copy.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const outDir = join(root, 'dist', 'admin');
const assetsDir = join(outDir, 'assets');
const dotnetTarget = join(root, '..', 'paysignal-dotnet', 'src', 'PaySignal', 'Admin', 'wwwroot');
const check = process.argv.includes('--check');

// The files git stores as text. Git keeps them with LF line endings (.gitattributes), so the build
// writes them that way too, and the copy committed in paysignal-dotnet is byte for byte the build.
const TEXT_EXTENSIONS = new Set(['.css', '.html', '.js', '.map']);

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

// ── Relayout ───────────────────────────────────────────────────────────────────────────────────────
// From the installed release rather than a local build, whose banner has no version: every machine
// copies the same bytes, and moving to a newer Relayout is a version bump in package.json.
copyFileSync(createRequire(import.meta.url).resolve('@relayoutui/relayout/relayout.css'), join(assetsDir, 'relayout.css'));

// ── Copied from a sibling repo ─────────────────────────────────────────────────────────────────────
// paysignal-ui sits at paysignal/repos/paysignal-ui, so three levels up is the folder holding
// codesense.
const siblings = join(root, '..', '..', '..');
copyFileSync(join(siblings, 'codesense', 'logos', 'dist', 'paysignal-favicon.ico'), join(assetsDir, 'paysignal-favicon.ico'));

// ── Hand-written ───────────────────────────────────────────────────────────────────────────────────
copyFileSync(join(here, 'admin-assets', 'admin.css'), join(assetsDir, 'admin.css'));
copyFileSync(join(here, 'admin-assets', 'index.html'), join(outDir, 'index.html'));

// ── Line endings ───────────────────────────────────────────────────────────────────────────────────
// tslib's licence header, which the bundle inlines, comes with CRLF.
for (const path of filesIn(outDir).filter(path => TEXT_EXTENSIONS.has(extname(path))))
{
    const file = join(outDir, path);
    const text = readFileSync(file, 'utf8');
    if (text.includes('\r\n')) writeFileSync(file, text.replaceAll('\r\n', '\n'));
}

console.log(`Built dist/admin (@paysignal/ui ${pkg.version})`);

if (check)
{
    // ── Compare with paysignal-dotnet's copy ───────────────────────────────────────────────────────
    const differ = differences(outDir, dotnetTarget);
    if (differ.length)
    {
        console.error(`paysignal-dotnet's admin bundle differs from this build (${differ.join(', ')}). `
            + 'Run npm run build:admin here and commit the refreshed copy there.');
        process.exitCode = 1;
    }
    else
    {
        console.log(`paysignal-dotnet's admin bundle matches this build (${filesIn(outDir).length} files).`);
    }
}
else
{
    // ── Copy into paysignal-dotnet ─────────────────────────────────────────────────────────────────
    rmSync(dotnetTarget, { recursive: true, force: true });
    mkdirSync(dotnetTarget, { recursive: true });
    cpSync(outDir, dotnetTarget, { recursive: true });
    writeStamp(dotnetTarget, {
        source: 'paysignal/paysignal-ui dist/admin, built by npm run build:admin',
        commit: sourceCommit(root),
    });

    console.log(`Copied dist/admin -> ${dotnetTarget}; commit the copy in paysignal-dotnet.`);
}
