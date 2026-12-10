# The Regen Knowledge Commons portal: projects, people, calls — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

## Status (2026-11-06)

- Tasks 1–12 are done. Head commits: FW 83ca6a2d (`feat/portal-projects`) and DEMO 892e4a7 (`portal-projects`).
- Iterations 1–3, gaps 2–3 (connections as relationship records; the public plane configured) and the polish pass are
  done and reviewed.
- Task 13 has not run: it follows the 12 Nov review.
- Open calls (spec §14.4): the publish for gap 3 (option A recommended), the radial's tab stops, the Telegram handle,
  kms publishing `source_lineage` corpus paths for every type, and `demo/publish.sh` failing on reviewed organisations.

**Goal:** The RKC Hub's `/portal` draws the network's projects, organisations, calls, ideas and funding from the demo
instance's own knowledge entries, in two views (public; members' preview), with a projects map in two views (by
home; people). It is shown from the operator's laptop on Thu 2026-11-12.

**Architecture:**
- **Data, in the demo instance** (`regen-commons-proto`, branch `portal-projects`):
  - A new kms extension pack `org-os-network-map` adds four entry types: `project`, `call`, `idea`, `opportunity`.
  - An instance gate publishes those only with a recorded yes and a review.
  - A private, gitignored people file holds every person: handle, name, contact, roles and yes.
- **Platform, in the framework** (branch `feat/portal-projects` off `feat/platform-full`):
  - The portal model gains five sections and a second map.
  - A server builder reads the canon through the existing kms bridge and joins the people file.
  - `/portal` draws from that builder when the instance carries the pack, and from fixtures otherwise.

**Tech Stack:** TypeScript, React, Vite and Vitest (`packages/admin`); Hono (Hub server); Node ESM and `node --test`
(kms, packs, the demo instance); YAML.

**Spec:** `lf-work-os/docs/superpowers/specs/2026-11-05-rkc-portal-projects-design.md`. Words: `lf-work-os/CONTEXT.md` §
*Portal map*. Copy both into the framework worktree's `docs/superpowers/specs/` and `plans/` in Task 1, because
seats don't read outside their worktree.

**Paths used below:**
- `FW` = the framework worktree `~/.cache/lf-worktrees/org-os-portal-projects`, branch `feat/portal-projects`, cut
  from `feat/platform-full`'s head at the time of Task 1.
- `ADMIN` = `FW/packages/admin`.
- `DEMO` = `~/.cache/lf-worktrees/regen-commons-proto`, branch `portal-projects` cut from `master`.
  - `master` and the tag `demo-ready` stay untouched.
  - `DEMO` serves the Hub from `FW`: `ORG_OS_FRAMEWORK=FW demo/start.sh`.

## Mockup pick (2026-11-05)

The operator picked "A with C integrated". It was then replaced by iterations 1–3; the page as it stands, with what the operator decided, is in spec §14.

## Global Constraints

- **Never push.** Nothing is hosted. Nothing is merged into `feat/platform-full` without the operator's go.
  Target is PR C or later, never PR A or PR B.
- **Leave other branches and repos alone:**
  - Don't touch `feat/dao-os`, `release/0.6`, L9 / `feat/house-signin` paths or `feat/platform-full` itself. The
    overnight track is committing there.
  - Don't edit dao-os, refi-dao-os, regen-coordination-os or regen-toolkit. They are read only, as sources.
- **People:**
  - `person` is never a published type: the framework throws "person is never publishable".
  - No person's name, handle or contact is written into any kms entry. People live only in the private people file
    (Task 3).
  - A handle never appears in any output: model JSON, HTML, map node ids or the public plane.
- **Who appears publicly, and when:**
  - A project, call or idea is public only with **both** its subject's yes **and** the operator's review:
    - the yes is `lead_consent` / `host_consent` / `proposer_consent` `: yes`, with a non-empty `consent_note`
      (date and channel; a framework private field);
    - the review is `maturity: reviewed` with `last_reviewed`.
  - An opportunity needs the review only.
  - Without a yes, the entry carries `public_use: requires-community-consent`, so the framework floor refuses it.
  - A participant is named publicly only with their own yes (`consent_status: yes` in the people file). Otherwise
    they are counted ("and 2 others").
- **Fixed values (spec §4, §13):**
  - Status: `active` · `early` · `paused` · `ended`. A move in progress is the `moving_to` field, never a status.
  - Connections, stored as → shown as:
    - `uses` → uses
    - `funds` → funds
    - `part_of` → part of
    - `collaborates_with` → works with
    - `hosted_by` with an ended scope → came from

    Each connection carries a `source`, and optionally a scope.
  - Idea stage: `idea` · `proposal` · `project`. Outcome: `parked` · `declined` · `withdrawn` · `done` · `stopped`.
    The home's own word is kept in `home_status`, and the stage is derived from it: surfaced → idea; proposed or
    approved → proposal; developing or hatched → project.
- **Linear:** link only, never written to. No live Linear status.
- **No standards files:** no network-wide `projects.json`, and no `grant-pools.json`, under the RKC.
- **"Funding the Commons"** (fundingthecommons.io) and **Funding Commons** (Regen Commons, behind Weave) are two
  different organisations and are never merged.
- **Anti-goals:**
  - No ranking or "featured" projects.
  - No funding amount unless the project has already published it.
  - No person pages, bios or photos.
  - No claim that a project belongs to the RKC unless its home is the RKC.
  - English only.
- **Exact copy:**
  - Unconfirmed project: **"not yet confirmed by its lead"**.
  - Ideas and Funding: an **"early"** pill.
  - Members' preview banner: **"Members' preview: every entry is shown, and the ones not yet confirmed are labelled.
    This view is not public."**
  - Map views: **"Projects by home"** / **"People"**.
  - Under the map plate's head: **"Inclusion is not endorsement."**
  - A call with a private link: **"ask <contact>"**.
- **Look:** use the DAO-OS house elements and the existing portal parts (`PortalSection`, `Ledger`, the map
  element, `portal.css` tokens). Re-architect onto them; never restyle with new tokens.
- **How to test and commit:**
  - Any test that runs git uses a fresh temp repo.
  - Commit after each task, on the task's own branch (`FW` or `DEMO`).
  - Only one test suite runs at a time on this machine (16 GB): before a full `ADMIN` suite, check no other
    session's suite is running.

## Review Focus

1. **An unconfirmed participant's name leaking through kms export or publish.** The lead and participants are
   never in an entry, so `org-os-kms export` of a project entry contains no person names (Task 2 test
   `export-carries-no-people`).
2. **A handle in output.** Serialised public and members models, and every map node id, contain no handle from the
   people file (Task 7 test `no-handle-in-any-output`).
3. **A project whose home organisation is unpublished or missing.** The public portal shows the home's name as
   plain text, with no link and no crash. A missing home reads "independent" only if the entry says so; otherwise
   the project is dropped from the public view (Task 7 test `home-unpublished-or-missing`).
4. **`demo/reset.sh` run on the `portal-projects` branch.** It would revert the portal's commits. On that branch it
   refuses and says why (Task 11 test `reset-refuses-off-master`).
5. **A withdrawn yes.** A person whose `consent_status` goes back to `no`, or who carries `withdrawn`, is unnamed at the next
   build, counted like any unconfirmed participant, and labelled "withdrawn" in the members' preview. A withdrawn
   project leaves the public view (Task 6 test `withdrawn-is-unconfirmed`; Task 2 test `withdrawn-project-refused`).

---

### Task 1: Worktrees, branches and the `org-os-network-map` pack

**Files:**
- Create the worktree `FW` from `feat/platform-full` (`03 Libraries/org-os` is the repository), and the branch
  `portal-projects` in `DEMO`.
- Copy into `FW/docs/superpowers/`: the spec and this plan.
- Create `DEMO/packages/org-os-network-map/package.json`, `pack.yaml`, `extension-entities.yaml`,
  `schemas/project.yaml`, `schemas/call.yaml`, `schemas/idea.yaml`, `schemas/opportunity.yaml` and `README.md`.
- Modify `DEMO/kms.yaml`: add `extensions: [org-os-network-map]` and
  `publish: { types_opt_in: [project, call, idea, opportunity] }`, keeping `gate`.
- Test: `DEMO/tests/network-map/pack.test.mjs`.

**Interfaces:**
- Produces: four entry types, extending `frontmatter` like `packages/org-os-territory/schemas/*.yaml`. Fields are
  flat, as in the territory pack. Every type also carries the frontmatter's `maturity`, `last_reviewed`,
  `public_use`, `source_lineage` and `provenance`, plus `consent_note` (private) and `last_checked` (date).
  - **`project`:**
    - Required: `title`, `line`, `home`, `status`.
    - `home` is an `organization` slug, or `independent`. `home_name` is used when the home has no entry.
    - `moving_to` (optional, an organisation slug).
    - `status`: `active | early | paused | ended`.
    - `links` is an array of `"label|https://…"`.
    - `connections` is an array of `"predicate|target-slug|source[|scope]"`:
      - the predicate is one of `uses | funds | part_of | collaborates_with | hosted_by`;
      - `hosted_by` is valid only with a scope beginning `ended`, e.g. `ended:2026-11`;
      - the target is a project slug, or an organisation slug for `collaborates_with`, `funds` and `hosted_by`;
      - `funds` may add `mechanism` as a fifth part.
    - `weave` (url), `contact_fallback` (the home's channel), `hatched_from` (`<instance>:<idea-id>` or
      `idea/<slug>`), `from_proposal`, `linear` (an array of `"label|https://linear.app/…"`). All optional.
    - `lead_consent: yes | no | unasked` (default `unasked`) and `withdrawn` (date, optional).
    - The inherited `steward` field is never set.
  - **`call`:**
    - Required: `title`, `host`, `cadence`, `timezone`, `for_whom`.
    - Also `join_url`, or `join_ask` (the contact text).
    - `host_consent: yes | no | unasked`.
  - **`idea`:**
    - Required: `title`, `home`, `stage` (`idea | proposal | project`), `home_status` (the home's own word,
      verbatim).
    - Also `outcome` (`parked | declined | withdrawn | done | stopped`), `home_record` (`<instance>:<id>`),
      `home_proposal`, and `proposer_consent: yes | no | unasked`.
    - The proposer is in the people file.
  - **`opportunity`:**
    - Required: `title`, `funder`, `url`.
    - Also `close_date` (`YYYY-MM-DD`, only when read at source), `is_open` (boolean), `mechanism`,
      `grant_pool_uri`, `fits` (an array of project slugs) and `weave`.
    - There is no amount field.
  - **`organization` entries** (existing type) may gain `dao_uri`.
- `extension-entities.yaml` declares **only** `call` → `practice`, `idea` → `question` and `opportunity` →
  `artifact`.
  - `project` is already a framework entity (`toolkit-framework/schemas/extension-entities.yaml:32`, →
    `case-study`). Redeclaring it throws "collides with core".
  - The pack ships `schemas/project.yaml` only.
- `pack.yaml` declares `name: org-os-network-map`, `requires: { framework: ">=0.3.0", kms: ">=0.1.0" }` and
  `types: [project, call, idea, opportunity]`. The README says it is a demo-instance proposal, not RKC ontology
  (spec §13).

- [ ] **Step 1: Cut the branches**

Run, in `03 Libraries/org-os`: `git worktree add ~/.cache/lf-worktrees/org-os-portal-projects -b feat/portal-projects feat/platform-full`.
Then in `DEMO`: `git switch -c portal-projects`.
Expected: `git -C FW branch --show-current` prints `feat/portal-projects`, and `git -C DEMO branch --show-current`
prints `portal-projects`.

- [ ] **Step 2: Write the failing test**

```js
// DEMO/tests/network-map/pack.test.mjs: load kms config the way the Hub does (packages/org-os-kms/src/config.mjs)
test('the pack registers four opt-in types', …)      // optInTypes() includes project, call, idea, opportunity
test('a project needs title, line, home, status', …)  // validating an entry without `home` fails, naming `home`
test('status outside the enum is refused', …)         // status: 'moving' and 'featured' fail
test('connections predicate outside the set is refused', …) // 'partners|x|src' fails; 'hosted_by|x|src' without an ended scope fails
test('idea stage is idea | proposal | project', …)    // stage: 'surfaced' fails; home_status: 'surfaced' passes
test('the pack does not redeclare project', …)        // loading succeeds (no "collides with core"); extension-entities lists call, idea, opportunity only
test('person stays unpublishable', …)                 // publishableTypes({ publish:{ types_opt_in:['person'] } }) throws 'person is never publishable'
test('no field holds a person', …)                    // project schema has no lead, participants, contact or email field; an entry with `steward` set fails
```

- [ ] **Step 3: Run it to verify it fails**

Run: `cd DEMO && node --test tests/network-map/pack.test.mjs`
Expected: FAIL, `extension pack "org-os-network-map" not found`.

- [ ] **Step 4: Write the pack files and the `kms.yaml` change per Interfaces**

Validate enums the way the territory pack does: with `enum:` in the schema. An array element is checked by the
pack's own `validateEntry(type, entry) -> string[]` in `packages/org-os-network-map/src/validate.mjs`, used by the
tests and by Task 3's check.

- [ ] **Step 5: Run it to verify it passes**

Run: `node --test tests/network-map/pack.test.mjs`. Expected: PASS.
Then run the whole demo suite with `npm test`. Expected: PASS, with nothing else changed.

- [ ] **Step 6: Commit**

In `DEMO`: `git add packages/org-os-network-map kms.yaml tests/network-map && git commit -m "feat(network-map): project, call, idea and opportunity types as a kms extension pack"`.
In `FW`: commit the copied spec and plan with `docs: the RKC portal spec and plan`.

---

### Task 2: The instance gate — a yes and a review

**Files:**
- Create: `DEMO/kms/portal-gate.mjs`
- Modify: `DEMO/kms.yaml` (`publish.gate: kms/portal-gate.mjs`)
- Test: `DEMO/tests/network-map/gate.test.mjs`

**Interfaces:**
- Consumes: kms's gate contract (`packages/org-os-kms/src/gate.mjs`). The module exports
  `isPublishable(obj, ctx) -> boolean | { ok: boolean, reason?: string }`. It also uses kms's own
  `planes/publication-gate.mjs` `isPublishable`.
- Produces: `isPublishable(obj, ctx)`. It first returns kms's own verdict when that refuses. Then, for `obj.type` in
  `project | call | idea | opportunity`, it refuses with a `reason` unless all of these hold:
  - `obj.maturity === 'reviewed'` and `obj.last_reviewed` is set;
  - for `project`, `call` and `idea`, the subject's consent is `yes` (`lead_consent`, `host_consent` or
    `proposer_consent`), `obj.consent_note` is non-empty, and `obj.withdrawn` is absent.

  Other types pass through unchanged. An unconsented entry's `public_use: requires-community-consent` is already
  refused by the framework floor. The gate is the second lock, not the only one.

- [ ] **Step 1: Write the failing test**

```js
test('unconfirmed project refused', …)         // lead_consent 'unasked' → reason mentions "consent"
test('consent without a note refused', …)      // lead_consent 'yes', consent_note empty → refused
test('confirmed but unreviewed refused', …)    // maturity 'draft' → reason mentions "reviewed"
test('consent_note never reaches the plane', …) // in the temp export, no object carries consent_note
test('an opportunity needs only the review', …)
test('confirmed and reviewed passes', …)       // with a source_lineage kms's gate accepts (copy one from data/kb/organization.yaml)
test('withdrawn-project-refused', …)           // confirmed + reviewed + withdrawn → refused
test('organization entries unchanged', …)      // the existing regen-coordination organization still passes
test('export-carries-no-people', …)            // in a temp copy of DEMO: run `node packages/org-os-kms/src/cli.mjs export`
                                               // over a confirmed project; the written public objects contain none of the
                                               // people-file names used in the fixture (temp dir, never the real plane)
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/network-map/gate.test.mjs`. Expected: FAIL, because `kms/portal-gate.mjs` does not exist.

- [ ] **Step 3: Implement `isPublishable(obj, ctx)` in `DEMO/kms/portal-gate.mjs` per Interfaces**

- [ ] **Step 4: Run the test and the dry read**

Run: `node --test tests/network-map/gate.test.mjs`. Expected: PASS.
Then run `npm test`. Expected: PASS, with the existing walkthrough tests unchanged.

- [ ] **Step 5: Commit**

`git add kms tests/network-map/gate.test.mjs kms.yaml && git commit -m "feat(network-map): publish only with a recorded yes and a review"`

---

### Task 3: The first entries and the private people file (operator review gate)

**Files:**
- Create in `DEMO`:
  - `data/kb/project.yaml`, `data/kb/call.yaml`, `data/kb/idea.yaml` and `data/kb/opportunity.yaml`;
  - added entries in `data/kb/organization.yaml`;
  - `data/private/people.yaml`, gitignored;
  - `data/private/README.md`, committed, which says what the file is and that it never leaves the machine;
  - `scripts/check-network-map.mjs`.
- Modify: `DEMO/.gitignore` (add `data/private/*` and `!data/private/README.md`), and `DEMO/kms.yaml` (add
  `portal: { people: data/private/people.yaml }`).
- Test: `DEMO/tests/network-map/entries.test.mjs`

**Interfaces:**
- Produces the people file shape. Task 6 reads it.

```yaml
# Field names follow toolkit-framework schemas/person.yaml (title, full_name, affiliation, consent_status, url),
# so the file can later move into a consented person store.
people:
  - handle: afo                 # private; never output
    title: Afo                  # the name shown once consented
    full_name: Afolabi Aiyeloja
    affiliation: Regen Commons
    url: null                   # their own page, if they choose one
    contact: "Telegram @…"      # the one public channel they chose, or omitted
    roles:                      # one per project or idea
      - { on: project/weave, role: lead }        # role: lead | participant | proposer
    consent_status: unasked     # yes | no | unasked: their own yes
    consent_note: null          # "2026-11-… via Signal" once they say yes
    withdrawn: null             # a date when they withdraw
```

- **The entries:**
  - 15–20 projects, picked by hand. The operator's own come first: the ReFi DAO Knowledge Commons, org-os,
    co-fund, the ReFi DAO members hub, and the rest of `lf-work-os/data/projects.yaml` that belong to this network.
  - Then the ones named on 5 Nov:
    - GrowFi: home ReFi DAO, with `hosted_by|<previous home>|…|ended:…` and `moving_to` until the move lands.
    - Funding Commons, and Weave.
    - **Two KOI projects:** KOI (home Metagov, `collaborates_with` BlockScience) and Regen KOI (home Gaia AI /
      Regen Commons, `uses` KOI).
    - Polymathy, SuperBenefit's local-AI work, and the Bread solidarity fund / crowdstake.
  - The homes as organisations: Regen Commons, ReFi DAO, Regen Coordination, Metagov, BlockScience, Bread
    Cooperative, SuperBenefit, Gaia AI, and others as the projects need. Add `dao_uri` where a home publishes one.
    **"Funding the Commons" is a separate organisation**, entered only if a project needs it.
  - 2–4 calls: the RKC sync and the RC community spotlight. Others only if their host is on record as open.
  - Ideas from refi-dao-os only: idea-001 (stage `project`) and idea-031 (stage `proposal`).
    - Take them from its `feat/ideas-platform` branch, read-only via `git show`.
    - Use their reviewed `public_title` and `about`, never the registry text.
    - Don't take any lf-work-os idea: all are `visibility: internal`.
  - 2–3 opportunities: the Mozilla local-AI call (`close_date` empty, as recorded in lf-work-os
    `data/funding-opportunities.yaml` `opp-2026-11-mozilla-local-ai-call`), plus one or two the group named.
  - **Linear links** (`linear`), by hand:
    - the RKC entry → KC-27 and the V1 Pipeline project;
    - org-os → Org OS Implementation (KC-35/36/14);
    - a mention of GROW-14 on the Regen Commons organisation entry.

    Read Linear with the read-only helper in the session scratchpad (`lq.sh`). It reads the key from
    regen-toolkit's `.env` at run time and never stores it.
- **Sources** (§7 and §13 of the spec). Each fact cites its source in `provenance`.
  - `source_lineage` must be a `repos/<Repo>/<path>` that kms's gate resolves, so register any new source repo
    with a source-system card.
  - Organisation names and URLs come from Matty's Resource Database V3: the Organizations Networks sheet, staged as
    `regen-toolkit/data/resources/csv/organizations-networks.csv`. Cite rows by id (e.g. `E00246`) and check them
    against Canonical_DB.
  - Projects, people and connections never come from either workbook.
- **What can be consented now:** only the operator's own projects, with `lead_consent: yes` and
  `consent_note: "<today>, own project"`. Every other entry is `unasked`, with
  `public_use: requires-community-consent`. The operator is the one person in the people file with
  `consent_status: yes`.

- [ ] **Step 1: Write the failing test**

```js
test('every kb entry of the pack validates', …)          // validateEntry over the four files → no errors
test('every home and connection target resolves', …)     // home is an organization slug, or independent with home_name
test('every role names an existing entry', …)            // people.roles[].on resolves to type/slug
test('the people file is ignored by git', …)             // `git check-ignore data/private/people.yaml` exits 0
test('no entry names a person', …)                       // no people.yaml title, full_name or handle string occurs in data/kb/*.yaml
test('Funding the Commons and Funding Commons stay apart', …) // two distinct organization slugs if both exist; no entry's home or target confuses them
test('every unconsented entry is requires-community-consent', …)
```

- [ ] **Step 2: Draft the entries and the people file per Interfaces**

`scripts/check-network-map.mjs` runs the same checks and prints, per entry, whether the gate would publish it and
why not (using `kms/portal-gate.mjs` with kms's dry read).

- [ ] **Step 3: Run the tests and the check**

Run: `node --test tests/network-map/entries.test.mjs && node scripts/check-network-map.mjs`.
Expected:
- the tests PASS;
- the check lists only the operator's consented projects as publishable, each other entry with its reason;
- `git status --short data/private` shows only the README.

- [ ] **Step 4: Commit, then STOP for the operator**

`git add data/kb data/private/README.md .gitignore kms.yaml scripts/check-network-map.mjs tests/network-map/entries.test.mjs && git commit -m "content(network-map): the first projects, homes, calls, ideas and opportunities (agent-drafted, for review)"`

Hand the operator `node scripts/check-network-map.mjs` output and the list of entries. They review the batch once.
Their corrections land as one follow-up commit. `maturity: reviewed` and `last_reviewed` are set only on what they
have read. Task 4 can
start before the review is done.

---

### Task 4: Mockups (operator picks one)

**Files:**
- Create: three static mockups in the session scratchpad, `portal-mockups/{a,b,c}.html`. They link `ADMIN`'s built
  `portal.css` and house CSS and are drawn from Task 3's real draft entries. Not committed.

**Interfaces:**
- Produces: the operator's pick. Write it at the top of this plan as a one-paragraph "Mockup pick (date)" note,
  naming the layout of the map plate, the project rows and the project record. Tasks 8–9 follow it.

- [ ] **Step 1: Draw three mockups that differ in arrangement, not styling**

  - **(a)** Map first, with the rows below. A project opens as an expanded row.
  - **(b)** Rows first, with the map beside them on wide screens. A project opens in an inspector panel.
  - **(c)** Organisations as bands, with their projects inside. The map is a toggle.

  Each shows both map views, the "not yet confirmed by its lead" label, the "early" pills and the members' preview
  banner.

- [ ] **Step 2: Show them in a browser tab and record the pick**

Expected: the operator's choice, recorded in this plan. Without a pick, Tasks 8–9 do not start.

---

### Task 5: The portal model — five sections and the people map

**Files:**
- Modify: `ADMIN/app/src/portal/portal.ts`
- Test: `ADMIN/app/src/portal/portal.test.ts` (extend)

**Interfaces:**
- Produces, in `portal.ts`:

```ts
export type PortalSectionId = 'who' | 'fund' | 'treasury' | 'decisions'
  | 'projects' | 'organisations' | 'calls' | 'ideas' | 'funding' | 'writing'
export type ProjectStatus = 'active' | 'early' | 'paused' | 'ended'
export type ConnectionKind = 'uses' | 'funds' | 'part_of' | 'collaborates_with' | 'hosted_by'   // hosted_by = an ended home
export const CONNECTION_LABEL: Readonly<Record<ConnectionKind, string>> = { uses: 'uses', funds: 'funds', part_of: 'part of', collaborates_with: 'works with', hosted_by: 'came from' }
export interface PortalPerson { name: string; role: 'lead' | 'participant' | 'proposer'; contact?: string; confirmed: boolean; withdrawn?: boolean }
export interface PortalRef { id: string; name: string; linked: boolean }   // linked: false when the target is not shown
export interface PortalProject {
  id: string; slug: string; name: string; line: string
  home: PortalRef | { independent: true; name: string }; cameFrom?: PortalRef; movingTo?: PortalRef
  status: ProjectStatus; lead: PortalPerson | null; contact: string
  participants: PortalPerson[]; othersCount: number
  links: { label: string; href: string }[]; linear: { label: string; href: string }[]
  connections: { kind: ConnectionKind; to: PortalRef; source: string; scope?: string; mechanism?: string }[]
  hatchedFrom?: { title: string; href?: string }   // the idea it came from; that idea is then not drawn in Ideas
  weave?: string; lastChecked: string; sources: string[]; confirmed: boolean   // sources: http(s) URLs from provenance only
}
export interface PortalOrganisation { id: string; name: string; line: string; wayIn?: { label: string; href: string }; daoUri?: string; projects: string[] }
export interface PortalCall { id: string; name: string; host: string; cadence: string; timezone: string; forWhom: string; join: { href: string } | { ask: string }; confirmed: boolean }
export interface PortalIdea { id: string; title: string; home: PortalRef; stage: 'idea' | 'proposal' | 'project'; outcome?: 'parked' | 'declined' | 'withdrawn' | 'done' | 'stopped'; homeStatus: string; proposer: PortalPerson | null; confirmed: boolean }
export interface PortalOpportunity { id: string; title: string; funder: string; url: string; closeDate?: string; isOpen?: boolean; mechanism?: string; grantPoolUri?: string; fits: PortalRef[]; weave?: string }
// PortalModel gains (all optional, so the DAO fixtures are untouched):
//   view?: 'public' | 'members'
//   projects?: PortalProject[]; organisations?: PortalOrganisation[]; calls?: PortalCall[]
//   ideas?: PortalIdea[]; funding?: PortalOpportunity[]
//   peopleMap?: { items: MapNodeData[]; links: MapLink[] }
export function confirmedOnly(model: PortalModel): PortalModel
```

- `ORDER` becomes `who, fund, treasury, decisions, projects, organisations, calls, ideas, funding, writing`.
- `DEFAULT_SECTION_NAMES` adds `projects: 'Projects'`, `organisations: 'Organisations'`, `calls: 'Calls'`,
  `ideas: 'Ideas'` and `funding: 'Funding'`.
- `present()` is true for a new section when its array is non-empty.
- **`portalLead` defaults**, true of what the section shows:
  - projects: `"${countWord(n)} ${plural(n,'project','projects')}, each with its home, its lead and how to reach them."`
  - organisations: `'The homes these projects live under, and the way into each.'`
  - calls: `'Recurring calls open to newcomers, with who hosts them and how to join.'`
  - ideas: `'Ideas from the ideation systems of these organisations, at the stage each has reached.'`
  - funding: `'Open opportunities the group has named, and the projects that fit them.'`
  - The operator may rewrite any of these through `leads`.
- **`confirmedOnly(model)`:**
  - It drops projects, calls and ideas whose `confirmed` is false.
  - In what it keeps, it removes unconfirmed or withdrawn people from `participants` and adds them to
    `othersCount`, and sets an unconfirmed `proposer` to `null`.
  - It sets a `PortalRef.linked` to false where the target was dropped, and drops `fits` refs to dropped projects.
  - It drops `peopleMap` nodes of unnamed people, and their links.
  - It sets `view: 'public'`.
- `publicOnly` calls `confirmedOnly` on its result, so L9's path fails closed for the new sections too.

- [ ] **Step 1: Write the failing tests**

```ts
it('orders the new sections between decisions and writing, numbering without gaps', …) // model with projects+calls+writing → 01 Projects, 02 Calls, 03 Writing
it('leaves DAO fixtures unchanged', …)                         // portalSections(PORTAL_PUBLIC) equal to before
it('confirmedOnly drops unconfirmed projects, calls and ideas', …)
it('confirmedOnly counts unconfirmed participants', …)         // 1 confirmed + 2 not → participants.length 1, othersCount 2
it('confirmedOnly unlinks refs to dropped entries', …)         // connection to a dropped project → to.linked false
it('publicOnly applies confirmedOnly', …)                      // a model with an unconfirmed project through publicOnly → gone
it('no section says zero', …)                                  // empty arrays → section absent, lead never "No projects"
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --prefix ADMIN -- app/src/portal/portal.test.ts`. Expected: FAIL, because `confirmedOnly` is not
exported.

- [ ] **Step 3: Implement per Interfaces**

- [ ] **Step 4: Run them to verify they pass**

Run the same command. Expected: PASS. Then run `npm test --prefix ADMIN -- app/src/portal`. Expected: PASS.

- [ ] **Step 5: Commit**

`git add app/src/portal/portal.ts app/src/portal/portal.test.ts && git commit -m "feat(portal): projects, organisations, calls, ideas and funding sections; confirmedOnly"`

---

### Task 6: The people reader

**Files:**
- Create: `ADMIN/server/portal/people.ts`
- Test: `ADMIN/tests/portal/people.test.ts`

**Interfaces:**
- Consumes: the people file shape from Task 3, at the path in `kms.yaml` `portal.people`, relative to the repo.
- Produces:

```ts
export interface PeopleFile { people: { handle: string; title: string; full_name?: string; affiliation?: string; url?: string | null; contact?: string; roles: { on: string; role: 'lead' | 'participant' | 'proposer' }[]; consent_status: 'yes' | 'no' | 'unasked'; consent_note?: string | null; withdrawn?: string | null }[] }
export function readPeople(repo: string, rel: string | undefined): PeopleFile          // missing file or rel → { people: [] }
export function peopleOn(file: PeopleFile, ref: string): PortalPerson[]                 // ref "project/<slug>" | "idea/<slug>"; never returns a handle
```

- A person is `confirmed: true` only with `consent_status: 'yes'`, a non-empty `consent_note`, and no `withdrawn`.
  `withdrawn` sets `withdrawn: true` and `confirmed: false`.
- `PortalPerson.name` is the person's `title`. `full_name`, `affiliation` and `consent_note` are never output.
- A malformed file is a thrown error that names the file. It is never a silent empty list.

- [ ] **Step 1: Write the failing tests**

```ts
it('reads lead, participants and proposer for a ref', …)
it('withdrawn-is-unconfirmed', …)           // confirmed + withdrawn → confirmed false, withdrawn true
it('half a yes is no yes', …)               // consent_status 'yes' without a consent_note → confirmed false
it('outputs only the title', …)             // full_name, affiliation, consent_note absent from peopleOn's JSON
it('returns no handle', …)                  // JSON.stringify(peopleOn(...)) contains no handle value
it('missing file is empty, malformed throws naming the file', …)
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --prefix ADMIN -- tests/portal/people.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement per Interfaces (js-yaml, as the server already uses)**

- [ ] **Step 4: Run them to verify they pass**

Expected: PASS.

- [ ] **Step 5: Commit**

`git add server/portal/people.ts tests/portal/people.test.ts && git commit -m "feat(portal): read the private people file without ever emitting a handle"`

---

### Task 7: The model builder and its routes

**Files:**
- Create: `ADMIN/server/portal/build.ts` and `ADMIN/server/portal/routes.ts`
- Modify: `ADMIN/server/app.ts` (mount `mountPortal` beside `mountKnowledge`)
- Test: `ADMIN/tests/portal/build.test.ts`, with a temp instance fixture under `ADMIN/tests/fixtures/portal/` copied
  into a temp dir per test.

**Interfaces:**
- Consumes:
  - `kms(repo)` and the canon reading used by `readKnowledge` (`server/knowledge/kms.ts`, `read.ts`). Read the
    canon through that one bridge, never a second YAML reader (R-35).
  - kms's own public selection (the framework floor plus the instance gate) for the public view.
  - `readPeople` and `peopleOn` (Task 6), and `confirmedOnly` (Task 5).
- Produces:

```ts
export async function buildPortalModel(repo: string, opts: { view: 'public' | 'members'; now?: string }): Promise<PortalModel | null>
// null when kms.yaml's extensions lack 'org-os-network-map' (the route then answers { configured: false })
export function mountPortal(app: Hono, deps: { repo: string; now?: () => string }): void
// GET /api/portal         → public model | { configured: false }
// GET /api/portal/members → members model | { configured: false }; guarded exactly as /api/knowledge is
```

- **`org`** comes from `federation.yaml` `identity`: `name`, `tagline` (or the `description`'s first sentence),
  `phrase` (empty is allowed), `since`, `description` and `kind` (the type, e.g. "A network").
- **Public view:**
  - Only entries in kms's public selection.
  - `writing` = the published knowledge entries, from the plane's manifest.
  - Then `confirmedOnly`.
- **Members' view:** every entry of the pack's types and every `organization`, with people from `peopleOn`.
- **Map, `map` view (projects by home):**
  - One node per shown project: `item: { id: 'project/<slug>', kind: 'project', name, section: 'projects' }`,
    `facts: '<home name> · <status>'`, `href: '#project-<slug>'`.
  - Links come from connections, with `label` = kind.
- **Map, `peopleMap` view:**
  - One node per named person, with an id of `person-<n>` numbered in build order, never from the handle.
  - Links run person → project, with `label` = role.
- **Contact:** a lead's own `contact`, else the entry's `contact_fallback`, else the home organisation's `url`.
- **Hatched ideas:** an idea whose stage is `project`, and which a shown project names in `hatched_from`, becomes that
  project's `hatchedFrom` and is left out of `ideas`. Ideas map from `home_status` by the table in Global
  Constraints when `stage` is absent.
- **Linear and standards:** `linear` and `dao_uri` are copied as links. Nothing reads Linear live, and no
  `projects.json` or `grant-pools.json` is written.
- **`sources`:** the entry's provenance and `source_lineage` values that are `http(s)` URLs. A `repos/…` corpus path
  is never output.

- [ ] **Step 1: Write the failing tests**

```ts
it('returns null without the pack', …)
it('public view holds only confirmed and reviewed entries', …)
it('members view holds every entry, unconfirmed ones flagged', …)
it('no-handle-in-any-output', …)            // both views: JSON.stringify(model) contains no handle; every node id matches /^(project\/|person-\d+$)/
it('home-unpublished-or-missing', …)        // public: unpublished home → home.linked false, name kept; missing home, not independent → project absent
it('contact falls back lead → entry → home url', …)
it('a hatched idea is drawn in its project, not in ideas', …)
it('writes no projects.json or grant-pools.json', …)   // the temp instance's .well-known is unchanged after a build
it('GET /api/portal answers configured:false on a DAO instance', …)
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --prefix ADMIN -- tests/portal/build.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement per Interfaces**

- [ ] **Step 4: Run them to verify they pass**

Expected: PASS. Then run `npm test --prefix ADMIN -- tests/knowledge`. Expected: PASS, untouched.

- [ ] **Step 5: Commit**

`git add server/portal tests/portal tests/fixtures/portal server/app.ts && git commit -m "feat(portal): build the portal model from the canon and the people file, public and members"`

---

### Task 8: The section bodies (per the mockup pick)

**Files:**
- Create in `ADMIN/app/src/portal/`: `Projects.tsx` (rows plus the project record as the pick decided),
  `Organisations.tsx`, `Calls.tsx`, `Ideas.tsx` and `Funding.tsx`.
- Modify: `PortalPage.tsx` (add the five entries to `body`; include them in `nav`), and
  `app/src/design/css/portal.css`.
- Test: `ADMIN/app/src/portal/PortalPage.test.tsx` (extend) and `PortalPage.server.test.tsx` (extend).

**Interfaces:**
- Consumes: the Task 5 types.
- Produces: every project has a record whose anchor is `id="project-<slug>"`. The record shows:
  - the project's line, home, where it came from, lead, contact, participants, status, links and connections;
  - its Weave link when present;
  - its sources;
  - "last checked <date>";
  - a **"correct this"** link to the contact.
- **Project rows** show name · home · lead · contact · status. A home with `linked: false` is plain text.
- **Members' view only:**
  - an unconfirmed project carries the pill "not yet confirmed by its lead";
  - an unconfirmed participant carries "not confirmed", and a withdrawn one "withdrawn".
- **Public view:** participants are named, then "and N others" when `othersCount > 0`.
- **Pills:** Ideas and Funding rows carry the "early" pill. A call with `{ ask }` reads "ask <contact>".
- **Funding:** a row shows title, funder, the close date only when present, the mechanism when present, the projects
  it fits, and Weave and grant-pool links when present. There is no amount.
- **Project record extras:**
  - "moving to <org>" when `movingTo` is set;
  - "hatched from <idea>" when `hatchedFrom` is set;
  - its Linear links, labelled "Linear";
  - connections drawn with `CONNECTION_LABEL`.

- [ ] **Step 1: Write the failing tests**

```tsx
it('draws the five sections in order with their leads', …)
it('labels unconfirmed entries only in the members view', …)        // public render has no "not yet confirmed by its lead"
it('names confirmed participants and counts the rest', …)            // "and 2 others"
it('draws an unlinked home as text', …)
it('shows last checked, sources and a correct-this link on each record', …) // no repos/… path in the HTML
it('draws funding without amounts', …)                              // no currency symbol or digits-with-unit in the funding section
it('renders on the server', …)                                       // renderToString of a members model, no window
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --prefix ADMIN -- app/src/portal`. Expected: FAIL.

- [ ] **Step 3: Implement per Interfaces and the mockup pick, with house elements only**

- [ ] **Step 4: Run them to verify they pass**

Expected: PASS.

- [ ] **Step 5: Commit**

`git add app/src/portal app/src/design/css/portal.css && git commit -m "feat(portal): the projects, organisations, calls, ideas and funding sections"`

---

### Task 9: The map plate, two views

**Files:**
- Modify: `ADMIN/app/src/portal/MapPlate.tsx` and `PortalPage.tsx` (pass `peopleMap`). The map files under
  `ADMIN/app/src/map/` change only if the layout needs it.
- Test: `ADMIN/app/src/portal/PortalPage.test.tsx` (extend)

**Interfaces:**
- Consumes: `model.map` and `model.peopleMap`.
- Produces: `MapPlate({ map, peopleMap, now })`.
- **The toggle:** shown only when `peopleMap` has nodes. It is a two-option control, "Projects by home" (default) and
  "People", and keyboard operable.
- **Heading:** "How these projects connect" when the model has projects, with "Inclusion is not endorsement." under
  it; otherwise the current "How the DAO is arranged".
- **Layout:** projects grouped by home (the builder's call, within the pick).
- **Without script:** the still list keeps working for both views.

- [ ] **Step 1: Write the failing tests**

```tsx
it('offers People only when there are people', …)
it('switches views with the keyboard', …)
it('keeps the still list for each view', …)
it('keeps the DAO heading on a DAO model', …)
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --prefix ADMIN -- app/src/portal/PortalPage.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement per Interfaces**

- [ ] **Step 4: Run them to verify they pass**

Expected: PASS.

- [ ] **Step 5: Commit**

`git add app/src/portal app/src/map && git commit -m "feat(portal): the map plate's projects-by-home and people views"`

---

### Task 10: `/portal` from the instance, and the members' preview

**Files:**
- Modify: `ADMIN/app/src/App.tsx` (`PortalRoute`)
- Test: `ADMIN/app/src/App.portal.test.tsx` (create)

**Interfaces:**
- Consumes: `GET /api/portal` and `GET /api/portal/members` (Task 7).
- **Produces `/portal`:**
  - It draws the public model when the API answers one.
  - It draws the fixtures, with today's notice, when the API answers `{ configured: false }` or fails.
- **Produces `/portal?view=members`:**
  - It draws the members model with the notice set to the exact banner copy.
  - If that route refuses, it falls back to the public model and says so in one line.
- `document.title` is the org's name in both views.

- [ ] **Step 1: Write the failing tests**

```tsx
it('draws the instance public model when configured', …)
it('falls back to fixtures on configured:false', …)       // the existing notice text
it('draws the members preview with its banner', …)         // exact banner copy
it('keeps /door redirecting to /portal with its query', …) // ?view=members kept
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --prefix ADMIN -- app/src/App.portal.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement per Interfaces**

- [ ] **Step 4: Run them to verify they pass; check the route shots**

Run the test. Expected: PASS.
Then run `npm run e2e:routes --prefix ADMIN`. Expected: unchanged, since the e2e repo has no pack and `/portal`
still shows the fixtures.

- [ ] **Step 5: Commit**

`git add app/src/App.tsx app/src/App.portal.test.tsx && git commit -m "feat(portal): draw /portal from the instance when it carries the network map; the members' preview"`

---

### Task 11: The demo, wired for 12 Nov

**Files:**
- Modify: `DEMO/demo/start.sh`, which prints the two portal URLs next to the existing ones:
  `http://127.0.0.1:4690/portal` and `…/portal?view=members`.
- Modify: `DEMO/demo/reset.sh`, which refuses when the current branch is not `master`, with "reset.sh reverts
  every commit since demo-ready; on <branch> that would undo the portal work. Switch to master first."
- Create: `DEMO/demo/PORTAL.md`, a short run sheet for 12 Nov. It covers:
  - the two URLs;
  - the framing: "the working prototype for KC-27, the commons' front door";
  - the neighbours it links rather than redraws: GROW-14 (Afo's ecosystem support map), the Miro board (KC-16),
    and KC-30, left open;
  - the question for Matty: which spreadsheet he meant;
  - the note that the pack is a proposal for the knowledge-commons crosswalk, not RKC ontology.
- Test: `DEMO/tests/network-map/demo.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
test('reset-refuses-off-master', …)       // in a temp git repo copied from DEMO's demo/ with a non-master branch: reset.sh exits non-zero with the message, and HEAD is unchanged
test('start.sh names both portal URLs', …) // grep of the script's echo lines
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/network-map/demo.test.mjs`. Expected: FAIL.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run it, then run the demo for real**

Run: `node --test tests/network-map/demo.test.mjs && ORG_OS_FRAMEWORK=~/.cache/lf-worktrees/org-os-portal-projects demo/start.sh --rebuild`.
Expected:
- both portal URLs load;
- the members' preview shows every entry with labels;
- the public portal shows only the operator's confirmed projects.

Screenshots of both views go to the session scratchpad, not to git.

- [ ] **Step 5: Commit**

`git add demo tests/network-map/demo.test.mjs && git commit -m "demo: the portal's two views on 12 Nov; reset refuses off master"`

---

### Task 12: Whole-branch walk, review, fix wave

- [ ] **Step 1: Run every suite, one at a time**

Run, one after another:
- `npm test --prefix ADMIN`
- `npm run e2e --prefix ADMIN`
- `npm run e2e:a11y --prefix ADMIN` and `npm run e2e:keys --prefix ADMIN`
- `npm test` in `FW` root
- `npm test` in `DEMO`

Expected: all PASS. A route shot that differs is listed with its reason, never re-recorded silently.

- [ ] **Step 2: Walk §10 of the spec against the running demo**

Check each line:
- any 5 Nov project → its home, lead and contact in under a minute;
- both map views;
- calls, ideas and funding present;
- the banner shows;
- the public view holds only what is confirmed.

Record any misses in the plan's ledger section.

- [ ] **Step 3: One fresh reviewer on both branches against the spec and this plan; one fix wave; commit**

---

### Task 13: The yes-requests (after 12 Nov; draft-and-present)

**Files:**
- Create: `lf-work-os/docs/temp/2026-11-portal-yes-requests-DRAFT.md`. It is gitignored scratch and never sent by an
  agent.

- [ ] **Step 1: Draft one short message per lead, participant and proposer.** Each message carries:
  - the person's draft entry, as text;
  - what would show publicly;
  - the ask: yes, corrections, or no.

  Leave out anyone the operator struck at the 12 Nov review.
- [ ] **Step 2: Draft the one question to Afo.** Ask how Weave can share its entries (an export or a link format),
  so the Funding section can do more than link.
- [ ] **Step 3: Hand the drafts to the operator.** Each yes they relay is entered in `data/private/people.yaml` and on
  the entry (`consent_status: yes` / `lead_consent: yes` / `host_consent: yes` / `proposer_consent: yes`, with
  `consent_note: "<date>, <channel>"`, and `public_use` moved off `requires-community-consent`), then committed in
  `DEMO` with
  `content(network-map): <who> confirmed <what>`.
