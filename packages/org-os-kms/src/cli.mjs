#!/usr/bin/env node
// src/cli.mjs
// Thin zero-dep CLI. dispatch(argv, {dry}) is unit-testable: with dry:true it only parses +
// routes; without it, it executes. Framework-style hand-rolled --flag value parsing.
import { runLifecycle } from './executor.mjs';
import { bridgeAsync } from './registry-bridge.mjs';
import { renderDashboardSection, renderSiteData } from './render.mjs';
import { addPeer, checkPeers, contribute } from './federate.mjs';
import { promote } from './promote.mjs';
import { loadKmsConfig } from './config.mjs';
import { buildMap } from './map.mjs';
import { loadDrawing, MissingMapPackage } from './drawing.mjs';
import { fetchFrontier } from './frontier.mjs';
import { OPS } from './ops.mjs';
import { exportFromCanon } from './planes/export-commons.mjs';
import { validateCommons } from './planes/validate-commons.mjs';
import * as fw from './framework.mjs';
import { fileURLToPath } from 'node:url';
import { resolve, join, dirname as pathDirname } from 'node:path';
import { writeFileSync, mkdirSync, realpathSync } from 'node:fs';

const VERBS = new Set(['lifecycle', 'bridge', 'render', 'federate', 'promote', 'init', 'publish', 'ingest', 'export', 'validate', 'claims', 'certified', 'articles']);

// The usage --help, -h and no verb print (p7W's four leads, lead 2): each verb on its own line, and where the starters are.
export const USAGE = `Usage: org-os-kms <verb> [subcommand] [--flag value ...]   (--dir names the library; it is . when left out)

  lifecycle <event>          run a lifecycle event (initialize, close)
  bridge                     write the library's rows for the instance's data
  render map|pages|site      the federation map; the steward's preview (pages --preview); the site's data
  federate add|check|contribute|frontier   a peer: add one (--card), check them, draft a contribution, the frontier
  promote                    compare a package with its canonical home (--from, --to): a drift manifest, a draft
  init                       make a library (--name, --adapter, --target)
  publish                    publish a public plane's records (--dry, or --apply to send)
  ingest                     pull from a connector (--connector, --dry)
  export                     project the canon through the gate into its public plane
  validate                   check the public plane against the canon
  claims reconcile           supersede a claim once the node's own record is in (--dry)
  certified draft            write a node's update as a draft file
  articles                   write a site's articles (--out, --config, --dry)

Two starters, a private library and a library with a public side, are clone configs in the org-os repository at
packages/org-os-kms/starters/, used with its clone (docs/KMS.md, "Two starters"); they are not in this package.
`;

function parseFlags(argv) {
  const args = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (!t.startsWith('--')) { args.push(t); continue; }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) flags[t.slice(2)] = true; else { flags[t.slice(2)] = next; i++; }
  }
  return { args, flags };
}

// A drawing surface, loaded on demand (R-38). Without the sibling map package: { error } with the plain message.
async function drawing(name, what, run) {
  let mod;
  try { mod = await loadDrawing(name, what); } catch (e) { if (e instanceof MissingMapPackage) return { error: e.message }; throw e; }
  return run(mod);
}

// The flags each verb that can write takes, by subcommand where they differ (ITEM (J)): a flag a verb does not know is
// refused, naming the flag only, before anything runs, so a misspelt --aply or --dry-run never passes for a run that
// writes. --dry-run is --dry wherever there is a dry mode. A flag that takes no value refuses one (--dry yes would
// otherwise be a run that writes). validate writes nothing and is not asked.
const TAKES = {
  lifecycle: { '*': ['dir'] },
  bridge: { '*': ['dir'] },
  render: { map: ['dir', 'out', 'surface'], 'map html': ['dir', 'out'], pages: ['dir', 'preview'], '*': ['dir'] },
  federate: { add: ['dir', 'card'], contribute: ['dir', 'peer'], '*': ['dir'] },
  promote: { '*': ['dir', 'from', 'to'] },
  init: { '*': ['dir', 'name', 'adapter', 'target'] },
  publish: { '*': ['dir', 'dry', 'apply'] },
  ingest: { '*': ['dir', 'dry', 'connector'] },
  claims: { reconcile: ['dir', 'dry'], '*': ['dir'] },
  certified: { '*': ['dir'] },
  export: { '*': ['dir'] },
  articles: { '*': ['dir', 'out', 'config', 'dry'] },
};
const NO_VALUE = new Set(['dry', 'apply', 'preview']);
export function flagsFor(verb, sub, flags) {
  const table = TAKES[verb];
  if (!table) return { flags };
  const takes = table[sub] ?? table['*'];
  const out = { ...flags };
  if ('dry-run' in out && takes.includes('dry')) { out.dry = out['dry-run']; delete out['dry-run']; }
  for (const k of Object.keys(out)) {
    if (!takes.includes(k)) return { error: `${verb}: unknown flag --${k}` };
    if (NO_VALUE.has(k) && out[k] !== true) return { error: `${verb}: --${k} takes no value` };
  }
  return { flags: out };
}

export function dispatch(argv, opts = {}) {
  const [verb, ...rest] = argv;
  const { args, flags: given } = parseFlags(rest);
  if (!VERBS.has(verb)) return { error: `unknown verb: ${verb}` };
  if (opts.dry) return { verb, args, flags: given };
  const checked = flagsFor(verb, verb === 'render' && args[0] === 'map' && args[1] === 'html' ? 'map html' : args[0], given);
  if (checked.error) return { error: checked.error };
  const { flags } = checked;

  const dir = flags.dir || '.';
  switch (verb) {
    case 'lifecycle': return runLifecycle(args[0], { dir });
    case 'bridge':    return bridgeAsync({ dir, config: loadKmsConfig(dir) });
    case 'render': {
      if (args[0] === 'map') {
        if (args[1] === 'html') {
          return drawing('map-html', 'render map html', ({ renderMapHtml, renderLinksIndex }) => {
            const now = new Date().toISOString(); // one timestamp → artifact + index stay in sync
            const html = renderMapHtml({ dir, out: flags.out || 'renders/federation-map.html', now });
            const links = renderLinksIndex({ dir, now });
            return { ok: true, report: { ...html.report, links: links.report.wrote } };
          });
        }
        // No loadKmsConfig here — the map degrades gracefully without kms.yaml (spec §6).
        const map = buildMap({ dir, surface: flags.surface || 'web' });
        const out = join(dir, flags.out || 'data/kb/map.json');
        mkdirSync(pathDirname(out), { recursive: true });
        writeFileSync(out, JSON.stringify(map, null, 2));
        return { ok: true, report: { wrote: out, nodes: map.nodes.length, edges: map.edges.length } };
      }
      if (args[0] === 'pages') {
        if (flags.preview !== true) return { error: "render pages writes the steward's preview only (--preview); public pages are written by publish when publish.pages is true" };
        // refused in a public plane: the command fails, it does not only say so (LIBRARY.md section 3, row 2)
        return drawing('pages', 'render pages --preview', ({ writePreview }) => writePreview({ dir })).then((r) => (r?.report?.refused === 'public-plane' ? { error: r.report.reason } : r));
      }
      const cfg = loadKmsConfig(dir);
      if (args[0] === 'site') return renderSiteData({ dir, target: cfg.target, outPath: (cfg.render && cfg.render.site_data) || 'src/data/kms-index.json' });
      const a = fw.getAdapter(cfg.adapter);
      return { section: renderDashboardSection(a.index(join(dir, cfg.target))) };
    }
    case 'federate': {
      if (args[0] === 'add')      return addPeer({ dir, cardPath: flags.card });
      if (args[0] === 'check')    return checkPeers({ dir, config: loadKmsConfig(dir) });
      if (args[0] === 'contribute') return contribute({ dir, slug: flags.peer });
      if (args[0] === 'frontier') return fetchFrontier({ dir });
      return { error: `federate: unknown subcommand ${args[0]}` };
    }
    // --dir is the instance it promotes from, as every verb's --dir is its instance (ITEM (J): it was taken and not read)
    case 'promote':   return promote({ from: flags.from || dir, to: flags.to });
    case 'init':      return fw.initInstance({ dir, name: flags.name, adapter: flags.adapter || 'repo-data', target: flags.target || '.' });
    case 'publish':   return OPS.publish.run({ dir, flags: { dry: flags.dry === true, apply: flags.apply === true } });
    case 'articles': {
      // Called by a site's own build: a flag it does not know must not pass for one it does (a misspelt --dry would write).
      const odd = Object.keys(flags).filter((k) => !['dir', 'out', 'config', 'dry'].includes(k));
      if (args.length || odd.length || ![undefined, true].includes(flags.dry)) return { error: 'articles: --out <folder> [--dir .] [--config articles.yaml] [--dry]' };
      return import('./articles/articles.mjs').then((m) => m.writeArticles({ dir, outDir: flags.out, ...(flags.config ? { config: flags.config } : {}), dry: flags.dry === true }));
    }
    case 'claims': {
      if (args[0] === 'reconcile') return OPS['claims.reconcile'].run({ dir, flags: { dry: flags.dry === true } });
      return { error: `claims: unknown subcommand ${args[0]}` };
    }
    case 'certified': {
      if (args[0] === 'draft') return OPS['certified.draft'].run({ dir });
      return { error: `certified: unknown subcommand ${args[0]}` };
    }
    case 'ingest':    return OPS['ingest.pull'].run({ dir, flags: { dry: flags.dry === true, connector: flags.connector } });
    // The two planes: `export` projects the canon (dir) through the publication gate into the public plane
    // named by kms.yaml planes.public; `validate` re-gates what is published there against the live canon.
    case 'export':    return exportFromCanon({ root: resolve(dir) }).then((r) => ({ ok: true, ...r }));
    case 'validate':  return validateCommons({ root: resolve(dir) });
  }
}

// Process exit code for a verb's result. `{error}` (unknown verb / bad subcommand) always fails; `publish` and
// `ingest` also fail on `{ok:false}` (operator errors, failed publish, refused mass delete). Other verbs keep
// their existing behaviour: some (e.g. render) return fail-soft `ok:false` deliberately.
const FAIL_ON_NOT_OK = new Set(['publish', 'ingest', 'validate', 'claims', 'certified', 'articles']);
export function exitCodeFor(verb, result) {
  if (result && result.error) return 1;
  // Closing that stopped, or whose reads failed, is not a clean close (`initialize` keeps its fail-soft exit).
  if (verb === 'lifecycle' && result?.event === 'close' && result.errors?.length) return 1;
  if (FAIL_ON_NOT_OK.has(verb) && result && result.ok === false) return 1;
  return 0;
}

// Entry point when run directly (robust to relative argv + spaces/encoding in the path).
// Called by its own path or through a link to it (npm's node_modules/.bin/org-os-kms): the link's target is this file.
const calledAs = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
if (process.argv[1] && calledAs(process.argv[1]) === calledAs(fileURLToPath(import.meta.url))) {
  const first = process.argv[2];
  if (first === '--help' || first === '-h') process.stdout.write(USAGE);
  else if (first === undefined) { process.stderr.write(USAGE); process.exitCode = 1; }
  else try {
    const result = await dispatch(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    // The exit code is set, not forced: process.exit here cut a piped report at the pipe's 64 KB buffer.
    const code = exitCodeFor(process.argv[2], result); // {error} (unknown verb / bad subcommand) or publish/ingest ok:false
    if (code) process.exitCode = code;
  } catch (e) {
    console.error(`✗ ${e.message}`);              // clean message, not a raw stack trace
    process.exitCode = 1;
  }
}
