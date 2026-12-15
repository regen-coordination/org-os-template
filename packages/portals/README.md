# @org-os/portals

The portals engine as its own package (line c, step c: `docs/temp/2026-12-08-portals-taskforce/STEP-C-package.md` in
lf-work-os). What a page may show is decided by `@org-os/show-rule`, imported, never copied or passed in. Since line d
the Hub reaches it only by its name (`@org-os/portals`, a package beside admin: `file:../portals`), and only the parts
its `package.json` lists under `exports`.

## Its install

    npm ci --prefix packages/portals
    npm test --prefix packages/portals

It has its own `package.json`, lock file and `node_modules`, and is not an npm workspace: a workspace would put this
folder's packages in the root's install, which the packages a library copies also read from. `yaml` is a dependency;
`react` and `react-dom` are peers, so whoever draws with the engine brings them. npm installs peers here too, which is how
the engine's own tests and the server find them.

**One React in anything that renders together.** Admin's Vite and Vitest settings say `dedupe: ['react', 'react-dom']`: what
the Hub draws of the engine's is drawn with the Hub's React, in its bundle and its tests. What is drawn to a string on
the server must be drawn by a file here, start to end, as `src/installed.ts` does: a component of this folder passed to
admin's own `renderToString` outside Vite would meet two.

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

`membrane.ts` still names two types of admin's `shape.ts` (`ListItem`, `ShelfNote`): an `import type`, erased when it
runs. They move with `shape.ts`.

## What is still in admin, and why it stayed

Line d's first commit is the install above; it moved no file. This list is what moves next.

| File (in `packages/admin/`) | Why it stays |
|---|---|
| `app/src/portal/wall/WallPage.tsx` | imports `react` |
| `app/src/portal/PortalTop.tsx` and `app/src/design/PageHeading.tsx` | `WallPage`'s two parts; `react`. `PortalTop` also needs `design/Button.tsx` (`wouter`, `Spinner`, `Tooltip`) and `design/Icon.tsx` (`lucide-react`): at d, the package's own button classes and two icons, or the design parts as a package of their own |
| `server/portal/v2/shape.ts`, `write.ts`, `beginFrom.ts` | import `yaml` |
| `server/portal/v2/sources/development.ts`, `members.ts`, `own.ts` | import `yaml` |
| `server/portal/config.ts` (`PortalConfigError`, the portal file's paths) | imports `yaml`, and admin's older portal config |
| `server/portal/v2/new.ts`, `discover.ts`, `titles.ts`, `wall.ts`, `leaveOff.ts`, `leaveOffList.ts` | no npm import of their own, but they run `shape.ts` or `config.ts` (`yaml`) and admin's `errors.ts` / `people.ts` |
| `server/portal/v2/sources/index.ts`, `calendar.ts`, `funding.ts`, `portals.ts`, `repository.ts` | they run `config.ts` (`yaml`) |
| `server/portal/v2/sources/account.ts` | reads accounts through admin's readers (`federation/remote.ts`, `atproto/*`); at d it takes the shared AT Proto core's reader by argument |
| `server/portal/v2/starters/*.yaml` (5) | read by path by `new.ts`; `shelf.yaml` becomes `collection.yaml` when they move |
| `server/portal/v2/targets/githubPages.ts`, `publishWall.ts` | run `config.ts`, `site.ts` and admin's `middleware.ts` |
| `server/portal/site.ts` (its wall half) | imports `react` and `react-dom/server`: becomes `src/build.ts` |
| `scripts/portal.ts` (its wall commands) | becomes `bin/portals.ts`; admin keeps `npm run portal` as a thin call |
| `tests/portal/v2.*.test.ts` (55) | they test what stays; they move with it |

**Stays in admin for good** (the Hub's door to the package): `server/portal/v2/hubRoutes.ts`, `screen.ts`,
`screenBuild.ts`, `server/serve.ts`'s mount, `app/src/pages/PortalScreen.tsx`, `app/src/api.ts`.
