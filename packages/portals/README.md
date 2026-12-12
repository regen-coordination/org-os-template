# @org-os/portals

The portals engine as its own package (line c, step c: `docs/temp/2026-12-08-portals-taskforce/STEP-C-package.md` in
lf-work-os). What a page may show is decided by `@org-os/show-rule`, imported, never copied or passed in. Reached by
relative paths until line d, when it becomes an npm package with the organisation's name.

## What has moved

Step c moves only what imports no npm package (p7D's ruling, 12 Dec 2026, 06:40 UTC): a file here cannot reach
`react` or `yaml`, which are installed only in `packages/admin/node_modules`, and there is no second install and no
symlink. Each moved file left a re-export at its old path in admin, so no caller changed.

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

## What stays in admin until line d, and why

Line d's first commit is the real install (an npm workspace, decided there with the portals repository). This list is
its checklist.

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
