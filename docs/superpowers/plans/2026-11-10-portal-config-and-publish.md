# Portal config file and one-command publish (P1 + P3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A portal is a config file (`portals/<name>.yaml`) that `portal build <name>` turns into a clean static site, and `portal publish <name> --audience members` folds the hand-run RKC share steps into one guarded command.

**Architecture:** The config is read on the server (`server/portal/config.ts`), narrows what the existing builder takes in (`scope.ts`), and travels to the page inside the model as `model.portal` (`PortalSettings`), which replaces every RKC constant in the page code with a setting. Publishing is build → clean (`sanitise.ts`, ported from the RKC share's `sanitise.mjs`) → assemble (`site.ts`, `middleware.ts`) → deploy (`publish.ts`, wrangler behind an injected function) → login checks → link. Everything after "build the model" is new; the model builder and the page change only where a constant becomes a setting.

**Tech Stack:** TypeScript (tsx), React 19 SSR for tests, vitest, `yaml`, Hono routes, Cloudflare Pages Functions (plain JS module generated as text), wrangler via `npx` (never run in this plan).

**Spec:** `docs/agent-plans/2026-11-10-portals-made-easy.md` §P1 and §P3 (a strategic plan; no separate spec exists, so it is the spec). Starting implementation for P3: the RKC share pipeline (sanitiser, Pages middleware, manual steps), reproduced in Tasks 5–7 below; executors do not need the original.

## Global Constraints

- The RKC portal must render the same from its config as it does today: for the RKC demo data, the config-built model equals today's model (ignoring the new `portal` key) and the server-rendered HTML is byte-identical, for both `members` and `public`. The controller checks this against a golden taken before Task 1; implementers keep every existing portal test green without changing its expectations (only imports and fixture `portal` blocks may change).
- Never deploy, push, merge, open a PR or publish. `portal publish` is only ever run with `--dry-run` or in tests against fakes. Never run `wrangler`.
- Credentials never in the repo, files, test output or logs. The login check reads `PORTAL_SHARE_USER` / `PORTAL_SHARE_PASS` from the environment at run time; the Pages middleware reads the host secrets `SHARE_USER` / `SHARE_PASS` (the names the live project already uses). Tests use fakes.
- A person handle never appears in output (model, site files, logs, error messages). Never print a people file.
- The repo is public: no `~/…` home paths, local worktree paths, or private repo names in committed files.
- No new runtime dependency. Do not edit files outside `packages/admin/`, `docs/`, and the root `package.json` (`portal` script only).
- Type check: `npx tsc --noEmit -p .` in `packages/admin`. Focused tests: `npx vitest run <files>` in `packages/admin`. The full admin suite runs only through the operator's heavy-run lock (controller only, once at the end).
- No field renames in the model (`othersInRkc` keeps its name): model equality is the acceptance test.
- Commit after each task; conventional messages (`feat(portal): …`, `test(portal): …`).

## Review Focus

1. **A config with a typo** (unknown view, toggle or kind, a centre that is not `organization/<slug>`, or a centre the canon does not hold) must fail with the file and the bad value named, never fall back to defaults. Pinned in Task 1 (shape) and Task 4 (centre in canon).
2. **A person handle inside free text** (a project line, a caveat, a connection source) in the members model must stop the build before any file is written, and the error must not repeat the handle. Pinned in Task 5 and Task 6.
3. **A Pages project without its login secrets** (or with a short password) must refuse every path, not serve the members' model open. Pinned in Task 6 (middleware tests).
4. **A deploy that succeeds but leaves a path open** (200 without login) must make `publish` exit non-zero, name the path, and not present the link as ready. Pinned in Task 7.
5. **Building before the app is built** (no `app/dist/index.html`) must fail with how to fix it, not assemble a site with no page. Pinned in Task 6.

---

## File map

| File | Responsibility |
|---|---|
| `app/src/portal/settings.ts` (new) | `PortalSettings` (what the page reads), its defaults, `portalSettings(model)`, `centreOrganisation` (moved from `rimModel.ts`) |
| `app/src/portal/portal.ts` | `PortalModel.portal?`, `portalSections` follows `views`, `jointRows` takes the matching slugs, `RKC_ID` removed |
| `app/src/portal/{rimModel,RimRadial,board,MapPlate,Docs,Funding,PortalPage}.ts(x)` | read settings instead of RKC constants |
| `app/src/test/fixtures/house/{portalNetwork,portalRim}.ts` | gain the RKC `portal` block so existing expectations hold |
| `server/portal/config.ts` (new) | `portals/<name>.yaml`: parse, validate, list |
| `server/portal/scope.ts` (new) | which canon entries a portal takes in (`include`/`exclude`/`depth`) |
| `server/portal/build.ts`, `routes.ts` | build from a config; `?portal=<name>` |
| `server/portal/people.ts` | `handlesOf` |
| `server/portal/sanitise.ts` (new) | clean the model, refuse on leaks |
| `server/portal/middleware.ts` (new) | the Pages middleware's source, per audience |
| `server/portal/site.ts` (new) | assemble the static site; `buildPortalSite` (model → clean → assemble) |
| `server/portal/publish.ts` (new) | `publishPortal`, `wranglerDeploy`, the login checks |
| `scripts/portal.ts` (new) | the `portal build` / `portal publish` CLI |
| `docs/PORTALS.md` (new, repo root `docs/`) | operator guide: config reference, build, publish, one-time host setup |

All paths below are relative to `packages/admin/` unless they start with `docs/` or are the root `package.json`.

---

### Task 1: The portal config file and the page's settings type

**Files:**
- Create: `app/src/portal/settings.ts`, `app/src/portal/settings.test.ts`, `server/portal/config.ts`, `tests/portal/config.test.ts`
- Modify: `app/src/portal/portal.ts` (add `portal?: PortalSettings` to `PortalModel`, typed import only)

**Interfaces:**
- Produces (`app/src/portal/settings.ts`, imports only *types* from `portal.ts`):
  - `export const PORTAL_VIEWS = ['board', 'network', 'funding', 'docs', 'participate'] as const; export type PortalViewId = typeof PORTAL_VIEWS[number]`
  - `export const BOARD_TOGGLES = ['docs', 'calls', 'funds'] as const; export type BoardToggle = typeof BOARD_TOGGLES[number]`
  - `export interface PortalSettings { name: string; centre: string; short?: string; confirm?: string; views: PortalViewId[]; board?: { toggles?: BoardToggle[] }; funding?: { matching?: string[] }; docs?: { first?: string[] } }`
  - `export const DEFAULT_CONFIRM = 'Dashed = not yet confirmed. If it’s yours, tell the people who keep this portal whether it’s right.'`
  - `export interface ResolvedSettings { centre: PortalOrganisation | undefined; short: string; confirm: string; views: PortalViewId[]; toggles: BoardToggle[]; matching: string[]; docsFirst: string[] }`
  - `export function centreOrganisation(model: PortalModel): PortalOrganisation | undefined` — the organisation whose id is `model.portal?.centre`, else the one whose name matches `model.org.name` (the existing `same()` comparison in `rimModel.ts` moves here with it).
  - `export function portalSettings(model: PortalModel): ResolvedSettings` — defaults when `model.portal` (or a field) is absent: `short` = centre's name, else `model.org.name`; `confirm` = `DEFAULT_CONFIRM`; `views` = `[...PORTAL_VIEWS]`; `toggles` = `[...BOARD_TOGGLES]`; `matching` = `[]`; `docsFirst` = `[centre.id, centre.partOf.id]` (those present).
- Produces (`server/portal/config.ts`):
  - `export const PORTALS_DIR = 'portals'`
  - `export interface PortalScope { include?: { kinds?: string[]; ids?: string[]; depth?: number }; exclude?: { kinds?: string[]; ids?: string[] } }`
  - `export interface PublishTarget { host: 'cloudflare-pages'; project: string; branch: string; url: string }`
  - `export type Audience = 'public' | 'members'`
  - `export interface PortalConfig { name: string; settings: PortalSettings; scope: PortalScope; audiences: Record<Audience, { publish: boolean }>; copy: { title?: string; headline?: string; sections?: Partial<Record<PortalSectionId, string>>; leads?: Partial<Record<PortalSectionId, string>> }; publish?: PublishTarget }`
  - `export class PortalConfigError extends Error {}` — message always starts `portals/<name>.yaml: ` (or the given file label).
  - `export function parsePortalConfig(text: string, name: string, file = \`portals/${name}.yaml\`): PortalConfig`
  - `export function readPortalConfig(repo: string, name: string): PortalConfig` (missing file → `PortalConfigError` "`no such portal`")
  - `export function listPortals(repo: string): string[]` — names of `portals/*.yaml`, sorted; `[]` when the directory is absent.

The YAML shape (top-level keys; any other key is an error):

```yaml
centre: organization/regen-knowledge-commons   # required, organization/<slug>
include: { kinds: [project, call], ids: [project/x], depth: 2 }   # optional
exclude: { kinds: [idea], ids: [project/y] }                       # optional
views: [board, network, funding, docs, participate]                # optional; default all, this order
board: { toggles: [docs, calls, funds] }                           # optional
funding: { matching: [funding-commons, weave] }                    # optional, project slugs
docs: { first: [organization/a, organization/b] }                  # optional
audiences: { members: { publish: true }, public: { publish: false } }  # optional; default both false
copy: { title: …, headline: …, short: RKC, confirm: "…", sections: { network: … }, leads: { network: … } }
publish: { host: cloudflare-pages, project: river-portal, branch: main, url: https://river-portal.pages.dev }
```

`copy.short` and `copy.confirm` become `settings.short` / `settings.confirm`; `settings.name` is the file's name. Kinds allowed in `include`/`exclude`: `project, call, idea, opportunity, document, proposal, fund, organization`. A name must match `/^[a-z0-9][a-z0-9-]*$/`.

- [ ] **Step 1: Write the failing tests**

`tests/portal/config.test.ts`:
- `parses the full shape` — the YAML above parses to `settings: { name: 'rkc', centre: 'organization/regen-knowledge-commons', short: 'RKC', confirm: …, views: [...], board: { toggles: [...] }, funding: { matching: ['funding-commons', 'weave'] }, docs: { first: [...] } }`, `audiences.members.publish === true`, `publish.project === 'river-portal'`.
- `fills defaults` — `centre: organization/a` alone → `views` equals `['board','network','funding','docs','participate']`, `audiences` both `{ publish: false }`, `scope` `{}`, no `publish`.
- `names the file and the bad value` — each of these throws `PortalConfigError` whose message contains `portals/t.yaml` and the bad value: `views: [board, map]` ("map"), `board: { toggles: [people] }` ("people"), `include: { kinds: [person] }` ("person"), `include: { depth: -1 }` ("-1"), `centre: project/x` ("project/x"), `colour: blue` ("colour"), `publish: { host: netlify, … }` ("netlify"), `publish.url: http://x` ("http://x"), YAML syntax error.
- `lists and reads from portals/` — in a temp dir with `portals/b.yaml` and `portals/a.yaml`: `listPortals` → `['a','b']`; `readPortalConfig(dir,'zzz')` throws containing `no such portal`; `listPortals` on a dir without `portals/` → `[]`.

`app/src/portal/settings.test.ts` (use `PORTAL_NETWORK_MEMBERS` from `test/fixtures/house/portalNetwork.ts`, with its `portal` key deleted for the defaults case):
- `defaults: the centre is the org of the portal's own name` — `short` = that org's name; `confirm` = `DEFAULT_CONFIRM`; `views` = all five; `matching` `[]`; `docsFirst` = `[centre.id, centre.partOf.id]`.
- `a settings block wins` — `portal: { name: 'x', centre: <another org id in the fixture>, short: 'OC', views: ['docs'] }` → `centre.id` is that org, `short` `'OC'`, `views` `['docs']`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/portal/config.test.ts app/src/portal/settings.test.ts` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `settings.ts` and `config.ts`**, and add `portal?: PortalSettings` to `PortalModel` with a one-line doc comment ("the portal config's settings, when the model was built from one; the page reads them through `portalSettings`"). Parse with `yaml`'s `parse`. Keep `rimModel.ts` re-exporting `centreOrganisation` (`export { centreOrganisation } from './settings.ts'`) so its importers are untouched in this task.

- [ ] **Step 4: Run them to see them pass; type check**

Run: `npx vitest run tests/portal/config.test.ts app/src/portal/settings.test.ts && npx tsc --noEmit -p .` — Expected: PASS, 0 errors.

- [ ] **Step 5: Commit** — `feat(portal): portals/<name>.yaml — the portal config and the page's settings`

---

### Task 2: The page reads its settings, not RKC constants

**Files:**
- Modify: `app/src/portal/portal.ts` (remove `RKC_ID`; `portalSections`; `jointRows`), `rimModel.ts`, `RimRadial.tsx`, `board.ts`, `MapPlate.tsx`, `Docs.tsx`, `Funding.tsx`, `PortalPage.tsx`
- Modify: `app/src/test/fixtures/house/portalNetwork.ts`, `app/src/test/fixtures/house/portalRim.ts` (add `RKC_SETTINGS` and set `portal: RKC_SETTINGS` on every network model they export)
- Test: `app/src/portal/settings.page.test.tsx` (new, `// @vitest-environment node`)

**Interfaces:**
- Consumes: Task 1's `portalSettings`, `centreOrganisation`, `PortalSettings`, `PORTAL_VIEWS`, `BoardToggle`.
- Produces:
  - `export const RKC_SETTINGS: PortalSettings` in `portalNetwork.ts` = `{ name: 'rkc', centre: 'organization/regen-knowledge-commons', short: 'RKC', confirm: 'Dashed = not yet confirmed. If it’s yours, tell Luiz in the RKC chat (or at the next sync) whether it’s right.', views: ['board','network','funding','docs','participate'], funding: { matching: ['funding-commons','weave'] }, docs: { first: ['organization/regen-knowledge-commons','organization/regen-coordination'] } }` (exact strings: they are today's).
  - `jointRows(joint, projects = [], matching: readonly string[] = [])` — the matching slugs replace the literal `['funding-commons', 'weave']`.
  - `docGroups(documents, projects = [], organisations = [], first: readonly string[] = [])` — rank = index in `first` of the first org the document is of (via `ofOrg`), else `first.length` (then A–Z by `of.name`), else `first.length + 1` for no `of`. With `first = [RKC, RC]` this is today's 0/1/2/3.
  - `export const peopleNode = (short: string) => \`People of the ${short}\`` in `rimModel.ts`, replacing `PEOPLE_NODE`; `rimModel(model)` names the node with `peopleNode(portalSettings(model).short)`. RimRadial's copy that says "the RKC" says `the ${short}` instead (lines that today read "Who carries the RKC’s other ties…", "inside the RKC and beyond it", "Inside the RKC", "Nothing inside the RKC on record yet.", the people box `aria-label`, the announce lines).
  - `MapPlate` draws `portalSettings(model).confirm` where it drew `BOARD_CONFIRM` (remove the constant) and only the toggles in `settings.toggles` (in `BOARD_EXTRAS` order); `rimModel.ts`'s `centreId` fallback `?? RKC_ID` becomes `?? ''`.
  - `portalSections(model, now)`: the network section ids (`network`, `funding`, `docs`, `participate`) are drawn only when in `views`, in `views`' order, filling the slots `ORDER` gives those four ids in sequence (unused slots dropped); `who`, `fund`, `treasury`, `decisions`, `writing` keep their place and rules. `PortalPage` draws the board plate only when `views` holds `board` (and today's condition holds).

- [ ] **Step 1: Write the failing tests** (`settings.page.test.tsx`, rendering `PortalPage` with `renderToString`, `FIXED_NOW` from `test/fixtures/parts.ts`, starting from `PORTAL_NETWORK_MEMBERS`):
  - `the RKC settings render today's copy` — output contains `People of the RKC` and `tell Luiz in the RKC chat`.
  - `another centre's settings say its own name` — `portal: { ...RKC_SETTINGS, name: 'oc', short: 'OC', confirm: 'Ask the OC stewards.' }` → contains `People of the OC` and `Ask the OC stewards.`; contains none of `People of the RKC`, `inside the RKC`, `Inside the RKC`, `tell Luiz`.
  - `views decide which sections are drawn and in what order` — `views: ['docs','network']` → `portalSections(model).map(s => s.id)` equals `['docs','network']` with `no` `'01','02'`, and the HTML has no `portal-plate` class; `views: ['board','network']` → sections `['network']`, plate present.
  - `toggles decide which board toggles exist` — `board: { toggles: ['docs'] }` → the plate's toggle buttons are exactly `[Docs & artifacts]` (read their text from the HTML).
  - `matching names the joint-fundraising projects` — `jointRows(joint, projects, [])` has only the container row; with `['weave']`, the container then the `weave` project.
  - `docs first` — `docGroups(docs, projects, orgs, ['organization/regen-coordination'])` puts RC's documents before the RKC's within a kind.

- [ ] **Step 2: Run to see them fail** — `npx vitest run app/src/portal/settings.page.test.tsx` → FAIL.

- [ ] **Step 3: Make the changes listed under Interfaces.** Add `portal: RKC_SETTINGS` to every network model in the two fixture files (they stand for the RKC portal; their expectations stay as they are). Callers of `jointRows` and `docGroups` pass `portalSettings(model).matching` / `.docsFirst`; `Funding` and `Docs` take them as a new prop (`matching`, `first`). Grep `app/src` for `RKC_ID`, `PEOPLE_NODE`, `BOARD_CONFIRM`, `'funding-commons'`, `REGEN_COORDINATION`: none remain outside fixtures and tests. Comments that explain the RKC as the example may stay; code may not depend on it. The two tests that import a removed constant (`rimModel.test.ts`, `PortalPage.test.tsx`) switch to the same value from the fixture: `peopleNode(RKC_SETTINGS.short!)`, `RKC_SETTINGS.confirm`, `RKC_SETTINGS.centre` — the asserted strings do not change.

- [ ] **Step 4: Run the portal, map and design tests and type check**

Run: `npx vitest run app/src/portal app/src/map app/src/design app/src/App.portal.test.tsx tests/portal && npx tsc --noEmit -p .` — Expected: all PASS with no edited expectation; 0 type errors.

- [ ] **Step 5: Commit** — `feat(portal): the page reads the portal's settings — centre, short name, confirm line, views, toggles`

---

### Task 3: Which entries a portal takes in

**Files:**
- Create: `server/portal/scope.ts`, `tests/portal/scope.test.ts`

**Interfaces:**
- Consumes: `PortalScope` (Task 1).
- Produces:
  - `export interface ScopedEntry { schema: string; slug: string; o: Record<string, unknown> }`
  - `export const SCOPE_KINDS = ['project','call','idea','opportunity','document','proposal','fund','organization'] as const`
  - `export function inScope(entries: readonly ScopedEntry[], scope: PortalScope, centre: string): (schema: string, slug: string) => boolean`

Rules (an entry's id is `<schema>/<slug>`):
- An entry of a `SCOPE_KINDS` kind is in when (a) `include.kinds` is absent or holds its kind, or `include.ids` holds its id; and (b) `include.depth` is absent, or its relation distance from `centre` is ≤ `depth`, or `include.ids` holds its id; and (c) neither `exclude.kinds` holds its kind nor `exclude.ids` its id. `exclude` always wins.
- A `relationship-record` is in when its `subject` and its `object` (both ids) are in.
- Any other schema is in (the builder ignores what it does not draw).
- Distance: breadth-first over undirected edges from these fields (values are slugs unless they already hold a `type/slug` id): `project.home`, `project.moving_to` → organization; `project.hatched_from` (`idea/<slug>` form only) → idea; `organization.part_of`, `organization.proposed_container` → organization; `call.host`, `idea.home` → organization; `document.of`, `fund.of` → organization if the canon has that organization slug, else project; `proposal.opportunity` → opportunity; `proposal.centred_on[]` → project; `proposal.partners[]` → organization; `opportunity.fits[]` → project; `relationship-record` subject ↔ object. The centre is at distance 0.

- [ ] **Step 1: Write the failing tests** with synthetic entries (centre `organization/c`; `organization/p` with `c.part_of: p`; `project/a` home `c`; `project/b` home `p`; `organization/far` linked to `p` by a relationship record; `project/z` home `far`; `call/k` host `c`; `idea/i` home `far`):
  - `no scope takes in everything` — every id → true.
  - `depth counts relation hops from the centre` — `depth: 1` → `c`, `p`, `a`, `k` true; `b`, `far`, `z`, `i` false. `depth: 2` → adds `b`, `far`; `z`, `i` false.
  - `kinds narrow; ids add back` — `include: { kinds: ['project'], ids: ['call/k'] }` → `a`, `b`, `z`, `k` true; `organization/c` false, `idea/i` false.
  - `exclude wins` — `include: { ids: ['project/a'] }, exclude: { ids: ['project/a'] }` → `a` false; `exclude: { kinds: ['call'] }` → `k` false.
  - `a relationship record follows its two ends` — the `p`↔`far` record is in with no scope, out with `depth: 1`.

- [ ] **Step 2: Run to see them fail** — `npx vitest run tests/portal/scope.test.ts` → FAIL.
- [ ] **Step 3: Implement `inScope`.**
- [ ] **Step 4: Run to see them pass; type check.**
- [ ] **Step 5: Commit** — `feat(portal): a portal's scope — include, exclude, depth from the centre`

---

### Task 4: Build the model from a config

**Files:**
- Modify: `server/portal/build.ts`, `server/portal/routes.ts`
- Test: `tests/portal/build.config.test.ts` (new; reuse `tests/portal/fixture.ts`; each test writes its own `portals/<name>.yaml` into its temp instance — the shared fixture gains no `portals/`)

**Interfaces:**
- Consumes: `readPortalConfig`, `listPortals`, `PortalConfig`, `PortalConfigError` (Task 1); `inScope`, `ScopedEntry` (Task 3).
- Produces:
  - `buildPortalModel(repo: string, opts: { view: 'public' | 'members'; now?: string; portal?: string | PortalConfig }): Promise<PortalModel | null>` — `portal` a name → `readPortalConfig`; a `PortalConfig` → used as given (the CLI's `--config` and the controller's acceptance pass one); absent → the instance's portals: none → no config (today's build exactly, no `portal` key), otherwise the first of `listPortals(repo)`.
  - With a config: the centre must be an organisation in the canon, else `HttpError(409, '<file>: the centre <id> is not in the canon')`; a `PortalConfigError` becomes `HttpError(404)` when it says `no such portal`, else `HttpError(409)`, keeping its message.
  - Scope: `const keep = inScope(<all entries as ScopedEntry>, config.scope, config.settings.centre)`; `selected` is filtered by `keep` in both views; wherever the members' view uses every canon organisation (`organisations`, `orgInView`, the joint-fundraising `holder`) it uses the canon organisations `keep` holds. `canonOrgs` stays whole for naming references.
  - Copy: `copy.title` → `org.name`, `copy.headline` → `org.tagline`, `copy.sections` → `sectionNames`, `copy.leads` → `leads`. `model.portal = config.settings`.
  - `routes.ts`: both routes read an optional `?portal=<name>` and pass it on.

- [ ] **Step 1: Write the failing tests**
  - `a config with no scope or copy builds today's model, plus its settings` — for `view` in `public`, `members`: `const { portal, ...rest } = await buildPortalModel(dir, { view, now: PORTAL_NOW, portal: 'test' })`; `rest` toEqual the build of the same instance with no `portals/` dir; `portal` equals the config's settings. (Config: `centre: organization/home-a`.)
  - `the only config is used when none is named` — with `portals/test.yaml` present, a build without `portal` has `portal.name === 'test'`; with `portals/a.yaml` and `portals/b.yaml`, `'a'`.
  - `scope narrows both views` — `exclude: { ids: [project/alpha] }` → no `project/alpha` in `projects`, in any `connections[].to`, `fits`, organisation `projects`, either view. `include: { depth: 1 }` from `home-a` → no project whose home is not `home-a` (check against the fixture's homes).
  - `copy lands in the model` — `copy: { title: 'Test portal', headline: 'One line.', sections: { network: 'Map' }, leads: { docs: 'Our docs.' } }` → `org.name`, `org.tagline`, `sectionNames.network`, `leads.docs`.
  - `a centre the canon does not hold is refused` — `centre: organization/nowhere` → rejects with message containing `portals/test.yaml` and `organization/nowhere`.
  - `routes take ?portal=` — mount `mountPortal` on a Hono app over the instance (as `build.test.ts` does); `/api/portal/members?portal=test` → 200 with `portal.name 'test'`; `?portal=nope` → 404.
  - Every model built in this file: `JSON.stringify` contains none of `HANDLES`.

- [ ] **Step 2: Run to see them fail** — `npx vitest run tests/portal/build.config.test.ts` → FAIL.
- [ ] **Step 3: Implement the changes under Interfaces.**
- [ ] **Step 4: Run the portal server tests and type check** — `npx vitest run tests/portal && npx tsc --noEmit -p .` → PASS (the existing `build.test.ts` unchanged), 0 errors.
- [ ] **Step 5: Commit** — `feat(portal): build the model from portals/<name>.yaml — scope, copy, settings`

> **Controller checkpoint after Task 4 (not a subagent step):** run the acceptance script (`.superpowers/portals-easy/acceptance.ts`, gitignored) with the RKC config against the demo instance; members and public must match the golden (model minus `portal`, and SSR HTML) exactly. A mismatch goes back to Task 2 or 4 as a fix round.

---

### Task 5: Clean the model and refuse on a leak

**Files:**
- Create: `server/portal/sanitise.ts`, `tests/portal/sanitise.test.ts`
- Modify: `server/portal/people.ts` (add `handlesOf`)

**Interfaces:**
- Produces:
  - `export function handlesOf(file: PeopleFile): string[]` (people.ts) — each person's `handle`, trimmed, non-empty.
  - `export interface CleanStats { blankedSources: number; droppedSources: number; droppedGroup: { id?: string; url?: string }[] }`
  - `export const FORBIDDEN = ['repos/', 'consent_note', 'home_record', 'handle', 'full_name', 'affiliation', 'syncs_joined', 'last_joined', 'additional_provenance'] as const`
  - `export function cleanModel(model: unknown): CleanStats` — in place: every object's `source` that is not an http(s) URL becomes `''` (counted when it was non-empty); every `sources` array keeps only http(s) URLs; every array drops each object item that has an `access` key whose value is not `'open'` (recorded with its `id` and `url`).
  - `export function leaks(model: unknown, stats: CleanStats, handles: readonly string[]): string[]` — problems, in this order: `forbidden substring <s>` for each `FORBIDDEN` string in the JSON; `not open: <id>` for any object left with a non-open `access`; `dropped group entry still named: <id or url>` when a dropped entry's id or url is still a whole JSON string value; one `a person handle appears (<n> hits)` line when any handle of ≥ 2 characters occurs bounded by non-alphanumerics (`(?<![A-Za-z0-9])…(?![A-Za-z0-9])`, regex-escaped). A problem line never contains a handle.
  - `export class SanitiseError extends Error { problems: string[] }`
  - `export function sanitise(model: PortalModel, people: PeopleFile): { json: string; stats: CleanStats }` — deep-copies, cleans, checks; throws `SanitiseError` when there are problems, or when `people.people.length > 0` and `handlesOf` is empty ("no handles to check against"). Message: `the model is not safe to publish: <problems joined by '; '>`.

- [ ] **Step 1: Write the failing tests**
  - `drops group documents and keeps open ones` — documents `open-doc` (open), `council-notes` (group), `no-access-word` (members) → only `open-doc` left; no problems.
  - `blanks text sources and keeps URL sources` — a connection `source: 'a meeting title'` → `''`, `blankedSources 1`; `sources: ['https://a.example', 'repos/x.md']` → `['https://a.example']`, `droppedSources 1`.
  - `a group entry outside an array is refused` — `{ documents: { only: { id: 'document/stuck', access: 'group' } } }` → a `not open: document/stuck` problem.
  - `a dropped group entry still named elsewhere is refused` — group doc url `https://g.example` also at `note.href` → a `dropped group entry still named` problem.
  - `a handle in free text is refused without repeating it` — people with handle `h-q7`; a project `line: 'with h-q7 on it'` → `sanitise` throws `SanitiseError`; `String(err)` and `err.problems.join()` do not contain `h-q7`; `'h-q7x'` in text does not count (boundary).
  - `forbidden substrings are refused` — a model holding `{ consent_note: 'x' }` → `forbidden substring consent_note`.
  - `a people file with people and no handles is refused`.
  - `the fixture instance's members model is safe` — build it (`tests/portal/fixture.ts`), `sanitise(model, readPeople(dir, 'data/private/people.yaml'))` does not throw and its JSON contains none of `HANDLES`.

- [ ] **Step 2: Run to see them fail.** `npx vitest run tests/portal/sanitise.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to see them pass; type check.**
- [ ] **Step 5: Commit** — `feat(portal): clean the model and refuse to publish a leak`

---

### Task 6: Assemble the static site — `portal build`

**Files:**
- Create: `server/portal/middleware.ts`, `server/portal/site.ts`, `scripts/portal.ts`, `tests/portal/site.test.ts`, `tests/portal/middleware.test.ts`
- Modify: `package.json` (admin: `"portal": "tsx scripts/portal.ts"`), root `package.json` (`"portal": "npm run portal --prefix packages/admin --"`)

**Interfaces:**
- Consumes: Task 4's `buildPortalModel(…, { portal })`, `parsePortalConfig`/`readPortalConfig`; Task 5's `sanitise`, `readPeople`.
- Produces:
  - `export function middlewareSource(opts: { audience: Audience; realm: string }): string` — a Pages Functions module (`export async function onRequest({ request, env, next })`). Both audiences: only GET/HEAD (else 405); `/api/portal` (and, for members, `/api/portal/members`) answer `api/portal.json` from `env.ASSETS` as `application/json`; `/` redirects 302 to the page. **members:** before anything else, HTTP Basic against `env.SHARE_USER`/`env.SHARE_PASS`, compared by SHA-256 digest with a constant-time loop; refused (401, `WWW-Authenticate: Basic realm="<realm>", charset="UTF-8"`) when either secret is missing, the password is shorter than 16 characters, or the header differs; `/portal` without `view=members` redirects to `/portal?view=members`; every response carries `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`. **public:** no login; `/api/portal/members` → 404; responses carry `Referrer-Policy: no-referrer` only. The realm is embedded with `JSON.stringify`.
  - `export function assembleSite(opts: { json: string; audience: Audience; appDist: string; out: string; realm: string }): string[]` — refuses (`Error`) when `appDist/index.html` is missing ("the app is not built: run `npm run build` in packages/admin") or when `out` exists and is not empty; writes `portal.html` (the app's `index.html`), `assets/**` (copied), `api/portal.json`, `_headers` (members: the three headers above for `/*`; public: `Referrer-Policy: no-referrer`), `robots.txt` (members `User-agent: *\nDisallow: /\n`; public `User-agent: *\nAllow: /\n`), `functions/_middleware.js`; returns the written paths, relative, sorted.
  - `export async function buildPortalSite(opts: { repo: string; name?: string; config?: PortalConfig; audience: Audience; appDist: string; out: string; now?: string }): Promise<{ out: string; files: string[]; stats: CleanStats; config: PortalConfig | null }>` — model (`view` = audience) → `sanitise` (people path: `kms.yaml` `portal.people`, read with `readPeople`) → `assembleSite`; realm `"<org name> portal (members preview)"` for members, `"<org name> portal"` for public. Nothing is written when the model is refused.
  - `export function parsePortalArgs(argv: string[]): { command: 'build' | 'publish'; name?: string; audience: Audience; repo: string; config?: string; out?: string; dryRun: boolean }` (in `scripts/portal.ts`, exported for tests; `--audience` default `members`; `--repo` default `INIT_CWD` then cwd; unknown flag or command → throws with a usage line).
  - CLI `build`: default `--out` a fresh `mkdtemp(join(tmpdir(), 'org-os-portal-'))`; `appDist` = `app/dist` of this package; prints the out dir, the file count and the clean stats (counts only); exit 1 with the message on any error.

- [ ] **Step 1: Write the failing tests**
  - `middleware.test.ts` (write `middlewareSource(...)` to a temp `.mjs`, `import()` it, call `onRequest` with a `Request`, a fake `env` (`ASSETS.fetch` returning `new Response('{"ok":1}')`) and `next` returning `new Response('page')`):
    - members, no header → 401 with the realm in `WWW-Authenticate`; wrong password → 401; `SHARE_PASS` of 15 chars and a matching header → 401; no secrets → 401; good login: `/api/portal/members` → 200 JSON `{"ok":1}`, `/` → 302 `/portal?view=members`, `/portal` → 302 to `?view=members`, `/portal?view=members` → `next()`'s body with `X-Robots-Tag` set; `POST` → 405.
    - public: no header, `/api/portal` → 200 JSON; `/api/portal/members` → 404; `/` → 302 `/portal`.
  - `site.test.ts` (fake `appDist`: a temp dir with `index.html` and `assets/app-1.js`):
    - `assembles the site` — files equal `['_headers','api/portal.json','assets/app-1.js','functions/_middleware.js','portal.html','robots.txt']`; members `robots.txt` disallows.
    - `refuses without a built app` — appDist without `index.html` → throws containing `npm run build`.
    - `refuses a non-empty out dir`.
    - `builds the fixture instance's members site` — `buildPortalSite` with a config object (`parsePortalConfig('centre: organization/home-a', 'test')`) → `api/portal.json` parses to a model with `view: 'members'`, contains none of `HANDLES`.
    - `refuses a leak and writes nothing` — put `h-q7` into a project's `line` in the temp instance's canon → rejects with `SanitiseError`; `out` does not exist or is empty.
    - `parsePortalArgs` — `['build','rkc','--audience','public','--repo','/x']` → `{ command:'build', name:'rkc', audience:'public', repo:'/x', dryRun:false }`; `['publish','rkc','--dry-run']` → `dryRun: true`; `['deploy']` throws.

- [ ] **Step 2: Run to see them fail.** `npx vitest run tests/portal/site.test.ts tests/portal/middleware.test.ts` → FAIL.
- [ ] **Step 3: Implement** `middleware.ts`, `site.ts`, `scripts/portal.ts` (build command only; `publish` lands in Task 7 and until then prints "not yet" and exits 1), and the two `package.json` scripts.
- [ ] **Step 4: Run to see them pass; type check.**
- [ ] **Step 5: Commit** — `feat(portal): portal build — a clean static site with its Pages middleware`

---

### Task 7: `portal publish` and the operator guide

**Files:**
- Create: `server/portal/publish.ts`, `tests/portal/publish.test.ts`, `docs/PORTALS.md`
- Modify: `scripts/portal.ts` (the `publish` command)

**Interfaces:**
- Consumes: Task 6's `buildPortalSite`, `parsePortalArgs`; Task 1's `PublishTarget`, `Audience`.
- Produces:
  - `export interface PublishDeps { deploy: (dir: string, target: PublishTarget) => Promise<{ deploymentUrl: string }>; fetch: typeof fetch; env: Record<string, string | undefined>; log: (line: string) => void }`
  - `export interface CheckResult { url: string; login: boolean; want: number[]; got: number | null; ok: boolean }`
  - `export function checkPaths(audience: Audience, assetPath: string): { path: string; want: { without: number[]; with: number[] } }[]` — members: `/`, `/portal`, `/portal?view=members`, `/api/portal`, `/api/portal/members`, `/robots.txt`, `assetPath` each `without: [401]`, `with: [200]` except `/` and `/portal` `with: [302]`; public: `/`(`[302]`), `/portal`, `/api/portal`, `/robots.txt`, `assetPath` `[200]`, `/api/portal/members` `[404]` (no `with`).
  - `export async function publishPortal(opts: { repo: string; name?: string; config?: PortalConfig; audience: Audience; dryRun: boolean; appDist: string; out: string; now?: string }, deps: PublishDeps): Promise<{ ok: boolean; link: string; checks: CheckResult[] }>`. Steps, in order: (1) the config must exist, `audiences[audience].publish` must be `true` (else throw `the <name> portal does not publish its <audience> view (set audiences.<audience>.publish)`) and `publish` must be set (else throw naming `publish:`) — checked before anything is built; (2–3) `buildPortalSite`; (4) dry run: log `dry run: would deploy <out> to Cloudflare Pages project <project> (branch <branch>)` and each check it would make, return `{ ok: true, link, checks: [] }` without calling `deploy` or `fetch`; otherwise `deploy`; (5) run `checkPaths` against the deployment URL and `publish.url` with `redirect: 'manual'`, without login and — for members, when `PORTAL_SHARE_USER` and `PORTAL_SHARE_PASS` are both in `deps.env` — with it; when they are not, log `login check left to you: set PORTAL_SHARE_USER and PORTAL_SHARE_PASS to run it`; (6) `link` = `publish.url` + (`/portal?view=members` for members, `/portal` for public); log `published: <link>` only when every check passed, else log `deployed, but these checks failed:` and each failed `url (login|no login): got <n>, want <list>` and `ok: false`. Never logs a secret or an `Authorization` header.
  - `export function wranglerDeploy(run: (cmd: string, args: string[]) => Promise<{ stdout: string }>): PublishDeps['deploy']` — runs `npx wrangler pages deploy <dir> --project-name <project> --branch <branch> --commit-dirty=true` (no credential arguments; wrangler uses its own login or `CLOUDFLARE_API_TOKEN` from the environment) and returns the first `https://…pages.dev` URL in stdout; throws when there is none.
  - CLI `publish <name> [--audience members|public] [--dry-run] [--repo] [--config]`: real deps (`wranglerDeploy` over `execFile`, global `fetch`, `process.env`, `console.log`); exit 0 when `ok`, else 1.

- [ ] **Step 1: Write the failing tests** (fixture instance; config object with `audiences: { members: { publish: true } }`, `publish: { host: cloudflare-pages, project: test-portal, branch: main, url: https://test-portal.pages.dev }`; fake `appDist`):
  - `a dry run builds and deploys nothing` — `deploy` and `fetch` spies never called; log has `dry run: would deploy` and `test-portal`; `ok: true`; `link` `https://test-portal.pages.dev/portal?view=members`.
  - `an audience the config does not publish is refused before building` — `audience: 'public'` → rejects with `audiences.public.publish`; `out` not created.
  - `no publish block is refused`.
  - `a clean deploy passes its checks` — fake deploy → `https://abc123.test-portal.pages.dev`; fake fetch answers by the `Authorization` header (absent → 401; `Basic base64(u:p)` → 200, or 302 for `/` and `/portal`); env `PORTAL_SHARE_USER=u`, `PORTAL_SHARE_PASS=<24 chars>` → `ok: true`, 2 hosts × 7 paths × 2 = 28 checks, log ends with `published: …`; the joined log contains neither the password nor `Basic `.
  - `an open path fails the publish` — the fake answers 200 to `/api/portal/members` without login → `ok: false`; log names that URL and `no login`; no `published:` line.
  - `without the login env the login check is left to the operator` — only the 14 no-login checks run; log has `login check left to you`.
  - `wranglerDeploy runs pages deploy and reads the URL` — fake `run` returns stdout with `✨ Deployment complete! Take a peek over at https://abc123.test-portal.pages.dev` → returns it; `run` called with `npx` and args starting `['wrangler','pages','deploy']` and containing `--project-name`, `test-portal`, `--branch`, `main`; stdout with no URL → throws.

- [ ] **Step 2: Run to see them fail.** `npx vitest run tests/portal/publish.test.ts` → FAIL.
- [ ] **Step 3: Implement `publish.ts` and the CLI command.**
- [ ] **Step 4: Write `docs/PORTALS.md`** for an operator: what a portal is (records → views, consent decides what is public); the config file, every key with its default and the example above (use a placeholder org, not RKC); `npm run portal -- build <name> [--audience …]` and what lands in the out dir; `npm run portal -- publish <name> --audience members --dry-run` first, then without `--dry-run`; the six steps and what each check means; the one-time host setup done by hand (create the Pages project; `npx wrangler pages secret put SHARE_USER` / `SHARE_PASS --project-name <project>` pasting from the password manager, 16+ characters; never in a file); the Hub's `/portal?portal=<name>`. No local paths, no real login.
- [ ] **Step 5: Run to see them pass; type check; run the CLI dry run on the fixture.** `npx vitest run tests/portal && npx tsc --noEmit -p .` → PASS, 0 errors.
- [ ] **Step 6: Commit** — `feat(portal): portal publish — build, clean, deploy, check the login, print the link`

---

## After the tasks (controller)

1. Acceptance against the RKC demo data (members and public): model minus `portal` and SSR HTML equal the golden.
2. `portal build rkc --config <scratch rkc.yaml> --repo <demo>` for members: the site assembles, sanitiser OK, leak grep 0 (counts only).
3. `portal publish … --dry-run` against the demo: prints the plan, deploys nothing.
4. Full admin suite once under the heavy-run lock; type check.
5. Whole-branch review; status to `.superpowers/portals-made-easy-status.md`.
