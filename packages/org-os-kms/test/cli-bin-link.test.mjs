// L4: an installed command is run through a link (npm's node_modules/.bin/org-os-kms → src/cli.mjs). The command must run
// when called by that link, not only by its own path: before, its run guard compared the link's path with its own, found
// them different, and did nothing, exiting 0 (found by the library's install rehearsal, 19 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));

test('the command runs when called through a link to it, as an installed bin is', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kms-bin-link-'));
  try {
    const link = join(dir, 'org-os-kms');
    symlinkSync(CLI, link);
    const lib = join(dir, 'lib');
    const made = spawnSync(process.execPath, [link, 'init', '--dir', lib, '--name', 'a-library'], { encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    assert.ok(existsSync(join(lib, 'kms.yaml')), `init through the link made no library (stdout: ${JSON.stringify(made.stdout.slice(0, 200))})`);
    const checked = spawnSync(process.execPath, [link, 'validate', '--dir', lib], { encoding: 'utf8' });
    // validate answers, to stdout or stderr (on a library with no plane it refuses, as from its own path): it ran.
    assert.notEqual((checked.stdout + checked.stderr).trim(), '', 'validate through the link said nothing');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
