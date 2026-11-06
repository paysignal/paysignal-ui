// A frozen copy is a folder kept in one repo but made from another: paysignal-dotnet keeps the admin bundle
// built here. It carries a stamp, frozen-copy.json, naming its source, the commit here it was built from, and a
// hash of its content. paysignal-dotnet's tests check the copy against the hash, so a copy edited by hand fails
// there; `npm run build:admin -- --check` compares it with a fresh build, so a stale one fails here.
//
// paysignal/paysignal's scripts/frozen-copy.mjs stamps the recorded fixtures with the same code: keep the two in
// step, and with FrozenCopy.cs in paysignal-dotnet's tests, which reads them.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** The stamp's file name, in the copy's own folder. It is not part of what it describes. */
export const STAMP = 'frozen-copy.json';

// Files the operating system leaves in a folder opened in its file browser. Git ignores them, so they are never
// part of a copy.
const SYSTEM_FILES = new Set(['.DS_Store', 'Thumbs.db']);

/**
 * Every file in a copy but its stamp and the system's own files, as `/`-separated paths relative to the folder,
 * in code-unit order.
 *
 * @param {string} folder
 * @returns {string[]}
 */
export function filesIn(folder)
{
    return readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile() && !SYSTEM_FILES.has(entry.name))
        .map(entry => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
        .filter(path => path !== STAMP)
        .sort();
}

/**
 * The hash of a copy's content: the SHA-256 of one line per file, `<SHA-256 of its bytes>  <path>`, the format
 * `sha256sum` prints, in the order of {@link filesIn}.
 *
 * @param {string} folder
 * @returns {string} lowercase hex
 */
export function contentHash(folder)
{
    const lines = filesIn(folder).map(path => `${sha256(readFileSync(join(folder, path)))}  ${path}\n`).join('');
    return sha256(Buffer.from(lines, 'utf8'));
}

/**
 * The commit a copy is made from: the source clone's HEAD, with `-dirty` after it when the clone has changes not
 * committed, untracked files included, since the build can take in any of them. paysignal-dotnet's CI refuses a
 * dirty one, since that copy came from no commit.
 *
 * @param {string} clone The source repo's folder.
 * @returns {string}
 */
export function sourceCommit(clone)
{
    const git = args => execFileSync('git', ['-C', clone, ...args], { encoding: 'utf8' }).trim();
    const head = git(['rev-parse', 'HEAD']);
    return git(['status', '--porcelain']) ? `${head}-dirty` : head;
}

/**
 * Writes a copy's stamp.
 *
 * @param {string} folder The copy.
 * @param {{ source: string, commit: string }} origin Where it was made from, for a person to read, and which commit.
 */
export function writeStamp(folder, { source, commit })
{
    const stamp = { source, commit, sha256: contentHash(folder) };
    writeFileSync(join(folder, STAMP), `${JSON.stringify(stamp, null, 4)}\n`);
}

/**
 * The files that differ between a source and its copy, stamps aside: missing from either, or not the same bytes.
 *
 * @param {string} source
 * @param {string} copy
 * @returns {string[]}
 */
export function differences(source, copy)
{
    const ours = filesIn(source);
    const theirs = filesIn(copy);
    return [...new Set([...ours, ...theirs])].sort().filter(path =>
        !ours.includes(path) || !theirs.includes(path)
        || !readFileSync(join(source, path)).equals(readFileSync(join(copy, path))));
}

function sha256(bytes)
{
    return createHash('sha256').update(bytes).digest('hex');
}
