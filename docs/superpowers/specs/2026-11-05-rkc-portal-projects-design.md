# The Regen Knowledge Commons portal: projects, people, calls — design

- **Date:** 2026-11-05
- **Status:** written from a grilling session with the operator (Q1–Q27, every recommendation accepted, two
  with additions). Not built. Mockups come before code (§9).
- **Origin:** the operator's proposal at the 2026-11-05 Regen Knowledge Commons sync: "a public page … show the
  connections between the projects, who is leading each one, and how to contact". Record:
  `regen-coordination-os/repos/regen-toolkit/packages/operations/meetings/261105 Regen Knowledge Commons Sync.md`.
- **Words:** this document uses the terms in `CONTEXT.md` § Knowledge commons → *Portal map* (Portal, Project,
  Organisation, Home, Lead, Participant, Contact, Connection, Call, Confirmed). Read them first.
- **Next:** a plan (`superpowers:writing-plans`), then a builder on a new branch. This file is copied into the
  build branch's `docs/superpowers/specs/` when the branch is cut, because seats don't read outside their worktree.

---

## 1. Intent

The network's work is spread across organisations that don't show it together. Funding Commons sits under
Regen Commons, GrowFi is moving to ReFi DAO, the ReFi DAO Knowledge Commons grew out of the working group, and
Weave is Afo's own. There is no place to see the bundle: what each project is, where it lives, who carries it,
who works on it, how to reach them, and how the projects connect. So each person fundraises alone for their
own project, and the group can't plan proposals together.

The portal makes the bundle visible. It becomes a base for finding each other, for planning funding together
(tied to Afo's Funding Commons / Weave), and for the participation pathways the operator has been planning for
the ecosystem.

**Who it is for (Q1).** First, people in the network: stewards, builders, people at the RC, ReFi DAO and
Knowledge Commons calls. Second, a partner or funder the group sends a link to, for one project or a few. It is
not a marketing site for the network.

## 2. Goals, non-goals, anti-goals

**Goals**
- One page where anyone in the group finds any project's home, lead, contact, participants and connections.
- Two map views, *Projects by home* and *People*, so the people who connect projects become visible.
- Organisations, open calls, ideas and funding shown alongside the projects, as ways in.
- Built so it can grow into the base for joint funding planning, not as a one-off picture.

**Non-goals (for now)**
- Public hosting. It runs from the operator's laptop until the leads' yes and the group's nod (§8).
- Editing from the public page. No write routes on the portal (Q18).
- Syncing with other listings (Q21). Holding offers and needs, which are Weave's job (Q25).
- Languages other than English (Q22).

**Anti-goals** (failures even if the page technically works; Q22)
- Ranking, "featured" projects, or anything that orders projects by importance.
- Funding amounts that the project has not already published itself.
- A people directory or profiles: no person pages, bios or photos.
- Any claim that a project belongs to the Regen Knowledge Commons when its home is elsewhere.
- Anyone named publicly without their own yes.

## 3. Whose portal (Q2, Q7)

It is the **Regen Knowledge Commons portal**: the public page of the RKC Hub, on the demo instance
`~/.cache/lf-worktrees/regen-commons-proto` (identity "Regen Knowledge Commons", type Network; peers `refi-dao`
and `regen-coordination`). Every project links to its own home, so the page speaks for no other organisation.
If Regen Commons later wants this as its own portal, it moves there.

"Portal" means an organisation's public page on its Hub, per the operator's rename of 2026-11-05 (route
`/portal`, `/door` redirects). Three other uses of the word are out of date or mean something else:
- DAO-OS `CONTEXT.md` (feat/house) still says "Public door" and lists "portal" as a word to avoid.
- refi-dao-os `CONTEXT.md:141` calls a local node's interface onto its own instance a "Portal".
- `docs/superpowers/specs/2026-10-21-federated-portals-design.md` uses "portal" for publisher/reader/channel
  surfaces.

**Flag these to their owners. Do not edit those repos from this work.** This portal is a *publisher's* page in
the 10-21 spec's terms: it shows the RKC instance's own records.

## 4. The model (Q3, Q4, Q9, Q11, Q12, Q14–Q17)

**Organisation:** a home that has members and can house projects. What refi-dao-os or Regen Coordination calls
an "initiative" (a body of people) is an Organisation here. This fits refi-dao-os's rule (`CONTEXT.md:227`) that
a project led by a node, initiative or person is theirs, never listed as ReFi DAO's: the home decides what
counts as its own project.

**Project:** a named piece of work with **exactly one Home** and **one Lead**. The Home is an Organisation or
"independent" with a named person. An earlier home is kept as a *came from* Connection. A project shows:
- name;
- one line on what it is;
- its home, and where it came from;
- the lead and their contact;
- participants;
- status;
- links (site, repo, docs);
- connections;
- a link to its Weave entry when one exists;
- "last checked" (a date) and the sources behind each fact.

**Status** is one of `active`, `early`, `paused`, `ended`. *(Revised 2026-11-05, §13.)* A change of home in
progress is not a status. It is a `moving_to` organisation field, and the page reads it as "moving to ReFi DAO"
(GrowFi now). The July Guide keeps home and activity as separate dimensions.

**Connection:** one of five kinds, spelled as the toolkit's existing relationship words so that each one can later
become a framework `relationship-record` unchanged. The page shows the plain label. Nothing else is added until
a real case needs it.

| Stored as | Shown as | From → to | Example |
|---|---|---|---|
| `uses` | uses | project → project | the ReFi DAO Knowledge Commons uses org-os; Regen KOI uses KOI |
| `funds` | funds | organisation or project → project | a pool funds a project; copied onto the entry from a public source with the source cited (co-fund's register can be one; no co-fund reader in this build), optional `mechanism` |
| `part_of` | part of | project → project | a sub-project |
| `collaborates_with` | works with | project → organisation (not its home) | |
| `hosted_by` with an ended scope | came from | project → organisation | an earlier home (GrowFi) |

Each connection carries its source, and optionally a scope or date.

**People:** a **Lead** and **Participants** for each project. *(Refined in the plan, 2026-11-05.)* They are kept in
the private people file, not on the entry. kms's export copies an entry's fields to the public plane as they are,
so a name on the entry would leave before its owner said yes. The portal joins people to projects when it builds
the page. **People are never records of their
own.** The framework enforces this: `packages/toolkit-framework/src/publishable.mjs:25` throws "person is never
publishable". Each person has a short **private handle**, so the same person on several projects is counted
once. Merges are recorded there, e.g. Regis Chapman = Durgadas. The handle list is never published.

**Contact:** one public channel the lead chooses: a forum profile, a handle, a website or a project address.
It is never a personal email unless given for this purpose. With no contact, the home organisation's channel
stands in.

**Confirmed:** a project, idea or person whose subject has said yes to appearing on the public portal.
- A project needs its lead's yes.
- Each participant needs their own yes, not the lead's.
- An idea needs its proposer's yes.
- The yes is stored on the entry with its date and the channel it came through. *(Revised, §13.)* It uses
  refi-dao-os's existing field shape:
  - a project's lead's yes is `lead_consent: yes | no | unasked`;
  - a call's host's yes is `host_consent`;
  - an idea's proposer's yes is `proposer_consent`.

  The date and channel go in `consent_note`, a framework private field that never leaves the instance. An entry
  without a yes carries `public_use: requires-community-consent`, so the framework floor refuses it before the
  instance gate is reached.
- Anyone can withdraw, and they disappear at the next build.
- Use kms's existing public setting as the gate, so "nothing public without confirmation" is kms's gate doing
  its job (kms-admin Q-2: public use is the publication decision).
- **Two conditions, both required** (from Q5 + Q10): the subject's recorded yes (date and channel), and the
  operator's review of the entry's text, since every entry is agent-drafted. The instance's publication gate checks
  both. A lead's yes alone never publishes unreviewed text.
- Unconfirmed participants are counted on the public page ("and 2 others"). The members' preview (§8) shows every name,
  each labelled confirmed or not.
- The operator's own projects can be confirmed straight away.

**Storage (Q9, Q16).**
- Projects and organisations are knowledge entries in the demo instance. `organization` is an existing type
  (`packages/toolkit-framework/schemas/organization.yaml`).
- `project` exists only as a type name (`schemas/extension-entities.yaml:32`, "A bounded initiative", maps to
  `case-study`), with no entry schema. Add it first as a **kms extension pack** on the demo instance. Move it
  into the framework later if it holds up.
- Connections are stored on the project entry.
- **Calls, ideas and funding opportunities are kms entries too** (extension types `call`, `idea`,
  `opportunity` in the same pack), so the whole portal sits behind one gate and one pipeline, kms's. The house
  registries on the demo instance (`data/events.yaml`, `data/ideas.yaml`, `data/funding-opportunities.yaml`, all
  empty, under L5's visibility gate) are not used for this. That matches PF-R6: the canon is published by the
  commons, through kms's gate. *(Builder's call, made in review.)*
- **Ideas from other instances are copied in by hand.** Peers expose only what their own gates publish, and
  ideas there are members-only. So an idea is redrafted as an RKC entry citing its home record, with the
  proposer's yes stored on the RKC entry.
- **The demo instance's changes go on a branch** (`portal-projects`) in `regen-commons-proto`, not on `master`,
  so the `demo-ready` tag, `demo/reset.sh` and the existing kms walkthrough (`WALKTHROUGH.md`) stay intact and
  runnable. *(Builder's call, made in review.)*

## 5. The page (Q13, Q20, Q24–Q26)

*Superseded by §14: the section list below (no Ideas, Writing or Organisations sections; calls sit in their host's place), the map's two views, and the organisation bands.*

Top to bottom:

1. **Heading:** what the Regen Knowledge Commons is. The operator writes or approves the copy.
2. **Map:** two views, *Projects by home* (the default) and *People*.
   - *Projects by home* groups projects under their home organisation and draws connections between them.
   - *People* draws each confirmed person once, connected to every project they are named on.
   - Selecting anything opens its record in the inspector.
3. **Projects:** data rows of project · home · lead · contact · status. Each opens the project record.
4. **Organisations:** the homes, each with its projects and its own way in (its site, forum or membership form).
5. **Calls:** recurring gatherings that their host has said are open to newcomers.
   - Each call shows its host, cadence, time zone, how to join, and who it is for.
   - Where the host keeps the meeting link private, show "ask <contact>".
   - Candidates: the RKC sync, the RC community spotlight, Regen Commons' cohort calls if they run again, and
     Bread's governance call if Bread agrees.
6. **Ideas** *(early on 12 Nov)*: from an ideation system, each under its home organisation with who proposed it.
   - *(Revised, §13.)* The stage is refi-dao-os's three-stage model, **idea → proposal → project**, plus an
     `outcome` (`parked`, `declined`, `withdrawn`, `done`, `stopped`).
   - The home's own word is kept beside it in `home_status`, e.g. lf-work-os's `surfaced`. The mapping: surfaced →
     idea; proposed or approved → proposal; developing or hatched → project.
   - An idea that became a portal project shows inside that project ("hatched from"), not in Ideas.
   - Only ideas already shown to members in their home's system, using the home's reviewed public title and text.
     For 12 Nov that is refi-dao-os only (idea-001, idea-031). Every lf-work-os idea is `visibility: internal`
     today, so none enters until the operator opens one.
7. **Funding** *(early on 12 Nov)*: where the portal meets **Funding Commons / Weave**, without copying it.
   - It lists opportunities the group has named (e.g. the Mozilla local-AI call) with the projects that fit them.
   - It links through to Weave for matching.
   - Until Afo says how Weave can share its entries, it links only.
8. **Writing:** the commons' already-published knowledge entries.

The portal's DAO sections (`who`, `fund`, `treasury`, `decisions`; `portal.ts:84`) are empty on this instance,
and the page already drops empty sections.

**Look:** the DAO-OS house elements are the design language: the map with inspector, record header, field rows,
data rows and portal editorial. Use them and re-architect onto them. Do not apply their tokens to a new layout.
The operator ruled this on 2026-10-29: "build with the DAO-OS interface" means rebuild on its elements.

## 6. How it gets built (Q8)

**Where:**
- A new branch **`feat/portal-projects`** off `feat/platform-full`, in its own worktree.
- This keeps it clear of the work running on `feat/platform-full` (L6/L7) and of refi-dao-os Lane I's lanes
  (PR A, L9 hosting/`door:build`, `feat/house-signin`).
- It targets **PR C or later**, never PR A (freezes Nov 11) or PR B (Nov 22).
- Merging into `feat/platform-full` waits for the operator. Nothing is pushed.

**What exists (recon 2026-11-05, on `feat/platform-full`):**
- The portal lives in `packages/admin/app/src/portal/`: `PortalPage.tsx`, the model `portal.ts`
  (`portalSections`, `portalFacts`, `portalLead`, `publicOnly`), `MapPlate.tsx`, `PortalSection.tsx` and others.
  CSS is in `app/src/design/css/portal.css`.
- The sections are fixed in `portal.ts:84`. An instance can only rename sections and rewrite their leads
  (`portal.ts:72-75`). It **cannot add a section**: that is the platform change this work makes.
- Today the portal renders fixtures only: `App.tsx:66-67,144-153`, the `PORTAL_PUBLIC` ReFi DAO sample.
- Its intended sources are listed in `portal.ts:5-27`.
- The L9 spec (`docs/superpowers/specs/2026-10-30-dao-os-l9-door-hosting-design.md` §3.1-3.2) says the hosted
  build reads `projectPublic` and `publicProjection` (plus public edges). The page and its model belong to L4c
  C5, which is in this track's scope. L9 only renders. `door:build` is not implemented.
- The kms map (`packages/org-os-kms/src/map.mjs`, rendered by `packages/org-os-federation-map`) has nodes of kind
  instance, frontier, source and ecosystem. It has **no project or organisation nodes and no project-to-project
  edges**. Projects appear only as a count.
- The public plane on `:4691` (kms `publish`, served by `regen-commons-proto/demo/start.sh`) is a separate
  pipeline from the portal. It already publishes `organization` pages.

**The change, in outline (details are the builder's):**
- The portal model gains instance-supplied sections for projects, organisations, calls, ideas and funding,
  drawn from the instance's public projection.
- The map plate gains the two views.
- The demo instance gains the `project` extension pack, the entries, and a way to show the portal from its own
  data instead of fixtures, on the laptop.

## 7. The first entries (Q10)

15–20 records, **picked by hand, not bulk-imported**. An agent drafts each one with a source for every fact, and
the operator reviews the batch once.

First in:
- The operator's projects: the ReFi DAO Knowledge Commons, org-os, co-fund, the members hub and the others in
  `lf-work-os/data/projects.yaml` that belong to this network.
- The ones named on 5 Nov: GrowFi, Funding Commons, Weave, KOI, Polymathy, SuperBenefit's local-AI work, the
  Bread solidarity fund / crowdstake.

Anyone else's entry is labelled "not yet confirmed by its lead" until they confirm.

**Sources, read once, cited, never synced or edited (Q21):**

| Source | What it gives |
|---|---|
| refi-dao-os `data/projects.yaml` | 34 records with leads |
| refi-dao-os `data/ecosystem.yaml` | 12 built projects with `builder` and `edges[{to,type,note}]`, the closest existing connections data |
| refi-dao-os `data/kb/organization.yaml` | 42 organisations, with `lead_consent` and `part_of` |
| regen-coordination-os `data/initiatives.yaml`, `data/nodes.yaml`, `knowledge/network/initiatives/index.md` | initiatives and nodes |
| lf-work-os `data/projects.yaml` and `data/relationships.yaml` | the only `contact` field anywhere |
| Regen Commons' initiatives listing at regencommons.com | where it shows them |
| The July handoff workbook `regen-toolkit/docs/RKC_Handoff_July_2026_FINAL_VERIFIED/02_Core/Canonical_DB.xlsx` (gitignored) | a check only, never a source of people (no lead or contact columns) |

The workbook's sheets are New Objects (878 rows), Object Type Crosswalk (66 organisations, 84 programmes), and
Relationship Leads (554, a check for connections). Its people rows are raw leads under its own caveat.

## 8. Consent, upkeep and going public (Q5, Q18, Q19, Q28)

- **Two views from one model (Q28).** The portal today shows public records only (`publicOnly`; "nothing on it
  needs a member"). This work adds a **members' preview**: the same page and map with every entry, each
  unconfirmed person, project or idea labelled, and every participant named.
  - The public portal is the same model through the confirmation gate: confirmed entries only, unconfirmed
    participants counted.
  - Both views are built in this work.
  - By 12 Nov the public view only has to work for the operator's own projects.
  - Showing the members' preview to signed-in members on a hosted Hub waits for Lane I's sign-in work
    (`feat/house-signin`). Until then it runs locally, behind a "members' preview" banner.
- **On 12 Nov:** the group sees the members' preview on the operator's screen.
- **After 12 Nov:** each lead, participant and proposer gets a short message from the operator with their draft
  entry, asking for a yes or corrections. Agents draft these messages and the operator sends them
  (draft-and-present).
- **Upkeep:** the operator curates until the group decides otherwise.
  - Every record shows "last checked" and a "correct this" link to the lead's contact.
  - Leads edit their own entries later, through Hub sign-in (Lane I's work). Not in this build.
- **Going public:** a deploy waits for the leads' yes and the group's nod. It also needs L9's hosted build, which
  is not this work.
- **Ask Afo once:** how Weave can share its entries (an export or a link format).

## 9. Before code: mockups (Q13)

*Superseded by §14: the pick "A with C integrated" (organisation bands) was itself replaced in iterations 2–3.*

Show the operator two or three mockups in a browser, built from **real draft records** on the DAO-OS elements:
- the map plate in both views;
- the data rows;
- a project record open in the inspector.

The operator picks one, and only then does the plan go to a builder.

## 10. Done on Thu 2026-11-12 (Q6, Q23)

The members' preview is shown from the laptop at the RKC sync (09:00 PST). Nothing hosted, nothing pushed. It
works if:
- Afo, Matty or rather can find any project named on 5 Nov, with its home, lead and contact, in under a minute
  without help.
- At least one of them points out a connection or a wrong home the operator didn't know about.
- **The bundle is visible:** everyone sees, in one place, the projects each of them works on and how those fit.
- **People can find each other:** the People view, shared projects and the Calls give a way in.
- **It's a usable base for funding planning:** the projects and the Funding section can be used to plan a
  proposal together, connected to Funding Commons / Weave.
- **It points at the ecosystem's pathways:** open calls and organisations' ways in are on the page.
- Afo's "who is it for?" is answered on screen: the network first, a link for a partner second.

## 11. Left to the builder

- The portal model's API for instance-supplied sections; how the map plate takes the two views.
- The `project` extension pack's exact fields, within §4.
- Where the private handle list lives in the demo instance (it must be gitignored or private-store, never
  public).
- How the demo swaps fixtures for instance data on the laptop.
- Map layout and drawing, using the federation-map element where it fits.
- Tests (temp directories for anything that runs git), route screenshots, and keeping existing suites green.

## 12. Next, separately: the Regen Commons proposal portal (Q27)

A second portal, as a visual proposal to accompany the operator's Regen Commons council proposal. It reuses this
portal's sections (map, projects, organisations, calls) and adds a **pathways board**: how Regen Commons could
open up, with set pathways for participation and growth.

- It gets its own design session after this document is accepted.
- The forum post (lf-work-os `docs/temp/2026-10-30-regen-commons-forum-reply-DRAFT.md`, rev 2) is not held for
  it. The post says a visual proposal is coming.
- It is draft-and-present: nothing is shown to Regen Commons until the operator says go.

## 13. Revisions after reading the network's own sources (2026-11-05)

Read before the plan ran: Matty's spreadsheet, the regen-toolkit and knowledge-commons repos, the framework, the
master doc and standards, Linear, and the ideation systems. The operator accepted every change below, and the two
calls marked *operator*.

**Where the portal sits**
- *(operator)* It is presented on 12 Nov as **the working prototype for Linear KC-27**, the Regen Knowledge
  Website: the commons' "front door" (library, 3D render, contribute; unassigned).
  - The operator may take KC-27 if the group agrees. Agents never write to Linear; the 2026-08-31 rule checks
    `assignee` and `createdBy` before any write.
  - It links Afo's **GROW-14** ecosystem support map and the Miro board (KC-16, Done) rather than redrawing either.
  - It names its relation to **KC-30** (Greenpill's knowledge map vs the commons graph) without deciding it.
  - The rest of Linear's neighbours: Ecosystem Federation & Deployment (KC-17, customer profiles), and Org OS
    Implementation (KC-35/36/14, lead Luiz).
- **In the toolkit's own terms** the map is a view of **Layer 3, Resource Graph & Ecosystem Atlas**
  (`regen-toolkit/docs/MASTER.md:944-968`): the graph is the registry, the Atlas is the lenses over it. The page
  says "inclusion is not endorsement" (`MASTER.md:965`). People are contextual signals attached to projects,
  never public nodes without consent (`MASTER.md:26623`). The "correct this" link and the yes map onto the master
  doc's Consent/Visibility Note fields (`MASTER.md:19275-19290`).
- **No network-wide `projects.json`** under the RKC's daoURI. It would list other organisations' work as the RKC's,
  which ADR-0006 of refi-dao-os and §2's anti-goal both reject. Organisation entries carry an optional `dao_uri`,
  so a project links to its home's own record. No `grant-pools.json` either: an opportunity stores its funder's
  `grant_pool_uri` when one is published.
- **The pack is a demo-instance proposal, not RKC ontology.** The knowledge-commons repo is canonical for the RKC,
  and the ontology pin is Afo's (KC-18). Rows for `project`, `call` and `opportunity` are offered to its
  crosswalk later (draft-and-present).

**Model changes** (applied in §4–§5 above)
- The framework already declares `project` (`extension-entities.yaml:32`, → `case-study`). The pack ships a
  `project` schema but declares only `call` (→ practice), `idea` (→ question) and `opportunity` (→ artifact) as
  entities.
- Status `moving` is dropped; there is a `moving_to` field instead. Connections are spelled as existing relationship
  words. Ideas use three stages. Consent uses `lead_consent` / `host_consent` / `proposer_consent`, with
  `consent_note` private.
- Opportunities use the funding standard's names: `url`, `close_date`, `is_open`, `mechanism`, `grant_pool_uri`.
  There is still no amount field.
- The operator's review is `last_reviewed` (frontmatter). `last_checked` stays the check at source.
- The private people file uses the framework `person` field names (`title`, `full_name`, `affiliation`,
  `consent_status`, `url`), plus the handle, contact and roles, so it can move into a consented person store later.
  The inherited `steward` field never holds a person on these entries.
- A project may carry `hatched_from` (the idea it came from, `<instance>:<idea-id>` or `idea/<slug>`),
  `from_proposal` (as refi-dao-os does), and `linear` (links to its Linear project or issue). There is no live Linear
  status: the board has been quiet since 2026-10-22, and a live read would need a key on the demo.

**Sources** (corrects §7)
- **Matty's link** (Drive `1DxBEbAwaqTuLzjbjrBGygi3PP_s6GT0R`) is the **Resource Database V3 of 13 June**
  ("Raw Database v0.3", 28 sheets), not the July packet's `Canonical_DB.xlsx`. It is already staged as CSVs in
  `regen-toolkit/data/resources/csv/`. Use its Organizations Networks sheet (256 rows, all with URLs) for
  organisation names and URLs, confirmed against Canonical_DB. Cite rows by id (e.g. `E00246`).
- Neither workbook has the portal's own projects. Its projects are mostly X handles. It has no relationships, and
  its people rows are raw leads (`person_node_caution` on every row). Ask Matty on 12 Nov which file he meant.
- **"Funding the Commons"** (fundingthecommons.io, the conference series) appears in both workbooks. It is **not**
  Afo's **Funding Commons** (the Regen Commons initiative behind Weave). Two different entries, never merged.
- *(operator)* **KOI is two projects:** KOI (home Metagov, works with BlockScience; KOI Pond), and Regen KOI (home
  Gaia AI / Regen Commons; KOI Processor, Regen KOI MCP). Regen KOI `uses` KOI.

## 14. What the operator decided while iterating (2026-11-05/06)

Written on 2026-11-06 so a later reader or builder gets the design as it stands, not the first draft. Where this
section and §5 disagree, this one is right.

### 14.1 The page as built now

- **One board, flowing from the RKC core.** The map plate is a single board. It reads from the Regen Knowledge
  Commons outwards: what the RKC built and explored, then the RKC's calls, then Regen Coordination, then the other
  homes, then the Joint fundraising frame last. Every home is the same kind of frame with one column. The RKC and
  Regen Coordination have no special size or styling: centring is emphasis, not ranking.
- **People reveal their links.** A person's lines show on focus, hover or tap, not all at once, so nothing crosses
  the whole board. A line under the plate says so.
- **Independents sit beside their lead.** There is no "Independent" group: an independent project is placed next to
  the person who leads it and connects through them.
- **Joint fundraising frame.** It holds the projects that fundraise together. Regen Commons appears in it dashed,
  as the *proposed container*: proposed and under discussion, not agreed. Anything not agreed is drawn that way.
- **Projects is a radial board.** The RKC sits at the centre. Ring one is its people, ring two what each brings
  (the projects they lead or join), then outward the other projects and organisations. The RKC's only direct
  organisation links are Regen Coordination (solid, "part of") and Regen Commons (dashed, "proposed container").
  Below it, the records are grouped by contribution: one group per person, then one per organisation.
- **Funding and Docs & artifacts are record rows**, expandable like projects. A funding record shows funder, close
  date, mechanism, the projects it fits, proposals and the Weave or grant-pool links. A document record shows kind,
  access (open or group only), what it belongs to, its line and its link.
- **No Ideas, no Writing, no Calls section.** Ideas are dropped from the page. Writing became Docs & artifacts. A
  call sits in its host's place (the RKC's calls with the RKC, others with their host).
- **Kind glyphs.** Every row carries a glyph for its kind (project, repo, board, notes, dataset, site, call,
  proposal, funding call, organisation), never the generic document icon.
- **Heading.** "What we're each building, and how it connects.", with the who-it-is-for line as its description.
  The operator edits the copy.

The page keeps the §8 rules unchanged: the public view is confirmed-only, references to unconfirmed entries are
removed, and the members' preview shows everything with the unconfirmed labelled.

### 14.2 The data model as built

- **The RKC is a home.** A working group, `part_of` Regen Coordination, with a `proposed_container` (Regen
  Commons). Its components are its projects, which is why "component" is now the working group's word for a project.
- **New types.** `document` (kind, access, `of`) and `proposal` (for example the Mozilla local-AI proposal, unasked
  until its lead says yes). Documents with access `group` are internal-only and never leave the instance; a check
  enforces it.
- **Relationship records replace the connection strings.** Each connection is a framework relationship-record
  entry, read by the portal. The instance gate refuses one whose subject or object is not publishable, and a data
  invariant keeps it `requires-community-consent` unless both ends are consented and reviewed. Evidence shows only
  as a URL.
- **Citations are private.** Text citations live in `additional_provenance`, which the public plane does not carry.
- **Contact.** No Telegram handle is recorded, so a project's contact falls back to its home's site and co-fund
  shows "no contact on record".

### 14.3 Sharing

- The Hub is never exposed. What is shared is a static, sanitised copy of the full view: only the portal page, its
  three data routes and its assets are served, and handles, non-URL sources and private paths are removed.
- It sits behind a protected Quick Tunnel that sends anyone unauthenticated to a login. Eight addresses are
  allowed: the operator, the people who had the 5 November invite, and one further address the operator signs in
  with. Access ends when the tunnel process stops. The link has been rolled once.
- The copy was refreshed after iteration 3 on the same gated link. Nothing else is published.

### 14.4 Open operator calls

1. **Gap 3, publishing to the public plane.** The plane is configured with the pack types and a local export proves
   it carries nothing unconsented, but the real export and publish have not run. kms refuses pack fields that are
   neither allowlisted nor framework-private (consent fields, home record, provenance extras). Option A, pack-declared
   private fields in kms, is recommended: a framework change to the publication contract and the vendored kms
   copies. Option C, allowlisting the consent fields, is ruled out.
2. **The radial's tab stops.** About 38 pills are individual tab stops; a roving-tabindex group is the house pattern.
3. **The Telegram handle.** Skipped for now, with the home-site fallback.
4. **kms and `source_lineage`.** kms publishes `source_lineage` and `provenance.origin` corpus paths for every type,
   so the pack types widen that exposure.
5. **`demo/publish.sh`.** Step 2 fails on the reviewed organisations. This was already so after the organisations were
   reviewed.

Task 13 (the post-12-Nov drafts) is not run.
