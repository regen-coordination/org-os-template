// tests/instance-doctor/run-sync.test.mjs
//
// B9 — failure containment. The rule the masterplan sets is that no stage may
// leave the instance half-migrated: the first failure stops forward motion,
// every later stage is recorded as skipped, and the receipt names the stage
// that stopped it. These tests drive runSync() with an injected io bag so the
// ordering and containment can be asserted without a network.
//
// The end of the file drives the genuinely local stages against real temporary
// git repositories. The npm-dependent stages stay injected: proving those
// end-to-end is WS-H acceptance against real instances, not a unit test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdirSync, writeFileSync, rmSync, copyFileSync, readdirSync, symlinkSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runSync, porcelainPath, foreignDirtyEntries, captureWorkingTree } from '../../packages/instance-doctor/src/run-sync.mjs';
import { realIo } from '../../packages/instance-doctor/src/io.mjs';
import { STAGE_IDS } from '../../packages/instance-doctor/src/sync.mjs';
import { makeInstance, git } from '../helpers/instance-fixtures.mjs';
import { ORG_ROOT, nodeModulesDir } from '../helpers/repo-paths.mjs';
import { standardsVendorSet, diskSource } from '../../scripts/lib/standards-vendor.mjs';

// Without a network, as the header says: every git this file starts (the fixtures' and the real runner's) may use
// local paths only, so a stage pointed at github.com fails here instead of fetching the public framework quietly.
// node --test runs each file in its own process, so this reaches no other file.
process.env.GIT_ALLOW_PROTOCOL = 'file';

const OK = { ok: true, out: '' };

const CANONICAL_FED_RAW =
  'metadata:\n  framework_version: "3.0"\n  last_sync_commit: null\n' +
  'upstream:\n  - url: "https://github.com/regen-coordination/org-os-template.git"\n';

/** Only the commits made by the inject-machinery stage. */
const machineryCommits = (io) =>
  io.calls.filter(([k, , c]) => k === 'git' && c.startsWith('commit') && c.includes('install framework sync machinery'));


function fakeSnapshot(patch = {}) {
  return {
    dir: '/tmp/instance',
    name: 'ReFi Mediterranean',
    federation: { metadata: { framework_version: '3.0' }, upstream: [] },
    federationRaw: 'metadata:\n  framework_version: "3.0"\n  last_sync_commit: null\n',
    packageJson: { name: 'refi-med-os', version: '0.1.0' },
    packageJsonRaw: '{"name":"refi-med-os","version":"0.1.0"}',
    versionMd: null,
    git: { isRepo: true, remotes: { origin: 'https://github.com/ReFiDAO/refi-med-os.git' }, dirtyCount: 0 },
    machinery: {},
    framework: { dir: '/tmp/org-os', version: '0.5.0', headSha: 'f'.repeat(40) },
    ...patch,
  };
}

const SNAPSHOT_HEAD = 'c'.repeat(40);
const SNAPSHOT_HEAD_TREE = 'd'.repeat(40);
const SNAPSHOT_TREE = 'b'.repeat(40);
const SNAPSHOT_COMMIT = 'a'.repeat(40);
const FAKE_TEMP = '/tmp/doctor-snapshot-fake';

/**
 * Default answers for the snapshot stage's git calls (captureWorkingTree): HEAD, the throwaway-index probe,
 * read-tree, add -A, write-tree, HEAD's tree and commit-tree. A working tree that differs from HEAD, so a snapshot
 * commit is made. undefined for any other call.
 */
function snapshotGit(args, opts) {
  const index = opts?.env?.GIT_INDEX_FILE;
  if (index) {
    if (args[0] === 'rev-parse') return { ok: true, out: index }; // the --git-path index probe
    if (args[0] === 'write-tree') return { ok: true, out: SNAPSHOT_TREE };
    return OK; // read-tree, add -A
  }
  if (args[0] === 'rev-parse' && args.at(-1)?.endsWith('^{tree}')) return { ok: true, out: SNAPSHOT_HEAD_TREE };
  if (args[0] === 'rev-parse' && args.at(-1) === 'HEAD') return { ok: true, out: SNAPSHOT_HEAD };
  if (args[0] === 'commit-tree') return { ok: true, out: SNAPSHOT_COMMIT };
  return undefined;
}

/**
 * An io bag that records every call and succeeds at everything.
 *
 * `gitRespond` customises git RESULTS without replacing the recorder — a test
 * that overrode `git` wholesale used to lose the call log it was asserting on.
 * Return undefined to fall through to the defaults. Each git call is recorded
 * as ['git', dir, command, env-or-null].
 */
function fakeIo(overrides = {}) {
  const calls = [];
  const written = {};
  const { gitRespond, ...rest } = overrides;
  return {
    calls,
    written,
    git: (dir, args, opts) => {
      calls.push(['git', dir, args.join(' '), opts?.env ?? null]);
      const custom = gitRespond?.(dir, args, opts);
      if (custom !== undefined) return custom;
      const snap = snapshotGit(args, opts);
      if (snap) return snap;
      if (args[0] === 'rev-list') return { ok: true, out: 'e'.repeat(40) };
      // The realistic default: machinery was just copied in, so there IS a
      // staged diff waiting to be committed.
      if (args[0] === 'diff') return { ok: true, out: 'scripts/sync-upstream.mjs' };
      return OK;
    },
    run: (cmd, args, dir) => {
      calls.push(['run', dir, `${cmd} ${args.join(' ')}`]);
      return OK;
    },
    // Framework-side reads return content so the overlay has something to copy;
    // instance-side reads fall back to `written`, so a fresh instance sees the
    // file as absent and the overlay plans an `add`.
    readText: (p) => written[p] ?? (String(p).startsWith('/tmp/org-os/') ? 'FRAMEWORK CONTENT' : null),
    writeText: (p, contents) => {
      calls.push(['write', p, '']);
      written[p] = contents;
    },
    exists: () => true,
    tempDir: (prefix) => {
      calls.push(['tempDir', prefix, '']);
      return { ok: true, out: FAKE_TEMP };
    },
    removeDir: (p) => calls.push(['removeDir', p, '']),
    mkdirp: (p) => calls.push(['mkdirp', p, '']),
    copy: (from, to) => calls.push(['copy', from, to]),
    // The overlay stage enumerates framework-owned files. Default: one machinery
    // file under scripts/, so a clean run has something to copy and the stage is
    // exercised rather than short-circuiting on an empty framework.
    listFiles: (root, prefix) => (prefix === 'scripts/' ? ['scripts/doctor.mjs'] : []),
    reassess: () => ({ status: 'OK', summary: { blockers: 0, warnings: 1, checks: 6 } }),
    today: () => '2026-08-28',
    timestamp: () => '20260828-120000Z',
    ...rest,
  };
}

// --- porcelain parsing ---------------------------------------------------

test('porcelainPath survives the trimmed first line', () => {
  // io.git trims its output, which eats the leading space of porcelain's
  // two-character status column — but only on the FIRST line. A fixed slice(3)
  // therefore cut one character off exactly one path per run, and the doctor
  // read its own file as an operator's uncommitted work. Found in WS-H H1.
  assert.equal(porcelainPath(' M scripts/validate-structure.mjs'), 'scripts/validate-structure.mjs');
  assert.equal(porcelainPath('M scripts/validate-structure.mjs'), 'scripts/validate-structure.mjs');
  assert.equal(porcelainPath('?? scripts/doctor.mjs'), 'scripts/doctor.mjs');
  assert.equal(porcelainPath('MM data/members.yaml'), 'data/members.yaml');
  assert.equal(porcelainPath('A  data/new.yaml'), 'data/new.yaml');
});

test('porcelainPath takes the destination of a rename', () => {
  assert.equal(porcelainPath('R  docs/old.md -> docs/new.md'), 'docs/new.md');
});

test('porcelainPath unquotes paths git had to quote', () => {
  assert.equal(porcelainPath('?? "docs/a b.md"'), 'docs/a b.md');
});

test('the real refi-med-os shape, trimmed as io.git delivers it, is all doctor-owned', () => {
  const trimmed = [
    'M scripts/validate-structure.mjs',
    '?? memory/reports/sync-receipt-2026-08-28.md',
    '?? scripts/doctor.mjs',
    '?? scripts/sync-upstream.mjs',
    '?? scripts/validate-identity.mjs',
  ].join('\n');
  assert.deepEqual(foreignDirtyEntries(trimmed), []);
});

test("an operator's file is still foreign in the same listing", () => {
  const mixed = ['M scripts/validate-structure.mjs', ' M data/members.yaml'].join('\n');
  assert.deepEqual(foreignDirtyEntries(mixed), [' M data/members.yaml']);
});

// --- dry run -------------------------------------------------------------

test('--dry-run writes nothing and reports every stage as planned', () => {
  const io = fakeIo();
  const r = runSync(fakeSnapshot(), { dryRun: true }, io);
  assert.equal(r.dryRun, true);
  assert.deepEqual(
    r.stages.map((s) => s.id),
    STAGE_IDS,
  );
  assert.ok(r.stages.every((s) => s.status === 'planned'));
  assert.equal(io.calls.length, 0, `dry run must not touch anything: ${JSON.stringify(io.calls)}`);
  assert.equal(r.receiptPath, null);
});

test('--dry-run still renders the receipt text so the operator can read the plan', () => {
  const r = runSync(fakeSnapshot(), { dryRun: true }, fakeIo());
  assert.match(r.receipt, /dry run — nothing was written/);
  assert.match(r.receipt, /re-stamp the version surfaces 3\.0 → 0\.5/);
});

// --- .sync-freeze: the instance's own pin ---------------------------------

/** An io bag over an instance that carries .sync-freeze with `text`. */
function frozenIo(text) {
  const io = fakeIo();
  const read = io.readText;
  io.readText = (p) => (p === path.join('/tmp/instance', '.sync-freeze') ? text : read(p));
  return io;
}

test('a frozen instance is refused before the snapshot: no git call, no write, no receipt', () => {
  const io = frozenIo('pinned to v0.5.0 until the operator moves it\n');
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.aborted, true);
  assert.equal(r.abortStage, '.sync-freeze');
  assert.deepEqual(r.frozen, { reason: 'pinned to v0.5.0 until the operator moves it' });
  assert.equal(io.calls.length, 0, `a frozen instance must not be touched: ${JSON.stringify(io.calls)}`);
  assert.equal(r.receiptPath, null);
  assert.deepEqual(r.stages.map((s) => s.id), STAGE_IDS);
  assert.ok(r.stages.every((s) => s.status === 'skipped' && s.detail.includes('pinned to v0.5.0')));
});

test('an empty .sync-freeze still freezes, as it does for sync-upstream', () => {
  const r = runSync(fakeSnapshot(), {}, frozenIo(''));
  assert.equal(r.aborted, true);
  assert.deepEqual(r.frozen, { reason: '(no reason given)' });
});

test('--dry-run over a frozen instance names the freeze and still writes nothing', () => {
  const io = frozenIo('release QA');
  const r = runSync(fakeSnapshot(), { dryRun: true }, io);
  assert.deepEqual(r.frozen, { reason: 'release QA' });
  assert.equal(io.calls.length, 0);
});

test('no .sync-freeze, no freeze', () => {
  assert.equal(runSync(fakeSnapshot(), { dryRun: true }, fakeIo()).frozen, null);
  assert.equal(runSync(fakeSnapshot(), {}, fakeIo()).frozen, undefined);
});

// --- the happy path ------------------------------------------------------

test('a clean run executes every stage in order and writes a receipt', () => {
  const io = fakeIo();
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.aborted, false, JSON.stringify(r.stages, null, 2));
  assert.deepEqual(
    r.stages.map((s) => s.id),
    STAGE_IDS,
  );
  assert.ok(r.stages.every((s) => s.status === 'ok'));
  assert.equal(r.receiptPath, path.join('/tmp/instance', 'memory', 'reports', 'sync-receipt-2026-08-28.md'));
  assert.match(io.written[r.receiptPath], /# Sync receipt — 2026-08-28/);
});

test('the upstream remote is added when absent and rewritten when divergent', () => {
  const added = fakeIo();
  runSync(fakeSnapshot(), {}, added);
  assert.ok(
    added.calls.some(([, , cmd]) => cmd === 'remote add upstream https://github.com/regen-coordination/org-os-template.git'),
    JSON.stringify(added.calls),
  );

  const rewritten = fakeIo();
  runSync(
    fakeSnapshot({
      git: {
        isRepo: true,
        remotes: { upstream: 'https://github.com/regen-coordination/organizational-os-framework.git' },
        dirtyCount: 0,
      },
    }),
    {},
    rewritten,
  );
  assert.ok(
    rewritten.calls.some(([, , cmd]) => cmd.startsWith('remote set-url upstream https://github.com/regen-coordination/org-os-template.git')),
    JSON.stringify(rewritten.calls),
  );
});

test('a canonical upstream remote is left untouched', () => {
  const io = fakeIo();
  runSync(
    fakeSnapshot({
      git: {
        isRepo: true,
        remotes: { upstream: 'https://github.com/regen-coordination/org-os-template.git' },
        dirtyCount: 0,
      },
    }),
    {},
    io,
  );
  assert.ok(!io.calls.some(([, , cmd]) => cmd.includes('remote add') || cmd.includes('remote set-url')));
});

test('the migrate stage re-stamps the version surfaces onto the current line', () => {
  const io = fakeIo();
  const r = runSync(fakeSnapshot(), {}, io);
  const fedPath = path.join('/tmp/instance', 'federation.yaml');
  assert.match(io.written[fedPath], /framework_version: "0\.5"/);
  const migrate = r.stages.find((s) => s.id === 'migrate');
  assert.match(migrate.detail, /federation\.yaml/);
});

// The 0.6 migration is reachable only with a 0.x target: an instance's own
// package.json version (0.1.0, 1.0.0...) and its framework_version ("3.0") select
// nothing. So the stage runs the framework's runner, pointed at the instance, with
// the framework's version as the target, and only then re-stamps.
test('the migrate stage runs the framework\'s runner with --target, before the re-stamp', () => {
  const io = fakeIo();
  let restampAt = -1;
  const write = io.writeText;
  io.writeText = (p, contents) => {
    if (p.endsWith('federation.yaml') && /framework_version: "0\.5"/.test(contents) && restampAt < 0) restampAt = io.calls.length;
    write(p, contents);
  };
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.aborted, false, JSON.stringify(r.stages, null, 2));

  const migrateAt = io.calls.findIndex(([k, , c]) => k === 'run' && c.includes('migrate'));
  assert.deepEqual(io.calls[migrateAt], ['run', '/tmp/org-os', 'node /tmp/org-os/scripts/migrate.mjs /tmp/instance --target 0.5.0']);
  assert.ok(restampAt > migrateAt, `re-stamp at ${restampAt}, migrate at ${migrateAt}`);
  assert.ok(!io.calls.some(([k, , c]) => k === 'run' && c.startsWith('npm run migrate')), 'the instance\'s own npm script is not the path');
});

test('a framework checkout without the runner stops the sync before anything is re-stamped', () => {
  const io = fakeIo({ exists: (p) => !String(p).endsWith(path.join('scripts', 'migrate.mjs')) });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.abortStage, 'migrate');
  assert.match(r.stages.find((s) => s.id === 'migrate').detail, /no scripts\/migrate\.mjs/);
  const fed = io.written[path.join('/tmp/instance', 'federation.yaml')] ?? '';
  assert.doesNotMatch(fed, /framework_version: "0\.5"/);
});

test('a failed migration stops the sync before anything is re-stamped', () => {
  const io = fakeIo({
    run: (cmd, args, dir) => {
      io.calls.push(['run', dir, `${cmd} ${args.join(' ')}`]);
      return args.some((a) => String(a).endsWith('migrate.mjs')) ? { ok: false, out: 'boom' } : OK;
    },
  });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.abortStage, 'migrate');
  assert.match(r.stages.find((s) => s.id === 'migrate').detail, /migrate failed: boom/);
  const fed = io.written[path.join('/tmp/instance', 'federation.yaml')] ?? '';
  assert.doesNotMatch(fed, /framework_version: "0\.5"/);
});

test('the receipt stage stamps last_sync_commit to the framework head', () => {
  const io = fakeIo();
  runSync(fakeSnapshot(), {}, io);
  const fed = io.written[path.join('/tmp/instance', 'federation.yaml')];
  assert.match(fed, new RegExp(`last_sync_commit: "${'f'.repeat(40)}"`));
  assert.match(fed, /last_updated: "2026-08-28"/);
});

test('injected machinery is committed, or sync-upstream would refuse the tree it just dirtied', () => {
  // Found by the first real acceptance run (refi-med-os, WS-H H1): stage 4
  // writes files into the instance, and stage 5 refuses to run on a dirty
  // working tree. Without a commit here the doctor's own repair step
  // guarantees its own failure, every time.
  const io = fakeIo();
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.aborted, false, JSON.stringify(r.stages, null, 2));

  const gitCalls = io.calls.filter(([kind]) => kind === 'git').map(([, , cmd]) => cmd);
  const addIdx = gitCalls.findIndex((c) => c.startsWith('add --'));
  const commitIdx = gitCalls.findIndex((c) => c.startsWith('commit -m'));
  assert.ok(addIdx >= 0, `no stage of the machinery: ${JSON.stringify(gitCalls)}`);
  assert.ok(commitIdx > addIdx, 'the machinery must be committed after staging');

  const stage = r.stages.find((s) => s.id === 'inject-machinery');
  assert.match(stage.detail, /committed/);
});

test('the machinery commit stages explicit paths, never -A', () => {
  const io = fakeIo();
  runSync(fakeSnapshot(), {}, io);
  // Every add into the REAL index. The snapshot stage's `add -A` goes into a
  // throwaway index (GIT_INDEX_FILE) and is pinned by its own test below.
  const adds = io.calls.filter(([kind, , cmd, env]) => kind === 'git' && !env?.GIT_INDEX_FILE && /^(-c \S+ )*add\b/.test(cmd));
  assert.ok(adds.length > 0);
  for (const [, , cmd] of adds) {
    assert.ok(!/\s-A\b/.test(cmd), `sweeping add would capture unrelated operator work: ${cmd}`);
    assert.match(cmd, /^add -- /);
  }
});

test('no machinery commit is made when the copies are already byte-identical', () => {
  const io = fakeIo({
    gitRespond: (dir, args, opts) => {
      const snap = snapshotGit(args, opts);
      if (snap) return snap;
      if (args[0] === 'rev-list') return { ok: true, out: 'e'.repeat(40) };
      // An empty staged diff means the copies were byte-identical.
      if (args[0] === 'diff') return { ok: true, out: '' };
      return OK;
    },
  });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.aborted, false);
  assert.deepEqual(machineryCommits(io), []);
  assert.match(r.stages.find((s) => s.id === 'inject-machinery').detail, /already current/);
});

test('a failed machinery commit aborts rather than proceeding into a dirty sync', () => {
  const io = fakeIo({
    gitRespond: (dir, args, opts) => {
      const snap = snapshotGit(args, opts);
      if (snap) return snap;
      if (args[0] === 'rev-list') return { ok: true, out: 'e'.repeat(40) };
      if (args[0] === 'diff') return { ok: true, out: 'scripts/sync-upstream.mjs' };
      if (args[0] === 'commit') return { ok: false, out: 'nothing to commit, working tree clean' };
      return OK;
    },
  });
  // Canonical declaration, so ensure-upstream commits nothing and the failure
  // lands squarely on the machinery commit.
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.aborted, true);
  assert.equal(r.abortStage, 'inject-machinery');
});

test('the declared-upstream repair is committed, not left dirtying the tree', () => {
  // Third instance of the same class found in WS-H H1: every repair the doctor
  // performs before sync-upstream must be committed, because sync-upstream
  // refuses on a dirty tree. Machinery, then federation.yaml.
  const io = fakeIo();
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.aborted, false, JSON.stringify(r.stages, null, 2));
  const adds = io.calls.filter(([k, , c]) => k === 'git' && c.startsWith('add -- '));
  assert.ok(
    adds.some(([, , c]) => c.includes('federation.yaml')),
    `federation.yaml was never staged: ${JSON.stringify(adds)}`,
  );
  assert.match(r.stages.find((s) => s.id === 'ensure-upstream').detail, /committed/);
});

// --- containment ---------------------------------------------------------

test('a failing stage stops forward motion and every later stage is skipped', () => {
  const io = fakeIo({
    gitRespond: (dir, args, opts) => {
      const snap = snapshotGit(args, opts);
      if (snap) return snap;
      if (args[0] === 'fetch') return { ok: false, out: 'could not resolve host' };
      if (args[0] === 'rev-list') return { ok: true, out: 'e'.repeat(40) };
      return OK;
    },
  });
  const r = runSync(fakeSnapshot(), {}, io);

  assert.equal(r.aborted, true);
  assert.equal(r.abortStage, 'fetch');

  const byId = Object.fromEntries(r.stages.map((s) => [s.id, s.status]));
  assert.equal(byId.snapshot, 'ok');
  assert.equal(byId['ensure-upstream'], 'ok');
  assert.equal(byId.fetch, 'failed');
  for (const later of ['inject-machinery', 'overlay', 'migrate', 'declare-visibility', 'generate-schemas', 're-assess']) {
    assert.equal(byId[later], 'skipped', `${later} must not run after an abort`);
  }
});

test('an aborted run still writes a receipt naming the stage that stopped it', () => {
  const io = fakeIo({
    gitRespond: (dir, args, opts) => {
      const snap = snapshotGit(args, opts);
      if (snap) return snap;
      if (args[0] === 'fetch') return { ok: false, out: 'could not resolve host' };
      return OK;
    },
  });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.ok(r.receiptPath);
  const receipt = io.written[r.receiptPath];
  assert.match(receipt, /ABORTED at `fetch`/);
  assert.match(receipt, /could not resolve host/);
  assert.match(receipt, /not left half-migrated/);
});

test('an aborted run never re-stamps the version surfaces', () => {
  // B9 forbids leaving the instance half-MIGRATED. Repairing the declared
  // upstream before the abort is not a migration: it is a standalone, idempotent
  // correction that is true whether or not the sync later succeeds. What must
  // not happen is the cross-scheme version re-stamp, which only makes sense once
  // the instance has actually pulled the framework forward.
  const io = fakeIo({
    gitRespond: (dir, args, opts) => {
      const snap = snapshotGit(args, opts);
      if (snap) return snap;
      if (args[0] === 'fetch') return { ok: false, out: 'nope' };
      return OK;
    },
  });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.abortStage, 'fetch');

  const fed = io.written[path.join('/tmp/instance', 'federation.yaml')];
  if (fed !== undefined) {
    assert.match(fed, /framework_version: "3\.0"/, 'the version surface must be untouched');
    assert.ok(!fed.includes('framework_version: "0.5"'), 'no re-stamp before a successful sync');
    assert.ok(!/last_sync_commit: "[0-9a-f]{40}"/.test(fed), 'no lineage stamp before a successful sync');
  }
  assert.equal(io.written[path.join('/tmp/instance', 'VERSION.md')], undefined);
});

// --- the plan-aware dirty gate (v0.5.1) ----------------------------------
//
// Until v0.5.1 the gate refused on ANY foreign dirty entry, because stage 5 was
// `git pull --rebase`, which rewrites the whole working tree. The overlay writes
// a computed, narrow file list instead, so the honest question is no longer "is
// the tree clean?" but "does any uncommitted change intersect what this run will
// actually write?". Measured across the fleet on 2026-08-29: ~3,250 uncommitted
// files across six instances, exactly one genuine collision — and the coarse
// gate was blocking all seven unsynced instances over work the overlay would
// never touch. These tests pin BOTH directions, because narrowing a safety gate
// is only safe if the thing it still catches is pinned too.

/**
 * An io bag whose framework carries one non-machinery file under scripts/.
 * `scripts/doctor.mjs` and friends are CANONICAL_MACHINERY, which
 * foreignDirtyEntries already filters out as doctor-owned — so a collision test
 * built on those would pass for the wrong reason.
 */
function overlayIo({ status, instanceFiles = {}, ...rest } = {}) {
  return fakeIo({
    gitRespond: (dir, args, opts) => {
      const snap = snapshotGit(args, opts);
      if (snap) return snap;
      if (args[0] === 'rev-list') return { ok: true, out: 'e'.repeat(40) };
      if (args[0] === 'status') return { ok: true, out: status };
      return undefined;
    },
    listFiles: (root, prefix) => (prefix === 'scripts/' ? ['scripts/generate-schemas.mjs'] : []),
    readText: (p) => {
      const s = String(p);
      if (s.startsWith('/tmp/org-os/')) return 'FRAMEWORK CONTENT';
      const rel = s.replace('/tmp/instance/', '');
      return rel in instanceFiles ? instanceFiles[rel] : null;
    },
    ...rest,
  });
}

const snapshotStage = (r) => r.stages.find((s) => s.id === 'snapshot');

test('a dirty data/members.yaml does not block — the overlay never writes instance-owned paths', () => {
  // The single most common fleet case: refi-dao-os carries 177 uncommitted
  // files, zero of which the overlay would touch.
  const io = overlayIo({ status: ' M data/members.yaml\n?? drafts/notes.md' });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(snapshotStage(r).status, 'ok', JSON.stringify(r.stages, null, 2));
  assert.notEqual(r.abortStage, 'snapshot');
});

test('a dirty framework-owned file the overlay WOULD write still blocks, and is named', () => {
  // The direction that must survive the narrowing. The instance's copy differs
  // from the framework's, so the plan says `update` — this run would overwrite
  // uncommitted work, which is exactly what the gate exists to prevent.
  const io = overlayIo({
    status: ' M scripts/generate-schemas.mjs\n M data/members.yaml',
    instanceFiles: { 'scripts/generate-schemas.mjs': 'OPERATOR EDIT' },
  });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.aborted, true);
  assert.equal(r.abortStage, 'snapshot');
  const stage = snapshotStage(r);
  assert.match(stage.detail, /refs\/snapshots\//, 'the snapshot ref must still be recorded');
  assert.match(stage.detail, /scripts\/generate-schemas\.mjs/, 'name the colliding file');
  assert.ok(
    !stage.detail.includes('data/members.yaml'),
    'a non-colliding dirty file must not be presented as a blocker',
  );
});

test("an instance-authored script the framework lacks does not block", () => {
  // Five of the six "in scope" hits in the 2026-08-29 sweep were these:
  // onboard-member.mjs, lib/keccak.mjs, … The overlay only writes paths the
  // framework owns and never deletes, so it cannot touch them.
  const io = overlayIo({ status: '?? scripts/our-tool.mjs' });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(snapshotStage(r).status, 'ok', JSON.stringify(r.stages, null, 2));
  assert.notEqual(r.abortStage, 'snapshot');
});

test('an uncommitted DELETION of a file the overlay would restore blocks', () => {
  // The overlay reads the working tree, so a deleted file plans as `add` — the
  // run would silently undo the operator's uncommitted deletion.
  const io = overlayIo({ status: ' D scripts/generate-schemas.mjs' });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.abortStage, 'snapshot');
  assert.match(snapshotStage(r).detail, /scripts\/generate-schemas\.mjs/);
});

test('a framework-owned file whose content already matches does not block', () => {
  // Plan says `unchanged`, so this run writes nothing there. Only add+update
  // count as writes.
  const io = overlayIo({
    status: ' M scripts/generate-schemas.mjs',
    instanceFiles: { 'scripts/generate-schemas.mjs': 'FRAMEWORK CONTENT' },
  });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(snapshotStage(r).status, 'ok', JSON.stringify(r.stages, null, 2));
});

test('when the overlay plan cannot be computed, the gate falls back to refusing any dirty tree', () => {
  // No framework checkout means no plan, and a gate that cannot see what it is
  // about to write must refuse over uncommitted work. The safe direction.
  const io = overlayIo({ status: ' M data/members.yaml', listFiles: () => [] });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.abortStage, 'snapshot');
  assert.match(snapshotStage(r).detail, /data\/members\.yaml/);
});

test('the snapshot ref is written BEFORE the gate refuses', () => {
  const io = overlayIo({
    status: ' M scripts/generate-schemas.mjs',
    instanceFiles: { 'scripts/generate-schemas.mjs': 'OPERATOR EDIT' },
  });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.abortStage, 'snapshot');
  assert.ok(io.calls.some(([, , cmd]) => cmd.startsWith('update-ref refs/snapshots/')));
});

// --- the snapshot primitive ----------------------------------------------
//
// Until 2026-11-08 the stage called `git stash create -u -m …`, which takes
// no options: `-u` became part of the message and no untracked file was ever
// captured. It now stages the whole tree into a throwaway index and commits it.

/** The snapshot stage's calls, from tempDir to update-ref, as [what, GIT_INDEX_FILE]. */
function snapshotCalls(io) {
  const from = io.calls.findIndex(([k]) => k === 'tempDir');
  const to = io.calls.findIndex(([, , cmd]) => cmd.startsWith('update-ref'));
  return io.calls
    .slice(from, to === -1 ? undefined : to + 1)
    .map(([k, a, cmd, env]) => [k === 'git' ? `git ${cmd}` : `${k} ${a}`, env?.GIT_INDEX_FILE ?? null]);
}

test('the snapshot stage stages the whole tree through a throwaway index and commits it on HEAD', () => {
  const io = fakeIo();
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(snapshotStage(r).status, 'ok', JSON.stringify(r.stages, null, 2));
  const index = path.join(FAKE_TEMP, 'index');
  assert.deepEqual(snapshotCalls(io), [
    ['tempDir doctor-snapshot-', null],
    ['git rev-parse --verify --quiet HEAD', null],
    ['git rev-parse --git-path index', index],
    [`git read-tree ${SNAPSHOT_HEAD}`, index],
    ['git -c advice.addEmbeddedRepo=false add -A -- .', index],
    ['git write-tree', index],
    [`git rev-parse ${SNAPSHOT_HEAD}^{tree}`, null],
    [`git commit-tree ${SNAPSHOT_TREE} -p ${SNAPSHOT_HEAD} -m doctor sync`, null],
    [`removeDir ${FAKE_TEMP}`, null],
    [`git update-ref refs/snapshots/20260828-120000Z-doctor-sync ${SNAPSHOT_COMMIT}`, null],
  ]);
  assert.match(snapshotStage(r).detail, /^snapshot ref refs\/snapshots\/20260828-120000Z-doctor-sync/);
  assert.ok(!snapshotStage(r).detail.includes('tree matches HEAD'));
});

test('a tree that matches HEAD points the snapshot ref at HEAD, with no new commit', () => {
  const io = fakeIo({
    gitRespond: (dir, args, opts) =>
      opts?.env && args[0] === 'write-tree' ? { ok: true, out: SNAPSHOT_HEAD_TREE } : undefined,
  });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(snapshotStage(r).status, 'ok', JSON.stringify(r.stages, null, 2));
  assert.match(snapshotStage(r).detail, /refs\/snapshots\/20260828-120000Z-doctor-sync \(tree matches HEAD\)/);
  assert.ok(!io.calls.some(([, , cmd]) => cmd.startsWith('commit-tree')));
  assert.ok(io.calls.some(([, , cmd]) => cmd === `update-ref refs/snapshots/20260828-120000Z-doctor-sync ${SNAPSHOT_HEAD}`));
});

test('an unborn HEAD is snapshotted as a commit with no parent', () => {
  const io = fakeIo({
    gitRespond: (dir, args) => (args.join(' ') === 'rev-parse --verify --quiet HEAD' ? { ok: false, out: '' } : undefined),
  });
  const r = runSync(fakeSnapshot(), {}, io);
  const calls = snapshotCalls(io).map(([c]) => c);
  assert.ok(!calls.some((c) => c.startsWith('git read-tree')), 'nothing to read from an unborn HEAD');
  assert.ok(calls.includes(`git commit-tree ${SNAPSHOT_TREE} -m doctor sync`), JSON.stringify(calls));
  assert.ok(calls.includes(`git update-ref refs/snapshots/20260828-120000Z-doctor-sync ${SNAPSHOT_COMMIT}`));
  assert.match(snapshotStage(r).detail, /no commit yet/);
});

test('a throwaway index that does not reach git is refused before anything is staged', () => {
  // An io bag that dropped `env` would read HEAD into, and sweep the tree into,
  // the operator's real index. The probe sees git answering with the real one.
  const io = fakeIo({
    gitRespond: (dir, args) => (args[0] === 'rev-parse' && args[1] === '--git-path' ? { ok: true, out: '.git/index' } : undefined),
  });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.abortStage, 'snapshot');
  assert.match(snapshotStage(r).detail, /could not snapshot the working tree: the throwaway index did not reach git/);
  const calls = snapshotCalls(io).map(([c]) => c);
  assert.ok(!calls.some((c) => /read-tree|add -A|write-tree|commit-tree|update-ref/.test(c)), JSON.stringify(calls));
  assert.ok(calls.includes(`removeDir ${FAKE_TEMP}`), 'the temp dir is removed on failure too');
});

test('a failed snapshot names the failure, writes no ref, and still removes the temp dir', () => {
  const io = fakeIo({
    gitRespond: (dir, args, opts) =>
      opts?.env && args[0] === 'write-tree' ? { ok: false, out: 'fatal: unable to write new index file' } : undefined,
  });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.abortStage, 'snapshot');
  assert.match(snapshotStage(r).detail, /could not snapshot the working tree: write-tree: fatal: unable to write new index file/);
  assert.ok(!io.calls.some(([, , cmd]) => cmd.startsWith('update-ref')));
  assert.ok(io.calls.some(([k, p]) => k === 'removeDir' && p === FAKE_TEMP));
});

/** A fresh repository in a temp dir with one commit: tracked.md and a .gitignore for ignored.log. */
function snapshotRepo() {
  const repo = mkdtempSync(path.join(tmpdir(), 'doctor-snapshot-repo-'));
  git(repo, ['init', '--quiet', '--initial-branch=main']);
  git(repo, ['config', 'user.email', 'fixture@org-os.test']);
  git(repo, ['config', 'user.name', 'org-os fixture']);
  git(repo, ['config', 'commit.gpgsign', 'false']);
  writeFileSync(path.join(repo, 'tracked.md'), 'committed\n');
  writeFileSync(path.join(repo, '.gitignore'), 'ignored.log\n');
  git(repo, ['add', '.']);
  git(repo, ['commit', '--quiet', '-m', 'initial']);
  return repo;
}

test('the real snapshot stage captures tracked edits, staged and untracked files — not ignored ones — and leaves the tree and index alone', () => {
  const repo = snapshotRepo();
  try {
    writeFileSync(path.join(repo, 'tracked.md'), 'edited, not staged\n');
    writeFileSync(path.join(repo, 'staged.md'), 'staged\n');
    git(repo, ['add', '--', 'staged.md']);
    mkdirSync(path.join(repo, 'notes'));
    writeFileSync(path.join(repo, 'notes', 'untracked.md'), 'untracked\n');
    writeFileSync(path.join(repo, 'ignored.log'), 'ignored\n');

    const statusBefore = git(repo, ['status', '--porcelain', '-uall']);
    const cachedBefore = git(repo, ['diff', '--cached', '--name-only']);
    assert.equal(cachedBefore, 'staged.md');

    const temps = [];
    const io = {
      ...realIo,
      tempDir: (prefix) => {
        const t = realIo.tempDir(prefix);
        temps.push(t.out);
        return t;
      },
      // Keep the aborted run's receipt off disk, so the status comparison is exact.
      writeText: () => {},
      run: () => ({ ok: true, out: 'stubbed' }),
      reassess: () => ({ status: 'OK', summary: { blockers: 0, warnings: 0, checks: 6 } }),
      today: () => '2026-11-08',
    };
    // No framework checkout, so the overlay plan cannot be computed and the gate
    // refuses over the dirty tree: the run stops at the snapshot stage, after
    // the ref is written, and no later stage touches the repository.
    const snapshot = fakeSnapshot({ dir: repo, framework: { dir: path.join(repo, 'no-framework'), version: '0.5.0', headSha: 'f'.repeat(40) } });
    const r = runSync(snapshot, {}, io);
    assert.equal(r.abortStage, 'snapshot', JSON.stringify(r.stages, null, 2));

    const ref = git(repo, ['for-each-ref', 'refs/snapshots/', '--format=%(refname)']);
    assert.match(ref, /^refs\/snapshots\/\d{8}-\d{6}Z-doctor-sync$/);
    assert.ok(snapshotStage(r).detail.startsWith(`snapshot ref ${ref} — `), snapshotStage(r).detail);

    assert.deepEqual(
      git(repo, ['ls-tree', '-r', '--name-only', ref]).split('\n').sort(),
      ['.gitignore', 'notes/untracked.md', 'staged.md', 'tracked.md'],
    );
    assert.equal(git(repo, ['show', `${ref}:tracked.md`]), 'edited, not staged');
    assert.equal(git(repo, ['rev-parse', `${ref}^`]), git(repo, ['rev-parse', 'HEAD']), 'the snapshot sits on HEAD');

    assert.equal(git(repo, ['status', '--porcelain', '-uall']), statusBefore, 'the working tree is untouched');
    assert.equal(git(repo, ['diff', '--cached', '--name-only']), cachedBefore, 'the real index is untouched');
    assert.equal(temps.length, 1);
    assert.ok(!existsSync(temps[0]), `the throwaway index was left behind in ${temps[0]}`);
    assert.deepEqual(readdirSync(path.join(repo, '.git')).filter((f) => /index/.test(f) && f !== 'index'), []);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('the real primitive points at HEAD on a clean tree and makes a parentless commit on an unborn HEAD', () => {
  const clean = snapshotRepo();
  const unborn = mkdtempSync(path.join(tmpdir(), 'doctor-snapshot-unborn-'));
  const idx = mkdtempSync(path.join(tmpdir(), 'doctor-snapshot-idx-'));
  try {
    const head = git(clean, ['rev-parse', 'HEAD']);
    assert.deepEqual(captureWorkingTree(clean, realIo, path.join(idx, 'clean-index')), {
      ok: true,
      target: head,
      note: ' (tree matches HEAD)',
    });

    git(unborn, ['init', '--quiet', '--initial-branch=main']);
    git(unborn, ['config', 'user.email', 'fixture@org-os.test']);
    git(unborn, ['config', 'user.name', 'org-os fixture']);
    git(unborn, ['config', 'commit.gpgsign', 'false']);
    writeFileSync(path.join(unborn, 'first.md'), 'first\n');
    const r = captureWorkingTree(unborn, realIo, path.join(idx, 'unborn-index'));
    assert.equal(r.ok, true, r.out);
    assert.equal(git(unborn, ['ls-tree', '-r', '--name-only', r.target]), 'first.md');
    assert.equal(git(unborn, ['rev-list', '--parents', '-n', '1', r.target]), r.target, 'no parent');
    assert.equal(git(unborn, ['status', '--porcelain']), '?? first.md');
  } finally {
    for (const d of [clean, unborn, idx]) rmSync(d, { recursive: true, force: true });
  }
});

test('untracked directories are expanded, so a collapsed memory/reports/ is not read as foreign', () => {
  // git collapses a wholly-untracked directory to one entry ("?? memory/reports/")
  // unless -uall is passed. That entry matches no file path, so the doctor's own
  // receipt read as an operator's work and blocked the retry it had just caused.
  const seen = [];
  const io = fakeIo({
    gitRespond: (dir, args) => {
      if (args[0] === 'status') {
        seen.push(args.join(' '));
        return { ok: true, out: '?? memory/reports/sync-receipt-2026-08-28.md' };
      }
      return undefined;
    },
  });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.ok(seen.length > 0);
  for (const cmd of seen) assert.match(cmd, /-uall/, `status must expand untracked dirs: ${cmd}`);
  assert.equal(r.aborted, false, JSON.stringify(r.stages, null, 2));
});

test("the doctor's own debris from an aborted run does not block the retry", () => {
  // Found by WS-H H1: the first run aborted, leaving injected machinery and its
  // receipt behind. Counting those as dirty meant the doctor could never retry
  // after its own failure.
  const io = fakeIo({
    gitRespond: (dir, args, opts) => {
      const snap = snapshotGit(args, opts);
      if (snap) return snap;
      if (args[0] === 'rev-list') return { ok: true, out: 'e'.repeat(40) };
      if (args[0] === 'diff') return { ok: true, out: 'scripts/sync-upstream.mjs' };
      if (args[0] === 'status') {
        return {
          ok: true,
          out: [
            ' M scripts/validate-structure.mjs',
            '?? scripts/doctor.mjs',
            '?? scripts/sync-upstream.mjs',
            '?? scripts/validate-identity.mjs',
            '?? memory/reports/sync-receipt-2026-08-28.md',
          ].join('\n'),
        };
      }
      return OK;
    },
  });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.aborted, false, JSON.stringify(r.stages, null, 2));

  // The leftover receipt is absorbed into the machinery commit, so
  // sync-upstream's own dirty check does not trip on it either.
  const add = io.calls.find(
    ([kind, , cmd]) => kind === 'git' && cmd.startsWith('add -- ') && cmd.includes('sync-receipt'),
  );
  assert.ok(add, 'the leftover receipt was never staged');
  assert.match(add[2], /memory\/reports\/sync-receipt-2026-08-28\.md/);
});

test('a dry run over a dirty tree is allowed — it mutates nothing', () => {
  const r = runSync(fakeSnapshot({ git: { isRepo: true, remotes: {}, dirtyCount: 160 } }), { dryRun: true }, fakeIo());
  assert.equal(r.aborted, false);
  assert.ok(r.stages.every((s) => s.status === 'planned'));
});

test('a re-assessment that still finds blockers is reported, not hidden', () => {
  const io = fakeIo({
    reassess: () => ({ status: 'BLOCKER', summary: { blockers: 2, warnings: 3, checks: 6 } }),
  });
  const r = runSync(fakeSnapshot(), {}, io);
  assert.equal(r.aborted, true);
  assert.equal(r.abortStage, 're-assess');
  assert.match(io.written[r.receiptPath], /2 blocker/);
});

// --- the local stages, against real git repositories ---------------------

test('the local stages work against real repositories', () => {
  const instance = makeInstance({
    frameworkVersion: '3.0',
    remotes: { upstream: 'https://github.com/regen-coordination/organizational-os-framework.git' },
    files: { 'VERSION.md': '# VERSION.md\n\n**Framework Version:** `1.0.0`\n' },
  });
  // A local stand-in for the framework remote, so `fetch` is real but offline.
  const upstreamRepo = mkdtempSync(path.join(tmpdir(), 'doctor-upstream-'));
  const frameworkDir = mkdtempSync(path.join(tmpdir(), 'doctor-framework-'));

  try {
    writeFileSync(path.join(upstreamRepo, 'README.md'), '# framework\n');
    git(upstreamRepo, ['init', '--quiet', '--initial-branch=main']);
    // Repo-local identity — see the note in tests/helpers/instance-fixtures.mjs.
    git(upstreamRepo, ['config', 'user.email', 'fixture@org-os.test']);
    git(upstreamRepo, ['config', 'user.name', 'org-os fixture']);
    git(upstreamRepo, ['add', '.']);
    git(upstreamRepo, ['commit', '--quiet', '-m', 'framework: initial']);

    mkdirSync(path.join(frameworkDir, 'scripts'), { recursive: true });
    writeFileSync(path.join(frameworkDir, 'scripts', 'sync-upstream.mjs'), '// the real thing\n');
    writeFileSync(path.join(frameworkDir, 'scripts', 'validate-identity.mjs'), '// the real thing\n');
    writeFileSync(path.join(frameworkDir, 'scripts', 'migrate.mjs'), '// the real thing\n');

    const snapshot = {
      dir: instance,
      name: 'ReFi Mediterranean',
      federation: { metadata: { framework_version: '3.0' } },
      federationRaw: readFileSync(path.join(instance, 'federation.yaml'), 'utf-8'),
      packageJson: JSON.parse(readFileSync(path.join(instance, 'package.json'), 'utf-8')),
      packageJsonRaw: readFileSync(path.join(instance, 'package.json'), 'utf-8'),
      versionMd: readFileSync(path.join(instance, 'VERSION.md'), 'utf-8'),
      git: { isRepo: true, remotes: { upstream: 'https://github.com/regen-coordination/organizational-os-framework.git' }, dirtyCount: 0 },
      machinery: {},
      framework: { dir: frameworkDir, version: '0.5.0', headSha: 'f'.repeat(40) },
    };

    // Real io for everything local; the two npm-driven stages are stubbed —
    // proving those against a real instance is WS-H acceptance, not a unit test.
    const io = {
      ...realIo,
      run: () => ({ ok: true, out: 'stubbed' }),
      reassess: () => ({ status: 'OK', summary: { blockers: 0, warnings: 0, checks: 6 } }),
      today: () => '2026-08-28',
    };
    // Point the rewritten upstream at the local stand-in so fetch is offline.
    const result = runSync(snapshot, { upstreamUrl: upstreamRepo }, io);

    assert.equal(result.aborted, false, JSON.stringify(result.stages, null, 2));

    // The remote was really rewritten.
    assert.equal(git(instance, ['remote', 'get-url', 'upstream']), upstreamRepo);
    // The machinery was really copied in.
    assert.ok(existsSync(path.join(instance, 'scripts', 'sync-upstream.mjs')));
    assert.ok(existsSync(path.join(instance, 'scripts', 'validate-identity.mjs')));
    // The version surfaces were really re-stamped.
    assert.match(readFileSync(path.join(instance, 'federation.yaml'), 'utf-8'), /framework_version: "0\.5"/);
    assert.match(readFileSync(path.join(instance, 'VERSION.md'), 'utf-8'), /\*\*Framework Version:\*\* `0\.5\.0`/);
    // The snapshot ref really exists and the receipt was really written.
    assert.match(git(instance, ['for-each-ref', 'refs/snapshots/', '--format=%(refname)']), /refs\/snapshots\//);
    assert.ok(existsSync(result.receiptPath));
    assert.match(readFileSync(result.receiptPath, 'utf-8'), /completed/);
  } finally {
    for (const d of [instance, upstreamRepo, frameworkDir]) rmSync(d, { recursive: true, force: true });
  }
});

// The migrate stage end to end: the real runner and the real 0.6 migration, in a
// temporary framework checkout, against a temporary instance still on "3.0".
test('doctor sync reaches the 0.6 migration on an instance still on the old numbering', () => {
  const SAFE = '0x1111111111111111111111111111111111111111';
  // The instance's upstream is the temporary framework repository, never github.com: an upstream that is already
  // canonical is kept as it is (ensure-upstream), so a canonical fixture would fetch the public framework.
  const upstreamRepo = mkdtempSync(path.join(tmpdir(), 'doctor-upstream-'));
  const instance = makeInstance({
    frameworkVersion: '3.0',
    remotes: { upstream: upstreamRepo },
    files: {
      'data/governance.yaml': `governance:\n  model: "consensus"\n  infrastructure:\n    safe: "${SAFE}"\n    chain: "eip155:42220"\n`,
    },
  });
  const frameworkDir = mkdtempSync(path.join(tmpdir(), 'doctor-framework-'));
  try {
    writeFileSync(path.join(upstreamRepo, 'README.md'), '# framework\n');
    git(upstreamRepo, ['init', '--quiet', '--initial-branch=main']);
    git(upstreamRepo, ['config', 'user.email', 'fixture@org-os.test']);
    git(upstreamRepo, ['config', 'user.name', 'org-os fixture']);
    git(upstreamRepo, ['add', '.']);
    git(upstreamRepo, ['commit', '--quiet', '-m', 'framework: initial']);

    // The framework stand-in: its real runner and migrations, js-yaml beside them.
    mkdirSync(path.join(frameworkDir, 'scripts', 'migrations'), { recursive: true });
    for (const rel of ['scripts/sync-upstream.mjs', 'scripts/migrate.mjs']) {
      copyFileSync(path.join(ORG_ROOT, rel), path.join(frameworkDir, rel));
    }
    for (const f of readdirSync(path.join(ORG_ROOT, 'scripts', 'migrations'))) {
      copyFileSync(path.join(ORG_ROOT, 'scripts', 'migrations', f), path.join(frameworkDir, 'scripts', 'migrations', f));
    }
    writeFileSync(path.join(frameworkDir, 'package.json'), JSON.stringify({ name: 'org-os', version: '0.6.0' }));
    symlinkSync(nodeModulesDir(), path.join(frameworkDir, 'node_modules'), 'dir');

    const snapshot = {
      dir: instance,
      name: 'Acme Co',
      federation: { metadata: { framework_version: '3.0' } },
      federationRaw: readFileSync(path.join(instance, 'federation.yaml'), 'utf-8'),
      packageJson: JSON.parse(readFileSync(path.join(instance, 'package.json'), 'utf-8')),
      packageJsonRaw: readFileSync(path.join(instance, 'package.json'), 'utf-8'),
      versionMd: null,
      git: { isRepo: true, remotes: { upstream: upstreamRepo }, dirtyCount: 0 },
      machinery: {},
      framework: { dir: frameworkDir, version: '0.6.0', headSha: 'f'.repeat(40) },
    };
    // Real io, the runner included; only npm (generate:schemas) and the re-assessment are stubbed.
    const io = {
      ...realIo,
      run: (cmd, args, dir) => (cmd === 'node' ? realIo.run(cmd, args, dir) : { ok: true, out: 'stubbed' }),
      reassess: () => ({ status: 'OK', summary: { blockers: 0, warnings: 0, checks: 6 } }),
      today: () => '2026-10-17',
    };
    const result = runSync(snapshot, { upstreamUrl: upstreamRepo }, io);
    assert.equal(result.aborted, false, JSON.stringify(result.stages, null, 2));

    // Migrated while the instance still said 3.0 (a re-stamp first would have selected nothing)...
    const systems = readFileSync(path.join(instance, 'data', 'systems.yaml'), 'utf-8');
    assert.match(systems, new RegExp(`address: "${SAFE}"`));
    assert.match(systems, /chain: "eip155:42220"/);
    // ...and re-stamped after.
    assert.match(readFileSync(path.join(instance, 'federation.yaml'), 'utf-8'), /framework_version: "0\.6"/);
    // The framework checkout was only read.
    assert.equal(existsSync(path.join(frameworkDir, 'data', 'systems.yaml')), false);
  } finally {
    for (const d of [instance, upstreamRepo, frameworkDir]) rmSync(d, { recursive: true, force: true });
  }
});

// --- the standards generator travels with the machinery (DAO-OS L8, Q56) ------
//
// An instance does not carry packages/admin, where the builder of .well-known/ lives. inject-machinery vendors the
// same set clone stage 5 does (scripts/lib/standards-vendor.mjs): packages/admin/lib/standards/ less the ajv modules,
// and the closure of their relative imports, mapped into scripts/lib/.

/** A fake framework holding a tiny standards builder, readable through the io bag. */
function standardsIo(builder, rest = {}) {
  const fw = (rel) => `/tmp/org-os/${rel}`;
  const files = Object.fromEntries(Object.entries(builder).map(([rel, text]) => [fw(rel), text]));
  return fakeIo({
    // Nothing under packages/ but the builder given; every other framework file reads as the default fixture's.
    readText: (p) => {
      const s = String(p);
      if (s in files) return files[s];
      return s.startsWith('/tmp/org-os/') && !s.startsWith('/tmp/org-os/packages/') ? 'FRAMEWORK CONTENT' : null;
    },
    exists: (p) => !String(p).startsWith('/tmp/org-os/packages/') || p in files,
    listFiles: (root, prefix) => {
      if (prefix === 'scripts/') return ['scripts/doctor.mjs'];
      return Object.keys(builder).filter((rel) => rel.startsWith(prefix));
    },
    ...rest,
  });
}
const BUILDER = {
  'packages/admin/lib/standards/build.mjs': "import { p } from './project.mjs'\n",
  'packages/admin/lib/standards/load.mjs': "import { readFileSync } from 'node:fs'\nimport { r } from '../registries.mjs'\n",
  'packages/admin/lib/standards/project.mjs': "import { v } from '../visibility.mjs'\n",
  'packages/admin/lib/standards/index.mjs': "import { validateStandards } from './validate.mjs'\n",
  'packages/admin/lib/standards/validate.mjs': "import Ajv from 'ajv'\n",
  'packages/admin/lib/visibility.mjs': 'export const v = 1\n',
  'packages/admin/lib/registries.mjs': 'export const r = 1\n',
};
const VENDORED = [
  'scripts/lib/registries.mjs', 'scripts/lib/standards/build.mjs', 'scripts/lib/standards/load.mjs',
  'scripts/lib/standards/project.mjs', 'scripts/lib/visibility.mjs',
];

test('inject-machinery vendors the standards generator into scripts/lib/ and commits it with the machinery', () => {
  const io = standardsIo(BUILDER);
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.aborted, false, JSON.stringify(r.stages, null, 2));

  const copies = io.calls.filter(([k]) => k === 'copy').map(([, from, to]) => [from, to]);
  for (const rel of VENDORED) {
    const from = `/tmp/org-os/packages/admin/lib/${rel.slice('scripts/lib/'.length)}`;
    assert.ok(copies.some(([f, t]) => f === from && t === path.join('/tmp/instance', rel)), `${from} → ${rel}`);
  }
  assert.ok(!copies.some(([, t]) => /standards\/(index|validate)\.mjs$/.test(t)), 'the ajv modules are never vendored');

  const add = io.calls.find(([k, , c]) => k === 'git' && c.startsWith('add -- scripts/sync-upstream.mjs'));
  assert.ok(add, JSON.stringify(io.calls.filter(([k]) => k === 'git')));
  for (const rel of VENDORED) assert.ok(add[2].split(' ').includes(rel), `${rel} is staged by name`);

  const [commit] = machineryCommits(io);
  assert.match(commit[2], /the standards generator \(5 files into scripts\/lib\/, from packages\/admin\/lib\/\)/);
  const stage = r.stages.find((s) => s.id === 'inject-machinery');
  assert.match(stage.detail, /installed and committed .*doctor\.mjs and the standards generator \(5 files into scripts\/lib\/\)/);
});

test('a builder the vendored copy could not run stops inject-machinery before anything is copied', () => {
  const io = standardsIo({ ...BUILDER, 'packages/admin/lib/standards/build.mjs': "import yaml from 'js-yaml'\n" });
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.aborted, true);
  assert.equal(r.abortStage, 'inject-machinery');
  assert.match(r.stages.find((s) => s.id === 'inject-machinery').detail, /could not vendor the standards generator: .*"js-yaml"/);
  assert.deepEqual(io.calls.filter(([k]) => k === 'copy'), [], 'nothing half-copied');
});

test('a framework that predates the standards builder injects the sync machinery alone', () => {
  const io = standardsIo({});
  const r = runSync(fakeSnapshot({ federationRaw: CANONICAL_FED_RAW }), {}, io);
  assert.equal(r.aborted, false, JSON.stringify(r.stages, null, 2));
  assert.ok(!io.calls.some(([k, , to]) => k === 'copy' && String(to).includes('scripts/lib/')));
  assert.doesNotMatch(r.stages.find((s) => s.id === 'inject-machinery').detail, /standards generator/);
});

test('against real repositories, the vendored generator lands committed and loads in the instance with no packages', () => {
  const upstreamRepo = mkdtempSync(path.join(tmpdir(), 'doctor-upstream-'));
  const instance = makeInstance({
    frameworkVersion: '0.6',
    remotes: { upstream: upstreamRepo },
  });
  const frameworkDir = mkdtempSync(path.join(tmpdir(), 'doctor-framework-'));
  try {
    writeFileSync(path.join(upstreamRepo, 'README.md'), '# framework\n');
    git(upstreamRepo, ['init', '--quiet', '--initial-branch=main']);
    git(upstreamRepo, ['config', 'user.email', 'fixture@org-os.test']);
    git(upstreamRepo, ['config', 'user.name', 'org-os fixture']);
    git(upstreamRepo, ['add', '.']);
    git(upstreamRepo, ['commit', '--quiet', '-m', 'framework: initial']);

    // The framework stand-in: sync machinery, and the REAL standards builder with the modules it imports.
    mkdirSync(path.join(frameworkDir, 'scripts'), { recursive: true });
    for (const rel of ['scripts/sync-upstream.mjs', 'scripts/migrate.mjs']) writeFileSync(path.join(frameworkDir, rel), '// the real thing\n');
    const { files } = standardsVendorSet(diskSource(ORG_ROOT));
    for (const rel of [...files.map((f) => f.from), 'packages/admin/lib/standards/index.mjs', 'packages/admin/lib/standards/validate.mjs']) {
      mkdirSync(path.dirname(path.join(frameworkDir, rel)), { recursive: true });
      copyFileSync(path.join(ORG_ROOT, rel), path.join(frameworkDir, rel));
    }

    const snapshot = {
      dir: instance,
      name: 'Acme Co',
      federation: { metadata: { framework_version: '0.6' } },
      federationRaw: readFileSync(path.join(instance, 'federation.yaml'), 'utf-8'),
      packageJson: JSON.parse(readFileSync(path.join(instance, 'package.json'), 'utf-8')),
      packageJsonRaw: readFileSync(path.join(instance, 'package.json'), 'utf-8'),
      versionMd: null,
      git: { isRepo: true, remotes: { upstream: upstreamRepo }, dirtyCount: 0 },
      machinery: {},
      framework: { dir: frameworkDir, version: '0.6.0', headSha: 'f'.repeat(40) },
    };
    const io = {
      ...realIo,
      run: () => ({ ok: true, out: 'stubbed' }),
      reassess: () => ({ status: 'OK', summary: { blockers: 0, warnings: 0, checks: 6 } }),
      today: () => '2026-10-29',
    };
    const result = runSync(snapshot, { upstreamUrl: upstreamRepo }, io);
    assert.equal(result.aborted, false, JSON.stringify(result.stages, null, 2));

    const commit = git(instance, ['log', '--format=%H', '--grep', 'install framework sync machinery']).split('\n')[0];
    assert.ok(commit, 'the machinery commit exists');
    const committed = git(instance, ['show', '--name-only', '--format=', commit]).split('\n');
    for (const f of files) {
      assert.ok(committed.includes(f.to), `${f.to} is in the machinery commit`);
      assert.equal(readFileSync(path.join(instance, f.to), 'utf-8'), readFileSync(path.join(ORG_ROOT, f.from), 'utf-8'));
    }
    assert.equal(existsSync(path.join(instance, 'scripts', 'lib', 'standards', 'index.mjs')), false);
    assert.equal(existsSync(path.join(instance, 'scripts', 'lib', 'standards', 'validate.mjs')), false);

    // The closure is complete: the core and the loader import in the instance, which has no node_modules at all.
    const load = realIo.run('node', ['--input-type=module', '-e',
      "const b = await import('./scripts/lib/standards/build.mjs'); const l = await import('./scripts/lib/standards/load.mjs');" +
      "console.log(typeof b.buildCore, typeof b.planWrites, typeof l.loadStandardsInput)"], instance);
    assert.equal(existsSync(path.join(instance, 'node_modules')), false);
    assert.ok(load.ok, load.out);
    assert.equal(load.out, 'function function function');
  } finally {
    for (const d of [instance, upstreamRepo, frameworkDir]) rmSync(d, { recursive: true, force: true });
  }
});
