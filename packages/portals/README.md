# @org-os/portals

The portals engine as its own package. What a page may show is decided by `@org-os/show-rule`, imported, never copied or
passed in. The Hub reaches the engine only by its name (`@org-os/portals`, a package beside admin: `file:../portals`), and
only the parts its `package.json` lists under `exports`. It ships inside org-os at `packages/portals`; it is not published
on its own (`0.0.0`, private).

## What works in org-os 0.8.0

- **A portal file** (`portals/<name>.yaml`, `portal: 2`) builds a wall of boards, for the Hub's own page or as plain files
  (`npm run portal -- build <name> --static`).
- **A page from one account**, with no library on the machine that builds it: `npm run portal -- new <name> --starter group
  --account <did>` writes it. It draws the group's notes by subject, the ones reviewed lately, and a table of every note it
  may show.
- **Reading lists and datasets** from the same account: a links board with `reads: reading-lists` draws the group's Semble
  lists, flat, each item with its list's name; a cards board with `reads: datasets` draws its Matadisco records. A dataset's
  preview picture is copied into a static build only (png, jpeg, webp, gif or avif, up to 512 KB; never svg); the Hub's live
  page passes no picture on. A read stops at 1,000 records and says so.
- **A Web Tile, written to a folder only**: `npm run portal -- tile <build folder> --out <empty folder> --name <name>` packs
  a finished build as a tile. It publishes nothing and writes no record to any account. Each time it says: "A tile's
  containment is complete only in Chromium: in Firefox and Safari, what a tile is handed can reach its author."
- **English only.** A portal file may say `lang: en`; another language is refused by name. The words a translation fills in
  are listed in `WORDS.md`.

## What does not, yet

- No language but English.
- The engine publishes nothing: no tile is posted and no record is written to an account. (`portal publish` sends the older
  first shape to Cloudflare Pages, and is described in `docs/PORTALS.md`; do not publish a members' view with this release.)
- A public build of an account with no organisation's profile is refused; it can be previewed.
- A members' board may name the AT Proto space it will read; nothing reads it yet.
- The engine is not a package on npm yet. In this repository its command runs with tsx:
  `npx tsx packages/portals/bin/portals.ts build <name> --out <empty folder> --names <file>`.

## Its install

    npm ci --prefix packages/portals
    npm test --prefix packages/portals
    npm run typecheck --prefix packages/portals

It has its own `package.json`, lock file and `node_modules`, and is not an npm workspace: a workspace would put this
folder's packages in the root's install, which the packages a library copies also read from. `yaml` is a dependency;
`react` and `react-dom` are peers, so whoever draws with the engine brings them. npm installs peers here too, which is how
the engine's own tests and the server find them.

`npm test` runs node's own runner on `tests/*.test.ts`, then vitest on `tests/v2/` (line d, step 7): the tests that moved
from admin with what they test, which ask for a part by its name, resolved through this package's exports
(`vitest.config.ts`). Both refuse any request beyond this machine, each with a setup of its own
(`scripts/no-network-setup.mjs`, `tests/v2/no-network.setup.ts`). Vitest is a dev dependency at admin's version.

`npm run typecheck` is `tsc` on this folder's `tsconfig.json` (sources and tests), with TypeScript pinned at admin's exact
version; Validate runs it before the tests. No script here reaches a path outside this folder (`tests/own.test.ts`).

**When a dependency changes here** (a checklist, so it is not missed a third time):

- A dependency, devDependency or peer added to or changed in this `package.json` means **the Hub's lock is written again
  in the same commit**: `npm install --package-lock-only --prefix packages/admin`. The Hub's lock keeps a copy of this
  package's entry, and `packages/admin/tests/portal/engine.install.test.ts` (C1) fails until the two agree. The diff
  must show only this package's entry changing.
- This folder's own lock is written the same way (`--package-lock-only`); nothing is installed to write either.

**One React in anything that renders together.** Admin's Vite and Vitest settings say `dedupe: ['react', 'react-dom']`: what
the Hub draws of the engine's is drawn with the Hub's React, in its bundle and its tests. What is drawn to a string on
the server must be drawn by a file here, start to end, as `src/installed.ts` does: a component of this folder passed to
admin's own `renderToString` outside Vite would meet two.

## Its words

Every word a page draws is in `src/words.ts` (line d's language step, 16 Dec 2026): one entry per language, each sentence one
function of its values, dates and numbers the language's. A portal file's `lang:` picks the entry and sets the page's `lang`;
without it a page is in English, as before. A language the engine has no words in is refused by name. A group's own text is
never translated. The membrane writes some of the words into what it admits (a note's marks, how it was read), so `admit`,
the readers and `openIndex` take the words the page is built in (English by default), and the wall and the page read them back
in the same. The list a translation fills in, with where each word shows, is `WORDS.md`, beside this README; a test keeps it whole.

## What has moved

Step c moved only what imports no npm package (p7D's ruling, 12 Dec 2026, 06:40 UTC): a file here could not reach
`react` or `yaml` then. Each moved file left a re-export at its old path in admin, so no caller changed; line d's
step 1 sent every caller to the name and took those re-exports out.

| Here | Was (in `packages/admin/`) |
|---|---|
| `src/model.ts` | `app/src/portal/wall/wall.model.ts` (moved before the ruling; its callers point here) |
| `src/membrane.ts` | `server/portal/v2/membrane.ts` |
| `src/place.ts` | `server/portal/v2/place.ts` |
| `src/look.ts` | `server/portal/v2/look.ts` |
| `src/globe.ts` | `server/portal/v2/globe.ts` |
| `src/page/ties.ts`, `src/page/land.ts` | `app/src/portal/wall/` |
| `assets/` (`wall.css`, `wall-globe.js`, `fonts/`) | `server/portal/v2/assets/` |
| `src/shape.ts`, `src/write.ts`, `src/discover.ts`, `src/beginFrom.ts` | `server/portal/v2/` (line d, step 2) |
| `src/sources/` (all but `account.ts`) | `server/portal/v2/sources/` (line d, step 2) |
| `src/page/WallPage.tsx` (the page and a board's page) | `app/src/portal/wall/WallPage.tsx` (line d, step 4) |
| `src/page/draw.ts` | new at step 4: `drawWall` and `drawBoard`, the page to HTML with this package's own React. Admin's server calls these and draws no page component itself |
| `src/page/PortalTop.tsx`, `src/page/PageHeading.tsx` | copies, at step 4, of admin's `app/src/portal/PortalTop.tsx` and `app/src/design/PageHeading.tsx`, the same HTML with no design kit (no `wouter`, no `lucide-react`). **A copy with an end:** admin's two stay for the older portal only and go when it goes; a test draws both pairs and compares them until then |
| `src/new.ts`, `starters/` | `server/portal/v2/new.ts` and `server/portal/v2/starters/` (line d, step 6). The starter called a shelf is called **collection** (`starters/collection.yaml`); `--starter shelf` and a file's `starter: shelf` are refused with a sentence naming it |
| `src/sources/account.ts` | `server/portal/v2/sources/account.ts` (line d, step 3): it is handed its reader (`AccountReader`); the Hub's is `server/portal/v2/accountReader.ts`, built on the shared AT Proto core's reader |
| `src/wall.ts`, `src/leaveOff.ts` | `server/portal/v2/wall.ts` and `leaveOff.ts` (line d, step 5). The wall is handed its account reader and its **name check** (`names`, a factory, made when a board first draws notes); with none handed in, a board that draws notes is refused. The engine reads no people file. Admin's `server/portal/v2/wall.ts` is now the Hub's build of a wall: the engine's, handed the Hub's reader and its name check from `titles.ts` |
| `src/build.ts` | the wall half of `server/portal/site.ts`'s `buildWallSite` (line d, step 5): the page and each board's own page drawn, the look, globe, discover line and arrangement. The builder hands in a `SiteWriter`: the page file from its app, the check of every drawn page for names, and what is sealed or trimmed last. The Hub's writer is in `site.ts` |
| `tests/v2/` (12 + 1) | from admin's `tests/portal/` (line d, step 7), the 12 that need nothing of the Hub's, unchanged: editions, index, latest, leaveoff, membrane, nobodyreviewed, portals, repository, reviewrule, steward, caveat, write. Beside them a copy of admin's `made.ts` and of its no-network setup, and a test of that setup |
| `src/config.ts` | the portal half of `server/portal/config.ts`: `PORTALS_DIR`, `PortalConfigError`, `PortalExists`, a portal's name, and `readPortalText` (line d, step 2) |

Line d's step 2 moved the readers of a portal's file, so a portal file is read here, start to end. Admin's
`server/portal/config.ts` keeps the older portal's reader, takes the name check and the file's text from `src/config.ts`,
and passes `PORTALS_DIR` and `PortalConfigError` on to its older callers; `server/portal/v2/new.ts` passes `PortalExists`
on until the starters move (they did, at step 6). Since step 5 no file here imports one of admin's. The `portals` source reads another portal through
`readPortalText` and refuses a file of the older shape before reading it, with the same sentence as before.

## What is still in admin, and why it stayed

Line d's first commit is the install above and its step 1 sent every import to the name; neither moved a file. Step 2
moved the readers of a portal's file; step 3 the account's source, which reaches no network by itself; step 4 the page, drawn by `src/page/draw.ts`; step 5
the wall and the build of its site; step 6 the starters, the shelf renamed collection. This list is what moves next.

| File (in `packages/admin/`) | Why it stays |
|---|---|
| `server/portal/config.ts` (the older portal's reader) | admin's older portal; its portal half moved at step 2 |
| `server/portal/v2/titles.ts` | the name check from the instance's people file: the engine never reads one, it is handed the check |
| `server/portal/v2/leaveOffList.ts` | the Hub's own leave-off list in its state folder, and its refusals are the Hub's HTTP answers: a door, like `hubRoutes.ts` |
| `server/portal/v2/targets/githubPages.ts`, `publishWall.ts` | run `config.ts`, `site.ts` and admin's `middleware.ts` |
| `server/portal/site.ts` (the Hub's writer) | the page file from the Hub's app (`assembleSite`), the instance's look, the people file's check, the members' seal and the static trim, handed to `src/build.ts` |
| (no file) | item 7b (owed before the engine has its own repository): the engine's wall gets its own tests, handed an invented reader and an invented name check, a function in the test and never a people file |
| `scripts/portal.ts` (its wall commands) | item 8 (owed before the engine has its own repository): the page's stylesheet becomes the engine's own, then `bin/portals.ts`; admin keeps `npm run portal` as a thin call |
| `tests/portal/v2.*.test.ts`, the Hub's build of a wall (16: cards, certified, faces, find, form, hostile, nobody, record, saidfrom, shelves, snapshot, titles, wall, instance-files, variants, accountnotes) | they build through the Hub's `wall.ts`, with its reader and its name check from the fixture's people file: the tests of the Hub's own build. The engine's wall gets its own in item 7b |
| `tests/portal/v2.*.test.ts` that run the Hub's code (about 36: `site.ts`, `hubRoutes.ts`, `publishWall.ts`, the targets, `scripts/portal.ts`, the older `config.ts`, the Hub's account reader) | they test what stays; those of `scripts/portal.ts` go with item 8 |
| `tests/portal/v2.place.test.ts` | needs nothing of the Hub's, but one of its tests reads every `v2.*` test in its own folder for place words not on the invented list: in the engine it would read 12 and fail |

**Stays in admin for good** (the Hub's door to the package): `server/portal/v2/hubRoutes.ts`, `screen.ts`,
`screenBuild.ts`, `server/serve.ts`'s mount, `app/src/pages/PortalScreen.tsx`, `app/src/api.ts`.

## Published as `@org-os/portals`

This folder's package file stays private, version 0.0.0, with its exports on the `.ts` sources, so the Hub reads the
source and never a built file. The published package is written by `npm run build:dist` (after `npm ci` here) into
`dist/`, ignored by git, and packed from there (`npm pack ./dist`), never from this folder:

- **JavaScript and declarations** in `dist/src/` (and `dist/bin/`, once the engine's command lives in `bin/`), compiled
  by the engine's pinned TypeScript with its own tsconfig and `rewriteRelativeImportExtensions`. The declarations'
  `./x.ts` paths are written as `./x.js` too.
- **The seam by name.** `src/showRule.ts` reaches the show rule by path; its template beside it,
  `src/showRule.dist.ts.in`, has the same lines with each path turned into the name the show rule exports it by
  (`@org-os/show-rule`, `/caveat`, `/edition`, `/leave-off`, `/private-fields`). The build compiles a staging copy of the
  source with the template in the seam's place, type-checked against the show rule's own dist build. The template is
  not compiled or checked as it is. The engine's second seam, `src/core.ts` (the command's reader, on the shared AT Proto
  core), is written the same way from `src/core.dist.ts.in`, by the name `@org-os/atproto-core`.
- **What it carries**: `assets/` (the stylesheet, the globe's script, the fonts with their OFL licences), `starters/`,
  `WORDS.md`, the repository's MIT LICENSE, and as its README `README.dist.md`, written for whoever installed the
  package (what a portal is, the quickstart, the six looks, what the command refuses), never this one. It names no
  commit, so the tarball is the same from the same content on any machine.
- **Its package file**: version 0.1.0, MIT, `files`, exports to the built JavaScript and its types, `bin` from this
  package file's when it has one, `@org-os/show-rule`, `@org-os/atproto-core` and `yaml` as dependencies by name, react and react-dom as peers,
  Node 22.13 or later. No `publishConfig`.

The build refuses, and says why, if anything built still names a `.ts` file, a path leaving the package (a seam with no
template) or a package its package file does not name. `tests/dist.test.ts` builds it into a group's layout in a
temporary folder, beside the show rule's dist, and holds: the template to the seam line for line, the published seam to
the source's names and values, every exported path loading by name, a strict type check of all of them with nothing
skipped, and the carried files to the source's bytes.
