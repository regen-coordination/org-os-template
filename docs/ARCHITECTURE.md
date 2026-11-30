# Architecture

org-os is a set of plain files in a git repository, plus scripts that read and write them. There is no server, no database and no daemon in the core. The Hub (`packages/admin`) is an optional web app on top of the same files. An agent host (Claude Code, OpenCode and others) reads the files, runs `npm run` scripts, and commits. Everything else on this page follows from that choice.

This page describes how the framework repository is put together and why. For a map of what an instance contains, see [Overview](OVERVIEW.md); for how an agent behaves inside it, see [Agentic architecture](AGENTIC-ARCHITECTURE.md).

**Honest scope.** Every instance today is operated by the maintainer. Federation between instances is a manifest plus scripts that read it, and, since 0.7.4, link records the Hub can publish to each org's own atproto account on an operator's confirmation; those have been tested against a mocked atproto server, not run on live accounts (see [Federation](FEDERATION.md)). The "fork the repository and answer an interview" setup (`npm run setup`) does not work for a newcomer; the clone (`npm run clone:framework`) is the supported route (see [Setup](SETUP.md)).

## The layers

```
 agent host:  Claude Code (.claude/)   OpenCode (.opencode/)   Cursor (.cursor/commands/)
              Hermes (skills/commands/)   Berd (.agents/)
                   |  reads files, runs npm scripts, commits
 ------------------+---------------------------------------------------------------
  1 identity   MASTERPLAN  SOUL  IDENTITY  USER  AGENTS  TOOLS
    + memory   MEMORY  DECISIONS  HEARTBEAT  memory/YYYY-MM-DD.md
  2 registries data/*.yaml --npm run generate:schemas--> .well-known/*.json
                                                         (checked by validate:schemas)
  3 skills     skills/<name>/SKILL.md          commands: .claude/commands/*.md
                                                 --npm run sync:commands--> other hosts
  4 federation federation.yaml (+ data/instances.yaml in the framework repository)
                 read by analyze:instances, sync:upstream, check:divergence
  5 knowledge  knowledge/   data/sources.yaml   graphify-out/   packages/org-os-kms
  6 optional   packages/ (23 directories, the Hub among them)   modules/ (5)   site/   deploy/hub/
 ------------------+---------------------------------------------------------------
                   git (history, branches, the vault safety guard)
```

The layers are directories and conventions, not processes. A layer exists if its files exist and a script or an agent reads them. Each is described below with the check that backs it.

### 1. Identity and memory

Six files at the root say who the agent works for: `MASTERPLAN.md` (strategy and mandate), `SOUL.md` (mission, values, voice), `IDENTITY.md` (name, type, chain identifiers), `USER.md` (the operator), `AGENTS.md` (operating manual) and `TOOLS.md` (local environment notes, never credentials). Four more record what happened: `MEMORY.md` (index), `DECISIONS.md` (what was decided and why), `HEARTBEAT.md` (live tasks) and `memory/YYYY-MM-DD.md` (daily logs, appended, never overwritten).

`AGENTS.md` numbers a ten-step startup sequence: nine files in order (`MASTERPLAN.md`, `SOUL.md`, `IDENTITY.md`, `USER.md`, `MEMORY.md`, the latest daily log, `HEARTBEAT.md`, `TOOLS.md`, `federation.yaml`) and then a parity check, `npm run validate:schemas`. `npm run initialize` gathers the same state for the session dashboard (`scripts/initialize.mjs`; the sections shown are set by `dashboard.yaml`). Why files: an agent with no memory of last week can read what happened, and a human can edit any of it with a text editor and see the change in git.

### 2. Registries and generated descriptors

`data/*.yaml` is the source of truth for structured facts. The framework repository has 18 registry files in `data/`: members, projects, finances, governance, meetings, ideas, funding opportunities, relationships, sources, events, channels, assets, ecosystems, knowledge gaps, knowledge manifest, and three that exist only in the framework (`instances`, `skills-matrix`, `packages-matrix`). A `data/federation/` directory holds a cache.

An instance of 0.6 may hold more: `data/systems.yaml` (the outside systems it uses), `data/boards.yaml`, `data/proposals.yaml` (the proposals ledger), `data/library.yaml` and `data/visibility.yaml` (what is public). 0.7 adds `data/tasks.yaml`, `data/collections.yaml` (with each collection's records in `data/collections/<id>.yaml`), `data/imports.yaml`, and, on a hub, `data/federation-requests.yaml` and `data/invites.yaml`; the workspace's pages are Markdown files in `pages/`. The one list is `packages/admin/lib/registries.mjs` (24 registries). `data/governance.yaml` holds the org's roles and rules: for each class of change (`schemas/change-classes.json`), who may propose it and how it is decided. `npm run validate:data` checks every registry against the admin app's schemas, and `npm run validate:governance` checks that the rules are well formed and that no commit in the history went around them (a governed commit needs an `Org-Proposal` trailer naming a ratified proposal). Both need `packages/admin`, so an instance does not receive them: they run from the framework checkout with the instance's path, and in the framework's own `.github/workflows/validate.yml`. `npm run migrate` brings a 0.5 instance to 0.6 with the scripts in `scripts/migrations/`.

`npm run generate:schemas` (`scripts/generate-all-schemas.mjs`) reads them, with `federation.yaml`, and writes into `.well-known/` the EIP-4824 documents (`dao.json`, `members.json`, `proposals.json`, `activities.json`, `contracts.json`, `governance.md`), the DAOIP-5 grant pools and applications and the DAOIP-3 attestation issuers when there are any, and `meetings.json`, `projects.json`, `finances.json`, `ideas.json`, `knowledge.json` and `federation.json`. It writes only what `data/visibility.yaml` makes public, and nothing at all without `identity.daoURI` in `federation.yaml`. The builder is `packages/admin/lib/standards/`; an instance, which does not receive `packages/admin`, gets a copy in `scripts/lib/standards/` from the clone. The framework's own `daoURI` is empty, so here the command writes nothing, and the `.well-known/*.json` files in this repository were left by the earlier generator (`dao.json` written by hand, pointing at the raw files in this repository). `skills.json` comes from `npm run generate:skills`. `scripts/clone-framework.mjs` renders a new instance's first `dao.json` from `dao.json.template`; the builder does not read the templates. `schemas/` holds the JSON-LD and JSON Schema definitions and the change classes (ten files). A workflow (`.github/workflows/generate-schemas.yml`) runs the generator on pushes that touch `data/` and daily.

Why generated, not hand-written: one place to edit, and a published descriptor that cannot drift from the registry it came from. See [Data model](DATA-MODEL.md) and [EIP-4824 guide](EIP4824-GUIDE.md).

### 3. Skills and host commands

A skill is a directory `skills/<name>/` with a `SKILL.md`: frontmatter plus instructions an agent follows. This repository has 36. They are not code the framework runs; a host loads the file when its description matches the task. See [Skill specification](SKILL-SPECIFICATION.md) and, for the path from one instance's skill to the framework's, [Skill promotion](SKILL-PROMOTION.md).

Slash commands (`/initialize`, `/close`, `/commit`, `/handoff`, `/skills`, `/sync`) are authored once in `.claude/commands/`. `npm run sync:commands` regenerates `.opencode/commands/`, `.cursor/commands/` and `skills/commands/` (the form Hermes reads) from them. See [Commands](COMMANDS.md) and [Host integration](HOST-INTEGRATION.md).

### 4. Federation

`federation.yaml` declares the instance's identity, its `peers`, `upstream` and `downstream`, the agent configuration and the `packages` it enables. What reads it: `npm run validate:structure` and `validate:schemas` (shape and lineage), `npm run initialize`, `npm run analyze:instances` (a drift report into `memory/reports/`, run weekly by `.github/workflows/drift.yml`), `npm run check:divergence` (compares scripts between the framework and instances), `npm run sync:upstream` and `npm run sync:packages`.

Two design choices are visible in the code. First, an instance is a clone with its own history, not a fork that tracks the framework's: `clone-framework.mjs` writes `metadata.genesis_commit`, and `sync-upstream.mjs` is pull-based (fetch, rebase, run migrations, validate, record `last_sync_commit`) and refuses to run on a dirty working tree. Second, nothing pushes to a peer: there is no skill broadcast or knowledge exchange between instances, and the trust levels in `federation.yaml` are recorded, not enforced. Since 0.7.4 an instance can ask to join a hub's network from the Hub's Federation page (on a member's own machine; those routes are off on a hosted Hub). The hub decides under its own rules, and each side then publishes its half of the membership link to its own atproto account; the link's state is worked out from both sides each time and never stored. Every write to an atproto account is planned and confirmed first; the network's record types are named under `org.orgosnetwork`, a domain that isn't registered yet, and nothing is written under it until it is. Details and the list of what is not built are in [Federation](FEDERATION.md); the health check and file-level sync are in [Instance doctor](INSTANCE-DOCTOR.md).

### 5. Knowledge

`knowledge/` holds the knowledge index (`knowledge/INDEX.md`); `data/sources.yaml` and `repos.manifest.json` register what feeds it; `npm run knowledge` compiles and lints it (`compile-knowledge.mjs`, `lint-knowledge.mjs`). `graphify-out/graph.json`, when present, is a graph built by the external `graphify` CLI and read by `scripts/graph-status.mjs` and `scripts/graph-gaps.mjs` (see [Graphify](integrations/graphify.md)). The map of an instance's federated neighbours is in [Federation map](FEDERATION-MAP.md). `packages/org-os-kms` is the optional knowledge-management system built on `packages/toolkit-framework`. See [KMS](KMS.md), [KMS planes](KMS-PLANES.md) and [KMS publishing](KMS-PUBLISHING.md); its extension packs are in [KMS extension packs](KMS-EXTENSION-PACKS.md) and [Territory pack](TERRITORY-PACK.md).

### 6. Optional code: packages, modules, site

`packages/` holds 23 directories of optional code (the [admin app](ADMIN-APP.md), called the Hub, where members stage changes to the records and pages and apply or propose them under the org's rules, with a SQLite file outside git for what only some members may read; the KMS; the [federation map](FEDERATION-MAP.md); the instance doctor; `regen-agents`, four specialist agents in TypeScript; integrations for OpenCode, Hermes, Buzz, Paper, Cloudflare and others). `federation.yaml`'s `packages:` map says which an instance enables, and `npm run sync:packages` copies them in. `modules/` has five `module.yaml` manifests (`org-os-berd`, `org-os-buzz`, `org-os-cloudflare-os`, `org-os-instance-doctor`, `org-os-paper`); `scripts/modules.mjs` validates a manifest's shape and nothing else: the engine that would install modules and write `data/modules.yaml` is not built. See [Packages](PACKAGES.md) and [Modules](MODULES.md). The core does not depend on any of them: an instance with none still has layers 1 to 4.

The Hub runs in two ways. On a member's own machine it binds `127.0.0.1`, and whoever is at the machine acts as the member whose `handles.git` matches `git config user.email`; the launcher (`npm run open`) opens, creates or adopts an instance and starts its Hub. Hosted, it runs from one container image (`deploy/hub/Dockerfile`), members sign in (an emailed link, a Bluesky or Certified account, or a wallet), and their Roles decide what they read. A hosted Hub writes nothing to its instance by default (`HOUSE_INSTANCE_WRITES=off`): it follows the instance's remote, fast-forward only. The Hub writes commits only under `data/`, `pages/`, `memory/`, `docs/plans/`, `docs/agent-plans/` and `federation/outgoing/`, and to `IDENTITY.md`, `federation.yaml`, `MEMORY.md`, `HEARTBEAT.md` and (when a proposal is ratified) `DECISIONS.md` (`assertWritablePath` in `packages/admin/server/git.ts`). See [Admin app](ADMIN-APP.md).

## Design principles the code bears out

1. **Files are the interface.** Agents and humans use the same files. No layer needs a running service, so any host that can read files and run a shell works.
2. **One source of truth, generated outputs.** Registries in `data/*.yaml` are edited; `.well-known/` is generated and validated (`npm run generate:schemas && npm run validate:schemas`).
3. **Draft and present.** `AGENTS.md` section 6 lists what an agent does without asking (read, write memory and heartbeat, generate schemas) and what needs the operator (external messages, on-chain actions, publishing, identity files, financial actions, changes to federation peers).
4. **Git is the safety net, and it is guarded.** `.claude/settings.json` denies stash, clean and hard reset and runs `scripts/guards/deny-destructive-git.mjs` before every Bash call. `npm run vault:snapshot` pins the working tree, tracked and untracked files (not gitignored ones, and only since 0.7.4), to a ref, and `npm run vault:audit` compares the root content files afterwards. `scripts/operator-setup.sh` installs `scripts/hooks/pre-commit`, which blocks commits to `main`. See [Vault safety](VAULT-SAFETY.md).
5. **Local autonomy.** An instance is complete without peers. Federation is opt-in and pull-based.
6. **Optional means optional.** Packages and modules are enabled per instance, and the validators do not require them.

## What earlier versions of this page described

Earlier versions drew a "knowledge commons" layer at the centre of the system, with automatic capture and a weekly hub sync, a council coordinator agent, a Monday and Friday sync schedule, a network of nine pilot nodes, and an integration layer for Telegram, Discord, Gardens, Hats, Safe and Celo. Status today:

- **Not built:** the knowledge-commons centre (`federation.yaml` has `knowledge-commons.enabled: false`), the council agent, any scheduled sync between instances (the only schedules are the weekly drift report and the daily schema regeneration above), and integrations for Telegram and Discord.
- **Built in the admin app (0.6):** Gardens, Hats and Safe, on chains that include Celo, as outside systems in `data/systems.yaml`. Drivers in `packages/admin/server/systems/` read them, and an action on one is prepared as a Safe transaction for the Safe's signers; nothing in the framework signs or sends a transaction. See [Admin app](ADMIN-APP.md).
- **Built in the admin app (0.7):** compose and deploy. A DAO (a Safe, a Hats tree, a signer gate, a Snapshot space, an ERC-4824 registration) is composed as records in `data/systems.yaml`, its deployment is prepared step by step, and what the chain holds is read back as an ordinary change. Built for Sepolia and tested against a fake node; the Hub never signs.
- **Exists as optional code:** `packages/regen-agents` has four specialist agents (agriculture, commons governance, impact measurement, bioregional intelligence) and a coordinating "super-agent", in TypeScript, with adapters to the meeting-processor, knowledge-curator and funding-scout skills. It has no tests, and no script in the framework calls it; `data/packages-matrix.yaml` records two instances as using it, which this repository cannot confirm. See [Packages](PACKAGES.md).
- **Dormant or draft:** `packages/koi-bridge` (a skeleton, its README says "Needs Testing"), `packages/koi-opal-bridge` and `packages/egregore-core` (an OpenCode adapter) are listed as dormant in `data/packages-matrix.yaml` with no instance using them, and have no tests. Nothing in `scripts/` calls them. See [KOI](integrations/koi.md) and [Egregore](integrations/egregore.md).
- **Runtimes:** `federation.yaml` names `openclaw` and `regen-eliza` under `integrations.agent_runtimes`; the repository holds no configuration for either.

## Key files

- Identity and rules: `federation.yaml`, `SOUL.md`, `AGENTS.md`, `MASTERPLAN.md`
- Tooling: `scripts/` (see [Commands](COMMANDS.md))
- Skills: `skills/*/SKILL.md`; `SKILLS.md` is generated by `npm run generate:skills`
