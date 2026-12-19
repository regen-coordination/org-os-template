// src/ops.mjs
// The OP REGISTRY: maps declarative op-names (from bind.mjs LIFECYCLE_BINDINGS) to either
// an executable thunk over the framework API (kind:'exec') or an agent skill directive
// (kind:'skill'). This is what makes the declarative lifecycle actually run, without
// reimplementing any framework logic. `write:true` marks ops whose failure must stop the
// run (fail-hard); reads/renders are fail-soft.
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import * as fw from './framework.mjs';
import { loadKmsConfig } from './config.mjs';
import { bridge, bridgeAsync, bridgeNeedsSharedLexicons } from './registry-bridge.mjs';
import { readCursors, writeCursors, cursorKeys, knownHashes } from './cursors.mjs';
import { recordRead } from './reads.mjs';
import { renderDashboardSection, renderSiteData } from './render.mjs';
import { checkPeers } from './federate.mjs';
import { ensureIds } from './identity.mjs';
import { otherAccountReason, readManifest, writeManifest } from './manifest.mjs';
import { planPublish, applyPublish } from './atproto/publish.mjs';
import { createClient as defaultCreateClient } from './atproto/client.mjs';
import { authorsNamedIn, documentAddresses, planStandardSite, applyStandardSite, wellKnownPath } from './atproto/standard-site.mjs';
import { holdsPreview, PLANE_HOLDS_PREVIEW } from './planes/preview-folder.mjs';
import { planeRole, regatePublicPlane } from './planes/role.mjs';
import { writeStaticSurface, wellKnownProblem } from './static/surface.mjs';
import { selectPublic } from './gate.mjs';
import { privateFieldCount } from './show.mjs';
import { asShown } from './unreviewed.mjs';
import { loadSharedLexicons, cutToPublicFields } from './pack-publish.mjs';
import { scrubUnpublishedRefs } from './visibility.mjs';
import { siteAddressProblem } from './static/site-address.mjs';
import { getConnector, mergeConnectors } from './connectors/index.mjs';
import { loadPackConnectors } from './extensions.mjs';
import { reconcileClaims, carryClaim, isClaim } from './claims.mjs';
import { stewardsFor } from './stewards.mjs';
import { floorReport } from './floor-report.mjs';
import { peopleProblem } from './people.mjs';
import { exportUpdateDrafts } from './certified/update.mjs';

// What publish says in a private library (no plane role), and what a public plane that does not re-gate says of itself.
export const PRIVATE_LIBRARY = 'This library is private: it publishes nothing itself. To publish, name a public plane in kms.yaml, run `export` here, then `publish` in the plane.';
export const REGATE_OFF = 'published without re-gating against a canon: planes.regate is false';

export const OPS = {
  // write:true here = CRITICAL/fail-hard: if kms.yaml can't load, no downstream op can run.
  'config.load': { kind: 'exec', write: true, run: (ctx) => {
    ctx.config = loadKmsConfig(ctx.dir);
    return { ok: true, report: { instance: ctx.config.instance } };
  } },

  'index.rebuild': { kind: 'exec', write: false, run: (ctx) => {
    const a = fw.getAdapter(ctx.config.adapter);
    const t = join(ctx.dir, ctx.config.target);
    const written = a.writeIndex(t);
    ctx.index = a.index(t);
    return { ok: true, report: { total: ctx.index.total, ...written } };
  } },

  'review.list': { kind: 'exec', write: false, run: (ctx) => {
    ctx.review = fw.reviewQueue({ adapter: ctx.config.adapter, target: join(ctx.dir, ctx.config.target) });
    return { ok: true, report: { awaiting: ctx.review.length } };
  } },

  'render.dashboard': { kind: 'exec', write: false, run: (ctx) => {
    ctx.dashboardSection = renderDashboardSection(ctx.index || {});
    return { ok: true };
  } },

  // render.site: false (the clone writes it in a new library): it has no site of its own, so nothing is written for one.
  'render.site': { kind: 'exec', write: false, run: (ctx) => {
    if (ctx.config.render?.site === false) return { ok: true, notRun: 'this library has no site of its own (kms.yaml render.site: false)' };
    return renderSiteData({ dir: ctx.dir, target: ctx.config.target, adapter: ctx.config.adapter,
      outPath: (ctx.config.render && ctx.config.render.site_data) || 'src/data/kms-index.json' });
  } },

  // Synchronous, unless the canon holds a claim of a shared-lexicon type: only then does the AT plan's withhold decision need the
  // async lexicon loader. (The executor and the CLI await whatever an op returns.)
  // In a public plane always through bridgeAsync: its site pages are written from the publish selection, which it asks.
  'bridge': { kind: 'exec', write: true, run: (ctx) => (ctx.config && (planeRole(ctx.config) === 'public' || bridgeNeedsSharedLexicons({ dir: ctx.dir, config: ctx.config })) ? bridgeAsync(ctx) : bridge(ctx)) },

  'federate.check': { kind: 'exec', write: false, run: (ctx) => checkPeers(ctx) },

  'sync.push': { kind: 'exec', write: true, run: () => (
    { ok: true, report: { draft: true, note: 'git add/commit/push — draft-and-present, run after review' } }
  ) },

  // publish: plan mode by default (`close` runs publish.plan, below, which is dry); real PDS writes only with --apply
  // (flags.apply) or publish.apply:true in kms.yaml. Only a public plane publishes: a canon and a private library (no role)
  // are refused first, in every mode. Framework gate is the floor; the instance gate can only narrow (selectPublic, src/gate.mjs).
  // Manifest is written only when applyPublish ran (right after it).
  'publish': { kind: 'exec', write: true, run: async (ctx) => {
    const dir = ctx.dir || '.';
    const config = ctx.config || (ctx.config = loadKmsConfig(dir));
    const deps = { createClient: defaultCreateClient, env: process.env, ...(ctx.deps || {}) };
    const dry = ctx.flags?.dry === true;
    const apply = ctx.flags?.apply === true || config.publish?.apply === true;
    // The two planes (src/planes/role.mjs). A canon never publishes — in any mode, before anything is listed,
    // minted or written: what leaves it leaves through `export`. A public plane re-gates itself against its
    // canon first; a plane that fails is refused, and one that cannot find its canon may plan but not apply.
    const role = planeRole(config);
    if (role === 'canon') {
      return { ok: false, report: { dry, refused: 'canon', reason: `this instance is a canon: it publishes nothing itself. Run \`export\` here, then \`publish\` in its public plane (${config.planes.public.instance}).` } };
    }
    // A private library (no role) is refused the same way, and no setting turns that off (LIBRARY.md section 2).
    if (role === null) return { ok: false, report: { dry, refused: 'private-library', reason: PRIVATE_LIBRARY } };
    // A plane that holds the steward's preview folder is refused too: the preview holds what it does not publish (row 2).
    if (role === 'public' && holdsPreview(dir)) return { ok: false, report: { dry, refused: 'preview-in-plane', reason: PLANE_HOLDS_PREVIEW } };
    let regate;
    if (role === 'public') {
      regate = regatePublicPlane(dir, config);
      // The one door left: a plane that does not re-gate says so in every run's report, dry included.
      if (regate.status === 'disabled') regate = { ...regate, line: REGATE_OFF };
      if (regate.status === 'failed') return { ok: false, report: { dry, refused: 'regate', regate, reason: 'this public plane holds something its canon would not publish today — run `validate` in the canon' } };
      // Every run that writes, not only --apply: names would go unread (lead E). A dry run plans and says so (show.mjs).
      if (regate.status === 'canon-not-found' && !dry) {
        return { ok: false, report: { dry, refused: 'regate', regate, reason: 'this public plane cannot find its canon to re-gate against (planes.canon_dir), so it will not write. Set planes.regate: false to publish from the plane on its own.' } };
      }
    }
    // A people file that is named and cannot be read: refused, dry or not, before anything is listed, minted or written.
    const noPeople = peopleProblem(config);
    if (noPeople) return { ok: false, report: { dry, refused: 'people-file', reason: `${noPeople}. Nothing was published. Put the file there, or take the line out of kms.yaml if this library keeps none.` } };
    const target = join(dir, config.target);
    const adapter = fw.getAdapter(config.adapter);
    const report = { dry, ...(regate ? { regate } : {}), atproto: { status: 'not-configured' }, static: null };
    const authorsAt = authorsNamedIn(config.atproto?.standard_site); // the pages read these settings too, documents or not
    if (authorsAt.length) report.refused_settings = authorsAt.map((at) => `kms.yaml names authors in atproto.standard_site.${at}, and it is not used: people's names go out on no document and no page, only in a group's own article files (org-os-kms articles).`);
    // The public files carry the address they are served at: without a real one nothing is minted and nothing is written. Where
    // there is a PDS to write to as well, the records do not depend on it, so the surface refuses on its own, below, as before.
    const hasPds = Boolean(config.atproto?.did && config.atproto?.pds && config.atproto?.nsid_authority);
    // The record of what is published is another account's: refused before anything is planned, minted, written or sent.
    const manifest = readManifest(dir);
    const otherAccount = hasPds ? otherAccountReason(manifest, config.atproto.did) : null;
    if (otherAccount) return { ok: false, report: { ...report, refused: 'other-account-record', reason: otherAccount } };
    const addressProblem = dry || hasPds || config.publish?.static === false ? null : siteAddressProblem(config.publish?.base_url);
    if (addressProblem) return { ok: false, report: { ...report, static: { status: 'failed', error: addressProblem } } };

    const all = adapter.list(target);
    // selectPublic runs the canon gate only where there is no role (the steward's preview, closing's check), which publish refused above;
    // the catch stays so malformed control data could never be published past. It refuses before anything is minted or written.
    let sel;
    try { sel = await selectPublic({ dir, config, all }); }
    catch (e) {
      if (e?.code === 'PEOPLE_FILE') return { ok: false, report: { dry, refused: 'people-file', reason: `${e.message}. Nothing was published.` } };
      if (e?.code === 'LEAVE_OFF') return { ok: false, report: { dry, refused: 'leave-off', reason: `${e.message}.` } };
      if (e?.code !== 'CANON_CONTROL_DATA') throw e;
      return { ok: false, report: { dry, refused: 'canon-control-data', errors: e.errors, reason: 'this knowledge base holds source-system cards or public-use boundaries that are malformed, so publish cannot tell what it may publish; fix them (the errors name each one) and run publish again.' } };
    }
    const candidates = sel.candidates;
    if (sel.canonGate) report.canonGate = sel.canonGate;
    // The one matcher (src/show.mjs): how many it kept back, by reason, never which; and where names were not read here.
    if (sel.kept?.length) { const by = {}; for (const k of sel.kept) by[k.reason] = (by[k.reason] || 0) + 1; report.kept_back = by; }
    if (sel.names) report.names = sel.names;
    // A private field is stripped, the rest published, and counted here by field (L3 point 6).
    { const pf = privateFieldCount(candidates.map((c) => c.object)); if (Object.keys(pf).length) report.private_fields = pf; }
    // The two .well-known files pass the matcher as text before anything is put or written (L3 point 7).
    if (config.publish?.static !== false) { const wk = wellKnownProblem({ dir, items: candidates, config, finder: sel.finder }); if (wk) return { ok: false, report: { dry, refused: 'well-known', reason: wk } }; }
    if (sel.leave_off) report.leave_off = sel.leave_off;
    if (sel.withheld?.undeclared || sel.withheld?.visibility || sel.withheld?.claims || sel.withheld?.unreviewed) report.withheld = { ...(sel.withheld.unreviewed ? { unreviewed: sel.withheld.unreviewed } : {}), ...(sel.withheld.undeclared ? { undeclared: sel.withheld.undeclared } : {}), ...(sel.withheld.visibility ? { visibility: sel.withheld.visibility } : {}), ...(sel.withheld.claims ? { claims: sel.withheld.claims } : {}) };
    if (sel.gated) {
      const by_reason = {}; for (const r of sel.rejected) by_reason[r.reason] = (by_reason[r.reason] || 0) + 1;
      report.gate = { passed: candidates.length, rejected: sel.rejected.length, by_reason };
    }
    // Mint ids to disk only when something will consume them (a PDS or the static surface); otherwise
    // an instance with nowhere to publish would get tracked yaml rewritten on every close. The preview
    // (in-memory ids, report.minted) is unchanged.
    const at = config.atproto;
    const hasTarget = hasPds || config.publish?.static !== false;
    const { minted, items: identified } = ensureIds({ adapter: config.adapter, target, items: candidates, write: !dry && hasTarget, mintGeo: Boolean(config.geo?.space) });
    report.minted = minted.length;
    // A visibility-gated type leaves the instance cut to its declared public_fields (ensureIds re-reads the canon, so it is cut after).
    // …and its refs are scrubbed of every object that is not itself selected (spec 6.3): the AT plan, the static API and the pages all read `items`.
    const scrub = {};
    const items = scrubUnpublishedRefs(identified.map((it) => ({ ...it, object: carryClaim(it.object, cutToPublicFields(it.schema, it.object)) })), all, scrub)
      .map((it) => ({ ...it, object: asShown(it.object, config, it.schema) })); // after the scrub: a link it takes out is not one to open
    // An author learns that a value or key was dropped because it equals a non-public object's slug or id (an ordinary word can collide): a count per item, never the value.
    if (scrub.total) report.scrubbed = { total: scrub.total, items: scrub.items, note: 'values or keys equal to the slug or id of an object that is not public were left out of the public record; rename the object or the value if the word was ordinary' };

    let next = manifest;
    let surfaceItems = items; // what the static API and the pages show: less any entry withheld (below)
    // An entry withheld whole, by slug, type and reason; what the floor left out, by field name and count, never a value (F6);
    // and how many go out without the caveat their mark asks for.
    const sayFloor = ({ dropped, caveat_missing, entries, dropped_links = {}, without_hash = {} }) => {
      if (entries.length) report.withheld = { ...(report.withheld ?? {}), entries: entries.length, entry_details: entries.map(({ slug, type, reason }) => ({ slug, type, reason })) };
      if (Object.keys(dropped).length) report.dropped = dropped;
      if (caveat_missing) report.caveat_missing = caveat_missing;
      if (Object.keys(dropped_links).length) report.dropped_links = dropped_links;
      if (Object.keys(without_hash).length) report.without_hash = without_hash;
    };
    if (at?.did && at?.pds && at?.nsid_authority) {
      // In a store whose file name IS the type (repo-data; what `export` writes into a public plane), an
      // object carries no `type` of its own — the record still must. Defaulted for the record only: the
      // objects on disk are not rewritten.
      const records = items.map((it) => (it.object.type ? it : { ...it, object: { type: it.schema, ...it.object } }));
      const shared = await loadSharedLexicons(config.packs);
      // The types' edition is the library's to ask for (atproto.edition; absent = 1). Edition 2 refers to a record by its address and its
      // hash, and the hashes its pulls kept are beside the cursors: a file that can't be read refuses, as ingest does.
      let second = {};
      if (at.edition === 2) {
        try { second = { hashes: knownHashes(readCursors(dir)), originals: identified, now: deps.now?.() }; }
        catch (e) { return { ok: false, report: { ...report, refused: 'cursors', reason: `${e.message} Nothing was published.` } }; }
      }
      const planWith = (documents) => planPublish({ edition: at.edition, ...second, documents, items: records, all, manifest, did: at.did, authority: at.nsid_authority, shared, publishClaims: config.publish?.claims === true, claimPublisher: config.publish?.claim_publisher,
        stewards: stewardsFor(config, records), requireCaveat: config.publish?.require_caveat === true });
      let plan = planWith(at.edition === 2 ? documentAddresses(null, manifest, at.did) : undefined);
      if (!plan.ok) return { ok: false, report: { ...report, errors: plan.errors } };
      // standard.site (opt-in, docs/CONNECTORS.md §14): each entry also as a site.standard.document. Its plan never blocks the entries;
      // an invalid one is reported (status 'invalid', ok:false) and nothing of it is written.
      const ss = at.standard_site?.enabled === true ? planStandardSite({ items: records, entryPlan: plan, manifest, did: at.did, authority: at.nsid_authority, config, edition: at.edition }) : null;
      // An entry of the second edition names its document: which entries have one is known now, so their records are planned with it.
      if (at.edition === 2 && ss?.ok) plan = planWith(documentAddresses(ss, manifest, at.did));
      if (!plan.ok) return { ok: false, report: { ...report, errors: plan.errors } };
      // A claim whose shared lexicon has no claim marks is withheld by the plan (src/atproto/publish.mjs): counted with the floor's claims, and named.
      // A claim the plan withheld (a shared lexicon without claim marks, a record that does not validate) is withheld everywhere: the
      // static API and the pages must not list a claim the open network does not carry, cut and marked but with no atUri.
      // Line c: an entry the plan withholds for its steward (F9) or, where the library asks, for a caveat not written (F7's switch)
      // is withheld everywhere too: the static API and the pages never show what the open network does not carry.
      if (plan.withheld.length) { const out = new Set(plan.withheld.map((w) => w.id)); surfaceItems = items.filter((it) => !out.has(it.object.id)); }
      const claimsOut = plan.withheld.filter((w) => w.reason.startsWith('claim withheld'));
      const entriesOut = plan.withheld.filter((w) => !w.reason.startsWith('claim withheld'));
      if (claimsOut.length) report.withheld = { ...(report.withheld ?? {}), claims: (report.withheld?.claims ?? 0) + claimsOut.length, claim_details: claimsOut.map(({ slug, type, reason }) => ({ slug, type, reason })) };
      sayFloor({ ...plan, entries: entriesOut });
      // Records on the account that this publish takes down for a reason the plan gives: by type and reason, counted, before anything is applied.
      const down = new Map();
      for (const { type, reason } of plan.delete) if (reason) { const k = `${type}|${reason}`; down.set(k, { type, reason, count: (down.get(k)?.count ?? 0) + 1 }); }
      if (down.size) report.taken_down = [...down.values()];
      // A library that takes the second edition takes a name of its own for it, so every record it had goes out anew under that name
      // and its old copy is deleted: how many, from which name to which. `created` and `deleted` count each of them too.
      if (at.edition === 2) {
        const nameOf = (collection) => collection.slice(0, collection.lastIndexOf('.'));
        const now = new Map(plan.create.map((op) => [op.id, nameOf(op.collection)])); const moved = new Map();
        for (const d of plan.delete) if (d.moved) { const from = nameOf(d.collection); const to = now.get(d.id); const k = `${from}|${to}`; moved.set(k, { from, to, count: (moved.get(k)?.count ?? 0) + 1 }); }
        if (moved.size) report.moved = [...moved.values()];
      }
      const counts = { created: plan.create.length, updated: plan.update.length, deleted: plan.delete.length, skipped: plan.skip.length, ...(plan.orphans.length ? { orphans: plan.orphans.length } : {}) };
      const ssBase = ss?.ok ? { publication: ss.publication.action, created: ss.create.length, updated: ss.update.length, deleted: ss.delete.length, skipped: ss.skip.length, withheld: ss.withheld, warnings: ss.warnings } : null;
      if (ss) report.standard_site = ss.ok ? { status: 'planned', ...ssBase } : { status: 'invalid', errors: ss.errors };
      const password = deps.env.ATPROTO_APP_PASSWORD;
      if (!password) report.atproto = { status: 'not-configured', reason: 'ATPROTO_APP_PASSWORD not set', ...counts };
      else if (dry || !apply) report.atproto = { status: 'planned', ...counts };
      else if (!deps.allowPlaceholderLexicons && Object.values(shared).some((e) => String(e.doc?.id).startsWith('example.'))) {
        // The shipped shared lexicons are placeholders (example.commons.*): they are never written to a live account. Plan mode is unaffected.
        const ids = [...new Set(Object.values(shared).map((e) => e.doc.id).filter((id) => id.startsWith('example.')))].sort();
        return { ok: false, report: { ...report, atproto: { status: 'failed', reason: `refusing to apply: ${ids.join(', ')} ${ids.length > 1 ? 'are' : 'is a'} placeholder lexicon${ids.length > 1 ? 's' : ''} (example.*), never written to a live account. Replace the pack's shared lexicon with the agreed one first.`, ...counts } } };
      }
      else if (items.length === 0 && plan.delete.length > 0) {
        // Never let an unattended apply (close + publish.apply:true) turn an empty/misconfigured selection into a mass delete.
        // A superseded claim is the usual way to get here (src/claims.mjs): say so, so the operator knows it is not a misconfiguration.
        const gone = new Set(all.filter((it) => it.object.claim_status === 'superseded').map((it) => it.object.id));
        const claimsGone = plan.delete.filter((d) => gone.has(d.id)).length;
        const why = claimsGone ? `; ${claimsGone} of the ${plan.delete.length} ${claimsGone === 1 ? 'is a superseded claim' : 'are superseded claims'} (the node now speaks for itself). This guard has no bypass: withdraw the last published record by hand once you are sure` : '';
        return { ok: false, report: { ...report, atproto: { status: 'failed', reason: `refusing to delete every published record: no publishable items were selected (check publish.gate, types_opt_in/out, target and public_use)${why}`, deleted: 0, wouldDelete: plan.delete.length } } };
      } else {
        let applied; let client;
        try {
          client = deps.createClient({ pds: at.pds });
          await client.login({ identifier: at.handle || at.did, password });
          applied = await applyPublish(plan, { client, did: at.did });
        } catch (e) {
          // A login/network failure is a reported failure, not an exception. Nothing is persisted here (applyPublish
          // never returned, so there is no trustworthy manifest); the static surface below still runs from the last
          // persisted manifest, exactly as in plan mode. Never echo the credential.
          report.atproto = { status: 'failed', error: String(e.message).split(password).join('***'), ...counts };
        }
        if (applied) {
          next = manifest.standardSite ? { ...applied.manifest, standardSite: manifest.standardSite } : applied.manifest; // the entry apply rebuilds the manifest; keep the standard.site section
          writeManifest(dir, next); // authoritative record of what is on the PDS: persist before anything that can throw
          report.atproto = { status: applied.failures.length ? 'failed' : 'applied', ...applied.applied, skipped: plan.skip.length, failures: applied.failures };
          if (ss?.ok) {
            try {
              const done = await applyStandardSite(ss, { client, did: at.did, entries: next.objects, now: deps.now });
              next = { ...next, standardSite: done.state };
              writeManifest(dir, next);
              report.standard_site = { ...ssBase, status: done.failures.length ? 'failed' : 'applied', ...done.applied, skipped: ss.skip.length, failures: done.failures };
            } catch (e) { report.standard_site = { ...ssBase, status: 'failed', error: String(e.message).split(password).join('***') }; }
          }
        }
      }
    }
    // No account, so no plan: the floor is asked the same of the files about to be written, and an entry it withholds is in none.
    if (!(at?.did && at?.pds && at?.nsid_authority) && config.publish?.static !== false) {
      const floor = floorReport(items, { config, stewards: stewardsFor(config, items) });
      if (floor.withheld.length) { const out = new Set(floor.withheld.map((w) => w.id)); surfaceItems = items.filter((it) => !out.has(it.object.id)); }
      sayFloor({ ...floor, entries: floor.withheld });
    }
    if (config.publish?.static === false) report.static = 'disabled';
    else if (!dry) {
      try { report.static = await writeStaticSurface({ dir, outDir: config.publish?.static_dir || 'public', items: surfaceItems, allItems: all, manifest: next, config, finder: sel.finder }); }
      catch (e) { report.static = { status: 'failed', error: e.message }; }
      // The publication's verification file (standard.site: /.well-known/site.standard.publication returns the record's AT-URI).
      const pubUri = at?.standard_site?.enabled === true && next.standardSite?.publication?.atUri;
      if (pubUri && report.static.files) {
        try {
          const rel = wellKnownPath(next.standardSite.publication.url);
          const p = join(dir, config.publish?.static_dir || 'public', rel);
          mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, pubUri); report.static.files.push(rel);
        } catch (e) { report.static = { status: 'failed', error: e.message }; }
      }
    }
    else report.static = 'skipped (dry)';
    return { ok: report.atproto.status !== 'failed' && report.static?.status !== 'failed' && !['failed', 'invalid'].includes(report.standard_site?.status), report };
  } },

  // publish.plan: what `close` runs in place of `publish`. It only plans: `publish` run dry, with publish.apply put aside and a
  // client that cannot be made, so no setting or password makes closing send. A canon or a private library has nothing to plan (neither publishes);
  // that is a step not run, with the reason, not a failure. So is one whose
  // record of what is published is another account's, or whose people file or leave-off list is not on this machine: closing
  // sends nothing, so it only says so.
  'publish.plan': { kind: 'exec', write: true, run: async (ctx) => {
    const dir = ctx.dir || '.';
    const config = ctx.config || (ctx.config = loadKmsConfig(dir));
    const { publish = {} } = config;
    const deps = { ...(ctx.deps || {}), createClient: () => { throw new Error('closing never sends'); } };
    const { ok, report: plan } = await OPS.publish.run({ dir, config: { ...config, publish: { ...publish, apply: false } }, deps, flags: { dry: true, apply: false } });
    // A private library has nothing to plan, but its control data is still read here, so closing names malformed cards as it
    // did when this step planned (the selection its preview uses throws on them).
    if (plan.refused === 'private-library') {
      try { await selectPublic({ dir, config, all: fw.getAdapter(config.adapter).list(join(dir, config.target)) }); }
      catch (e) {
        // The control data was read before the one matcher: a people file that can't be read is the step not run, as above.
        if (e?.code === 'PEOPLE_FILE' || e?.code === 'LEAVE_OFF') return { ok: true, notRun: plan.reason };
        if (e?.code !== 'CANON_CONTROL_DATA') throw e;
        return { ok: false, report: { plan: { dry: true, refused: 'canon-control-data', errors: e.errors, reason: 'this knowledge base holds source-system cards or public-use boundaries that are malformed; fix them (the errors name each one).' } } };
      }
    }
    if (['canon', 'private-library', 'other-account-record', 'people-file', 'leave-off'].includes(plan.refused)) return { ok: true, notRun: plan.reason };
    if (!ok) return { ok, report: { plan } };
    const { candidates } = await selectPublic({ dir, config, all: fw.getAdapter(config.adapter).list(join(dir, config.target)) });
    const notes = [];
    if (publish.apply === true) notes.push('publish.apply is set, but closing never sends: run the command when you mean to.');
    const addressProblem = publish.static === false ? null : siteAddressProblem(publish.base_url);
    if (addressProblem && !publish.base_url) notes.push('the public files are not planned: kms.yaml names no site address (publish.base_url)');
    else if (addressProblem) notes.push(`the public files are not planned: ${addressProblem}`);
    return { ok, report: { ready: candidates.length, command: 'org-os-kms publish --apply', ...(notes.length ? { note: notes.join(' ') } : {}), plan } };
  } },

  // ingest.pull: CLI verb only (`org-os-kms ingest`), deliberately NOT bound to any lifecycle event.
  // Fail-soft per connector: a failure is reported (status:'failed', report.failed) and the op still
  // returns ok:true so one bad peer never blocks the rest. --dry stores nothing and never writes a cursor.
  // Cursors are written to data/kms-cursors.json, never to kms.yaml (re-serializing it would drop its comments).
  'ingest.pull': { kind: 'exec', write: true, run: async (ctx) => {
    const dir = ctx.dir || '.';
    const config = ctx.config || (ctx.config = loadKmsConfig(dir));
    // A public plane holds only what its canon exported through the gate; ingesting into it would put ungated
    // objects one `publish` away from the world.
    if (planeRole(config) === 'public') {
      return { ok: false, report: { connectors: [], failed: 0, refused: 'public-plane', error: 'this instance is a public plane: it receives only what its canon exports. Ingest in the canon.' } };
    }
    const registry = ctx.deps?.registry || mergeConnectors(await loadPackConnectors(config.packs));
    const dry = ctx.flags?.dry === true;
    const only = ctx.flags?.connector;
    // A bare `--connector` (parsed as true) or an empty value must never silently widen the run to every connector.
    if (ctx.flags && 'connector' in ctx.flags && only !== undefined && (typeof only !== 'string' || !only.trim())) {
      return { ok: false, report: { connectors: [], failed: 0, error: '--connector needs a name (usage: --connector <name>)' } };
    }
    const target = join(dir, config.target);
    const declared = config.connectors || [];
    if (typeof only === 'string' && !declared.some((d) => d.name === only)) {
      return { ok: true, report: { connectors: [], failed: 0, warning: `no declared connector named ${only}` } };
    }
    const shared = { self: config.atproto?.did, nsid_authority: config.atproto?.nsid_authority, pds: config.atproto?.pds, ...(config.atproto?.edition === 2 ? { edition: 2 } : {}) };
    const report = { connectors: [], failed: 0 };
    let stored;
    try { stored = readCursors(dir); } catch (e) { return { ok: false, report: { connectors: [], failed: 0, error: e.message } }; }
    const keys = cursorKeys(declared);
    // ctx.now: ISO timestamp for the reads sidecar (injected by tests); the clock is read only here, at the op edge.
    const at = ctx.now || new Date().toISOString();
    const outcomes = []; // [key, error|null], written to the reads sidecar after the loop (status only: it never changes an outcome)
    const normalize = (c) => (c == null || (typeof c === 'object' && !Array.isArray(c) && Object.keys(c).length === 0)) ? null : c;
    const cursorChanges = {}; // sidecar key -> new cursor, merged into a FRESH read of the sidecar after the (slow) network pulls
    for (let i = 0; i < declared.length; i++) {
      const decl = declared[i];
      if (typeof only === 'string' && decl.name !== only) continue;
      try {
        // a sidecar entry wins; a kms.yaml `cursor:` only seeds a connector that has none yet
        const current = keys[i] in stored ? stored[keys[i]] : (decl.cursor ?? null);
        const r = await fw.runConnector(getConnector(decl.name, registry), { config: { ...shared, ...(decl.config || {}) }, cursor: current, adapter: config.adapter, target, dry });
        if (!dry && JSON.stringify(normalize(r.cursor)) !== JSON.stringify(normalize(current))) cursorChanges[keys[i]] = r.cursor ?? null;
        outcomes.push([keys[i], null]);
        report.connectors.push({ name: decl.name, status: 'ok', dry: r.dry, pulled: r.pulled, candidates: r.candidates, stored: r.stored, updated: r.updated, unchanged: r.unchanged,
          collisions: r.collisions, collided: r.collided ?? [], invalid: r.invalid ?? [], retractions: r.retractions, errors: r.errors, ...(r.unverified ? { unverified: r.unverified } : {}) });
      } catch (e) {
        if (e.code === 'NOT_IMPLEMENTED') report.connectors.push({ name: decl.name, status: 'not-implemented' });
        else {
          report.failed++; report.connectors.push({ name: decl.name, status: 'failed', error: e.message });
          outcomes.push([keys[i], e.message]);
        }
      }
    }
    if (!dry && Object.keys(cursorChanges).length) writeCursors(dir, cursorChanges);
    if (!dry) {
      try { for (const [key, error] of outcomes) recordRead(dir, key, { at, error }); }
      catch (e) { report.reads_warning = `data/kms-reads.json not updated: ${e.message}`; } // a malformed sidecar is left as is, never overwritten
    }
    return { ok: true, report };
  } },

  // claims.reconcile: CLI verb only (`org-os-kms claims reconcile`), bound to no lifecycle event. Supersedes ReFi DAO's claim of a node
  // once the node's own record has been ingested; the next `publish` then removes the claim. --dry changes nothing.
  'claims.reconcile': { kind: 'exec', write: true, run: (ctx) => reconcileClaims({ dir: ctx.dir || '.', config: ctx.config, dry: ctx.flags?.dry === true }) },

  // certified.draft: CLI verb only, bound to no lifecycle event. Writes a node's update as a Certified feed record to renders/certified-updates/
  // for the node's own session to put. It takes no client and never logs in; off unless publish.certified_drafts is true.
  'certified.draft': { kind: 'exec', write: false, run: (ctx) => exportUpdateDrafts({ dir: ctx.dir || '.', config: ctx.config, now: ctx.now }) },

  // skill directives — judgment ops the agent runs; the executor collects them.
  'csis-review': { kind: 'skill', skill: 'csis-review' },
  'emit-contributions': { kind: 'skill', skill: 'register-source' },
};
