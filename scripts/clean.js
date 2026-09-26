// Wipes the dist/ output directory before each build so stale artifacts don't accumulate.
// Extracted from an inline `node -e` one-liner to be readable and debuggable.
import { rmSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';

rmSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'dist'), {
    recursive: true,
    force: true,
});
