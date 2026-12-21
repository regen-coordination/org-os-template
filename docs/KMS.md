# The knowledge management system

`org-os-kms` is the part of org-os that turns an instance into a **knowledge commons**: a store of typed, reviewed, source-linked knowledge objects that lives in git next to the rest of the instance, can be pulled from and published to other instances, and can be shown on a site. It binds the `toolkit-framework` package (schemas, storage adapters, the review state model, the publication floor) into org-os's registries and session lifecycle. It does not replace the instance's own `data/*.yaml`; it adds a second store beside them.

**Status:** `in-dev` (the vocabulary of [MODULES](MODULES.md)). A published file, `@org-os/kms`, is numbered in its own `package.json`; the `package.json` in this repository is not renumbered at a release. Its tests run on every push. It is used by the maintainer's own instances and by no one else yet, so the operator experience beyond that is untested. Every command on this page was run against a scratch instance on this branch.

The commands are a CLI, `packages/org-os-kms/src/cli.mjs`. `--help` prints the verbs, one line each, and exits 0; with no verb it prints the same to standard error and exits 1; an unknown verb prints `{"error": "unknown verb: …"}` and exits 1. The verbs are `lifecycle`, `bridge`, `render`, `federate`, `promote`, `init`, `publish`, `ingest`, `export`, `validate`, `articles`, and, since 0.2.0, `claims` and `certified`; each is described below or in [CONNECTORS](../packages/org-os-kms/docs/CONNECTORS.md). All take `--dir <instance>` (default `.`). Output is JSON on stdout.

```bash
node packages/org-os-kms/src/cli.mjs <verb> [subcommand] [--flag value]
```

(`package.json` names the binary `org-os-kms`; inside an instance the packages are vendored, not installed, so the path above is the way to run it.)

## What it adds to an instance

- **Packages.** `packages/toolkit-framework`, `packages/org-os-kms`, `packages/atproto-core` and `packages/show-rule`, vendored **side by side and unedited**; a library that draws pages (`render pages`, `render map html`, `publish.pages`) also has `packages/org-os-federation-map`. `org-os-kms` imports the framework through relative sibling paths (`src/framework.mjs`), so this folder does not work from `node_modules`; the published file, which carries the framework inside it, does. The one runtime dependency is `js-yaml`.
- **`kms.yaml`** at the instance root: the configuration (below). An instance without it is not a knowledge system; `org-os-kms` refuses it (`not an initialized instance (no kms.yaml)`).
- **A store**, by default `data/kb/` (below).
- **Optional extension packs**, sibling packages that add typed schemas (for example `org-os-territory`), switched on from `kms.yaml`. Extension packs have their own pages: [KMS-EXTENSION-PACKS](KMS-EXTENSION-PACKS.md) and, for the first pack, [TERRITORY-PACK](TERRITORY-PACK.md).
- **Optional public plane**, a second instance in its own repository that holds only what passed the publication gate. See [KMS-PLANES](KMS-PLANES.md).

How an instance gets these:

1. **At clone time.** Add a `kms:` block to the clone config (with `toolkit-framework`, `org-os-kms`, `atproto-core` and `show-rule` enabled under `packages:`); `npm run clone:framework` then runs `org-os-kms init` for you. The block, including `public_plane:`, is documented in [SETUP-PATHS](SETUP-PATHS.md). A `kms:` block whose packages are not enabled is refused before anything is written.
2. **In an existing instance.** Vendor the four packages, then `node packages/org-os-kms/src/cli.mjs init --name <instance>`. `init` takes `--name`, `--adapter` (default `repo-data`), `--target` (default `.`) and `--dir`. It creates the store directory and `.workorders/`, writes `kms.yaml`, and stores the instance's own **self card**: a `source-system` object titled with the instance name, marked `maturity: raw`, `public_use` unset, with a placeholder `return_path`. Re-running `init` never renames an instance and repairs a missing or stale `self_ref` rather than duplicating the card.

## Two starters

Two clone configs ship in `packages/org-os-kms/starters/`: a library kept private, and a library with a public side. Each is a whole clone config with invented names: change them to your own. Neither quickstart signs in to anything.

### A private library

Knowledge kept for one group, published nowhere.

```bash
npm ci   # once, in this repository: the clone needs it
cp packages/org-os-kms/starters/private.yaml my-library.yaml   # change the names in it
npm run clone:framework -- --target ../my-library --config my-library.yaml
cd ../my-library && npm ci
node packages/org-os-kms/src/cli.mjs render pages --preview   # its pages, for the group: renders/preview/index.html
node packages/org-os-kms/src/cli.mjs publish --dry            # refused: a private library publishes nothing
```

The last step is refused, and says why:

> This library is private: it publishes nothing itself. To publish, name a public plane in kms.yaml, run `export` here, then `publish` in the plane.

When the group wants a public side, the next step is the second starter.

### A library with a public side

A private canon, and beside it, in its own repository under `repos/`, a public plane that publishes only what the canon exports through its gate. The starter loads one pack, `org-os-needs-offers`, and its plane publishes needs.

```bash
npm ci   # once, in this repository: the clone needs it
cp packages/org-os-kms/starters/public-side.yaml my-library.yaml   # change the names in it
npm run clone:framework -- --target ../my-library --config my-library.yaml
cd ../my-library && npm ci
# In data/kb/source-system.yaml, take the "# " off the lines of the a-library-shared card.
# Write the need below into data/kb/need.yaml.
node packages/org-os-kms/src/cli.mjs export                                      # the need goes to the plane; its contact_route stays here
node packages/org-os-kms/src/cli.mjs publish --dry --dir repos/a-library-public  # plans what would go, sends nothing
```

The card first, because a need goes out only from a folder a source card claims and clears: the clone writes the card for the group's own shared notes commented, so nothing of them goes until the group says so.

```yaml
entries:
  seed-shelves:
    title: Shelves for the seed library
    subject: shelves
    category: Tools and tech
    text: Two or three sturdy shelves for the seed jars.
    status: open
    visibility: public
    public_use: ok-with-caveat
    maturity: reviewed
    last_reviewed: "2026-12-19"
    source_lineage: repos/a-library-shared/needs.md
    contact_route: ask at the Thursday market stall
```

The last step re-gates the plane against its canon and plans what would go: the need, with its text and without its `contact_route`. Nothing was sent: `--dry` only plans, and the plane names no account. The one command that would send, once the plane names its account, is `node packages/org-os-kms/src/cli.mjs publish --apply --dir repos/a-library-public`. This quickstart does not run it.

## `kms.yaml`

`init` writes this much:

```yaml
instance: my-commons
adapter: repo-data
target: .
self_ref: data/kb/source-system.yaml#my-commons
peers: {}
framework: '@regen-commons/toolkit-framework'
```

`framework` is informational; no code reads it. `instance`, `adapter` and `target` are required (`target: ""` or `.` is valid; only an absent key is an error). Everything else is optional and read by the code as follows. Keys not in this table are not read by `org-os-kms`.

| Key | What it does |
|---|---|
| `adapter`, `target` | Which storage adapter holds the objects, and where (relative to the instance). Adapters: `repo-data`, `kb-folder`; `geo` is a documented stub that throws if used. |
| `self_ref`, `peers` | Adapter-issued references to the self card and to each registered peer's card. Written by `init` and `federate add`; do not edit by hand. |
| `peer_extensions` | `{ <peer slug>: <path> }`: a peer's published `extensions.yaml`, used by `federate check`. |
| `extensions` | List of extension pack names (sibling packages under `packages/`). Loaded before any command runs. |
| `connectors` | List of `{ name, config, cursor? }` for `ingest`: `atproto`, `static-json` and, since 0.2.0, `hypercerts`. See [CONNECTORS](../packages/org-os-kms/docs/CONNECTORS.md). |
| `atproto` | `did`, `handle`, `pds`, `nsid_authority`, and the opt-in `standard_site` block. Needed to publish to, or pull from, an AT Protocol server. |
| `publish` | `unreviewed`, `apply`, `gate`, `static`, `static_dir`, `base_url`, `types_opt_in`, `types_opt_out`, `disclose_subscriptions`, and (public plane) `public_fields`, `nested_fields`. Since 0.2.0, all off unless set: `pages` (readable pages), `claims` and `claim_publisher` (claims for a node), `certified_drafts` (update drafts). See [KMS-PLANES](KMS-PLANES.md) and [CONNECTORS](../packages/org-os-kms/docs/CONNECTORS.md). |
| `planes` | `public: { instance, dir? }` makes this instance a canon; `role: public` makes it a public plane; `canon_dir`, `regate`. See [KMS-PLANES](KMS-PLANES.md). |
| `geo.space` | When set, objects also get a `grc20Id` at first publish. |
| `render.site_data` | Where `render site` and the lifecycle write the index for a site (default `src/data/kms-index.json`). |
| `render.site` | `false` (the clone writes it in a new library): the library has no site of its own, so closing writes no page under `src/content/docs/kb/` and no `src/data/kms-index.json`. Anything else, or nothing: both are written. |
| `render.fonts`, `render.labels` | For the readable pages (0.2.0): `house` (default) or `system` fonts; the words shown for a field. |
| `store.on_collision` | `merge` or `suffix` (default): read by the framework's own CLI (`toolkit-framework store`), not by `org-os-kms`. |

`federation_namespace`, which the clone can copy into `kms.yaml`, is not read by any code in `org-os-kms`; the federation namespace it reports is the constant `RegenOS`.

**`publish.unreviewed: marked`** (the clone writes it in a new library; an existing one is as it was until its owners add it). A note no person reviewed is shown only with `public_use: source-linked-unreviewed`, and says "Unreviewed" wherever it is drawn. Reviewed means out of the review queue (not raw, not held, not an agent's draft) and a maturity a review gives (`reviewed`, `field-informed`, `pattern-generating`, `deprecated` or `archived`). A `reviewed_by` alone does not count: its reviewer may have called the note a draft, or traced it to its source. Any other unreviewed entry is withheld, with the reason; one marked `high_risk` is withheld until a person reviews it, marked or not. Surfaces with no place for the mark get reviewed entries only: standard.site documents, Certified drafts, a gated pack's records, the sources in `knowledge.json`, and the site pages the bridge writes. Any value but `marked` is an error. A reader of this library's files (a portal, an index) must draw the mark from `public_use`, not from `maturity`.

**`publish.leave_off`** names the file of who asked to be left off (`{"dids": [...], "sites": [...]}`), relative to the library; `ORG_OS_NETWORK_LEAVE_OFF` names one that wins over it. In a public plane the file must sit outside the plane's folder (a plane is a public repository). It is read at export and at publish: an entry known by a listed account or site stays home, counted. A library whose store holds anything from elsewhere (a `sourceUri` that is not a record of its own account) exports and publishes only with a list named; an empty one, `{"dids": []}`, is a list of nobody.

## The store and its entries

With the default `repo-data` adapter the store is `<target>/data/kb/<schema>.yaml`: one file per object type, each a mapping `entries:` keyed by **slug**. A reference to an entry is `<file>#<slug>` (for example `data/kb/resource.yaml#my-note`). The adapter also writes two derived files next to the objects: `data/kb/index.json` (counts by type and maturity, the review queue) and `data/kb/context.jsonld`. Both are rebuilt, never edited. The `kb-folder` adapter instead writes `objects/<schema>/*.yaml`; the rest of this page assumes `repo-data`.

An entry is a plain YAML mapping. The framework defines the types (`resource`, `encyclopedia-entry`, `claim-evidence`, `option-entry`, `organization`, `relationship-record`, `signal`, `track`, `implementation-record`, `concept-lineage`, `source-system`, `public-use-boundary` and others; `node packages/toolkit-framework/src/cli.mjs list-schemas` lists them) and each entry carries these state fields, on three independent axes:

- `maturity`: `raw`, `held`, `draft`, `candidate`, `source-linked`, `reviewed`, `field-informed`, `pattern-generating`, `deprecated`, `archived`.
- `public_use`: `internal-only`, `raw-lead`, `ok-with-caveat`, `source-linked-unreviewed`, `reviewed-for-explanation`, `reviewed-for-guidance`, `requires-community-consent`, `requires-domain-review`, `not-public-yet`, `deprecated`.
- `lifecycle_state`: `raw-lead` through `mature` and `compost`.

Plus `ai_assisted`, `source_lineage`, a `provenance` block, `id` (minted at first publication), `reviewed_by` and `last_reviewed`. Two rules are enforced by code (`invariants.mjs`): an `ai_assisted: true` object cannot claim a review's maturity (`reviewed`, `field-informed`, `pattern-generating`) without `reviewed_by` and the day, `last_reviewed`, and a `raw` object cannot have a `reviewed-for-*` `public_use`.

## The life of an entry

1. **Capture.** An object enters as `raw`, `ai_assisted: true`, `public_use: not-public-yet`: from the framework's `ingest` work orders (`toolkit-framework ingest prepare <path>` then the agent skills `capture-and-route`, `register-source`), by hand, or from `org-os-kms ingest`, which forces those values on everything it pulls whatever the origin claimed.
2. **Review.** The framework has its own CLI, `node packages/toolkit-framework/src/cli.mjs` (below, `toolkit-framework`). `toolkit-framework review list` shows what awaits a human (`raw`, `held`, or drafted by an agent with no named and dated review). `toolkit-framework review promote <ref> --maturity reviewed --reviewer <name>` is the only path the framework provides to a higher maturity: `--reviewer` is mandatory beyond `raw`; it sets `reviewed_by`, and `last_reviewed` for a review only; nothing clears `ai_assisted`, and refuses a promotion that would break an invariant before writing anything. Setting `public_use` is an editorial edit to the YAML.
3. **Eligibility.** An entry becomes publishable when its type is publishable, its `public_use` is one of the four publishable values and its `maturity` is not `held`. For the two-plane flow, the stricter canon gate applies on top of that, including `maturity: reviewed`. See [KMS-PLANES](KMS-PLANES.md).
4. **Publication.** Plain `publish` applies only the framework floor (the floor in item 3) plus an optional `publish.gate` module: it does **not** apply the canon gate, so a `draft` with a publishable `public_use` is published, unless the knowledge base holds canon control data (a source card that claims or holds corpus paths, or a `public-use-boundary` record), in which case `publish` runs the canon gate too. Use the two-plane flow when that matters. `publish` mints an `id` (a UUID, written into the source YAML so git keeps it), then writes to an AT Protocol server and/or a static surface. `export` projects the entry into a public plane.
5. **Retraction.** An origin that drops a record sets the local copy to `maturity: held` with `review_needs: retracted at origin …`; nothing is deleted. `held` also unpublishes: the next `publish` removes it from the server and the static surface.

## The commands

Every command that can write refuses a flag it does not know, naming the flag, before anything runs, and
`--dry-run` is the same as `--dry` wherever there is a dry mode; `--dry`, `--apply` and `--preview` take no value.
`promote` reads `--dir` as the folder it compares from, when no `--from` is given. The leave-off list a keeper keeps on
the Hub's screen is read by the Hub's portal build only: run from the command line, `publish`, `export`, `bridge` and
`articles` read `ORG_OS_NETWORK_LEAVE_OFF`, else `publish.leave_off`, and cannot see the Hub's state folder.

| Command | What it does |
|---|---|
| `init [--name N] [--adapter A] [--target T]` | Create the store and `kms.yaml` and the self card. |
| `lifecycle initialize` | Runs `config.load`, `index.rebuild`, `review.list`, `render.dashboard`, `render.site`. Writes `data/kb/index.json`, `data/kb/context.jsonld` and `src/data/kms-index.json`. Works. |
| `lifecycle close` | Runs `config.load`, `csis-review` (agent skill), `bridge`, `emit-contributions` (agent skill), `federate.check`, `index.rebuild`, `render.site`, `render.dashboard`, `publish.plan`, `sync.push`. **It sends nothing**: `publish.plan` is `publish` run dry, whatever `publish.apply` says, and names the command that publishes. A canon has nothing to plan, and that step says so. It writes a site page only for an entry a person reviewed and whose `public_use` is published (the `bridge` verb is not narrowed). A step that fails exits 1. |
| `bridge` | Upserts store objects into the org-os registries named in `src/bind.mjs` (for example `resource` into `data/resources.yaml`, `signal` into `data/signals.yaml`; `encyclopedia-entry` becomes markdown under `src/content/docs/kb/`, in a public plane only, for what `publish` selects and cut to its public fields; elsewhere no page, and the report says why). Upsert by `id` or title slug; never deletes rows. |
| `render` | With no argument prints the ASCII dashboard section. `render site` writes the index JSON for a site. `render map`, `render map html` and `federate frontier` belong to the federation map ([FEDERATION-MAP](FEDERATION-MAP.md)). |
| `federate add --card <file>` | Validate a peer's `source-system` card and store it as a peer; records it in `kms.yaml`. A peer card that slugs to the instance's own name is refused. |
| `federate check` | For each peer, checks fork-compatibility against its `peer_extensions` file, or reports it skipped. |
| `federate contribute --peer <slug>` | Draft only: returns the plan with the peer's `return_path`; applies nothing. |
| `ingest [--connector N] [--dry]` | Pull from the declared connectors. Not part of any lifecycle event. |
| `publish [--dry] [--apply]` | Plan or write the publication. Plan mode is not read-only; `--dry` is. Refused in a canon, and in an instance with no plane role (a private library: "This library is private: it publishes nothing itself. To publish, name a public plane in kms.yaml, run `export` here, then `publish` in the plane."). 'Private' names the library's role, not its repository: a library with no public side publishes nothing itself, but kept in a public repository its entries are files anyone can read there, and the command cannot know which kind of repository it is in. See [KMS-PLANES](KMS-PLANES.md). |
| `export` | Canon only: project what passes the gate into the public plane. |
| `validate` | Canon only: re-gate the public plane against the live canon. Exit 1 on any error. |
| `promote --from <dir> --to <dir>` | Not an entry promotion: compares a package directory with its canonical copy by checksum and lists `new`/`changed` files. It never copies (`applied` is always `false`). |

`ingest`, `publish`, the connectors, the standard.site documents and the exit-code rules are in [CONNECTORS](../packages/org-os-kms/docs/CONNECTORS.md).

**Exit codes.** `{error}` results (unknown verb, bad `federate` subcommand) exit 1. `publish`, `ingest` and `validate` also exit 1 on `ok: false`. Other verbs keep fail-soft results and exit 0.

A sequence that actually works in an existing instance (each step run against a scratch instance):

```bash
node packages/org-os-kms/src/cli.mjs init --name my-commons
node packages/org-os-kms/src/cli.mjs lifecycle initialize     # index + dashboard + site data
node packages/org-os-kms/src/cli.mjs ingest --dry             # only if connectors are declared
node packages/org-os-kms/src/cli.mjs bridge
node packages/org-os-kms/src/cli.mjs publish --dry            # read-only preview
# add `publish: { base_url: https://example.org }` to kms.yaml (or `publish: { static: false }`)
node packages/org-os-kms/src/cli.mjs publish                  # plan mode: mints ids, writes the static surface
git add -A && git commit                                       # ids, indexes, registries and public/ are all generated files
```

`publish` in plan mode (no `--apply`) still mints ids into your YAML and, unless `publish.static: false`, regenerates the static surface (`public/` by default; it requires `publish.base_url`). Commit the result before anything that pushes.

## What 0.2.0 adds

`org-os-kms` 0.2.0 shipped with org-os 0.7.4. Every new key is off or absent by default, so an instance that sets none of them behaves as before. In brief, with the detail in [CONNECTORS](../packages/org-os-kms/docs/CONNECTORS.md):

- **A read-only Hypercerts and Certified connector** (`hypercerts`). It reads the public Hypercerts API with GET requests and no login, and refuses to run unscoped: the accounts a DID follows on Certified (`follows_of`) plus listed `dids`. Organizations, activities and attachments become candidates that land `raw` and not public. An optional Constellation backlink lookup is off unless `constellation.enabled` is exactly `true`, and nothing in kms acts on what it returns yet.
- **A matching-only floor in core** (`src/visibility.mjs`). An object of a visibility-gated pack is published only when it holds every `publish_requires` value; the floor is applied in `publish`, `planPublish`, the registry bridge and `export`, and no instance gate can widen it. A public record is cut to the pack's `public_fields`, and any value in it that names a non-public object is scrubbed by exact match. Free text is not scrubbed: a private object named in prose is published.
- **Claims for a node** (`claims reconcile`). An object published from the instance's own account so a node appears before it has one. It publishes only with `publish.claims: true`, `publish.claim_publisher` set, `claim_status: claimed` and the node's consent date (`consent_atproto`). When the node publishes its own record, `claims reconcile` marks every claim for it superseded, and the next `publish` removes them.
- **Certified update drafts** (`certified draft`, with `publish.certified_drafts: true`). For each eligible `signal` it writes the exact record a node would post to its own Certified feed, as `renders/certified-updates/<slug>.json`. Nothing is sent: the command takes no credentials and logs in nowhere; the node's own session posts the file.
- **Readable pages** (`publish.pages: true`). `publish` also writes `index.html`, a page per kind and a page per entry under its output folder, for this instance's own published entries, with the house fonts (`render.fonts`) and your field words (`render.labels`). See [KMS-PUBLISHING](KMS-PUBLISHING.md).
- **Visibility-gated packs**, and the first one, `org-os-needs-offers`. See [KMS-EXTENSION-PACKS](KMS-EXTENSION-PACKS.md).

**In the Hub.** Since org-os 0.7 the admin app has the commons' pages (`/c/knowledge`): its setup and its entries, read through this package, with an edit to the canon prepared and applied in one commit. They work on a member's own machine only; the hosted image does not carry `org-os-kms`.

## Where its state lives

| Path | What | Written by |
|---|---|---|
| `kms.yaml` | Configuration, self and peer references | `init`, `federate add`; by hand |
| `data/kb/<schema>.yaml` | The objects | adapters, `ingest`, `publish` (ids), by hand |
| `data/kb/index.json`, `data/kb/context.jsonld` | Derived index and JSON-LD context | `lifecycle initialize` (`index.rebuild`) |
| `data/kms-published.json` | Manifest: which `id` is on the AT Protocol server at which `at://` address, with hashes. Includes the standard.site section | `publish --apply` |
| `data/kms-cursors.json` | Ingest cursors, one per connector (`kms.yaml` is never rewritten) | `ingest` |
| `renders/certified-updates/<slug>.json` | Certified update drafts for a node to post | `certified draft` |
| `renders/preview/` | The steward's preview of the whole canon, internal titles included: gitignore it, never publish it. A public plane refuses to write it, and `validate` and `publish` fail while a plane holds it | `render pages --preview` (in the canon or a private library) |
| `public/` (or `publish.static_dir`) | Static JSON surface: `api/**`, `.well-known/knowledge.json` | `publish` (the whole `api/` subtree is wiped and rewritten) |
| `src/data/kms-index.json` (or `render.site_data`) | Index copy for a site | `render site`, `lifecycle initialize` |
| `data/resources.yaml` and other registries | Rows bridged from the store | `bridge` |
| `.workorders/` | Framework ingest work orders | `toolkit-framework ingest` |

## What is not built, and a broken path

- Nothing wires `lifecycle close` into the agent `/close` command.
- The `geo` storage adapter is a stub. Resolving each AT Protocol peer's own server (a DID document lookup) or reading from a relay is not implemented; all peers must be reachable on the one `atproto.pds`.
- The walk-up setup path (fork the repository, `npm run setup`) does not work for a newcomer; a clean-room test on 2026-08-21 found seven blockers. The supported route is the clone described in [SETUP-PATHS](SETUP-PATHS.md).

Next: [KMS-PLANES](KMS-PLANES.md) for the canon, the public plane and the publication gate; [CONNECTORS](../packages/org-os-kms/docs/CONNECTORS.md) for pulling and publishing; the package [README](../packages/org-os-kms/README.md). Publishing to standard.site and AT Protocol is in [KMS-PUBLISHING](KMS-PUBLISHING.md); the federation map is in [FEDERATION-MAP](FEDERATION-MAP.md).
