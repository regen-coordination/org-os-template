# @org-os/portals

The portals engine as its own package (line c, step c: `docs/temp/2026-12-08-portals-taskforce/STEP-C-package.md` in
lf-work-os). It moves out of `packages/admin` one commit at a time; each commit leaves the two reference pages
byte-identical.

- `src/model.ts` — the types every part of a page shares (was `admin/app/src/portal/wall/wall.model.ts`).

What a page may show is decided by `@org-os/show-rule`, imported, never copied or passed in. A host hands the package
a reader and an instance folder; nothing else of the host is read. Reached by relative paths until line d, when it is
an npm package with the organisation's name.
