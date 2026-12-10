# Portal board, arranged by hand (P2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** for the operator's review. Nothing is built until the decisions below are answered.

**Goal:** The person who keeps a portal drags the board's frames and cards where they belong in the Hub. The places are
saved in the portal's config (`layout.pins`), and every render follows them: the Hub, `portal build` and the published
site. Cards that have no pin keep today's automatic place.

**Architecture:** Today's layout (`app/src/portal/boardLayout.ts`) stays as the first layout, as the operator chose
after the P2 sketch: option (b), no layout engine. A new pure step, `pinLayout`, moves pinned frames and cards to where
the config puts them. It grows each frame round what it holds and pushes unpinned frames clear of pinned ones. The
lines are drawn by today's router (`app/src/map/route.ts`), which already works on any positions. `HouseMap` gains an
arrange mode (drag a card, drag a frame by its label, or move either with the keyboard). The Hub saves the pins into
`portals/<name>.yaml` through a new guarded route that keeps the file's comments.

**Tech Stack:** TypeScript, React 19 (SSR + hydrate), @xyflow/react (HouseMap), Hono, `yaml` (Document API), vitest.

**Spec:** none. The authority is `docs/agent-plans/2026-11-10-portals-made-easy.md` § P2, narrowed by the operator's
pick of option (b). The sketch's measures are in the local, uncommitted P2 sketch. This plan is the spec, and the
ledger says so.

## Decisions for the operator (recommendation first)

- **D1. What can be pinned.**
  - A frame is pinned in board coordinates.
  - A card or a nested frame is pinned relative to the frame that holds it, so moving a frame carries its arrangement
    with it.
  - People's cards cannot be pinned one by one. Their ids (`person-<n>`) are numbers in the people file's order and
    change when the file changes. The people frame moves as a whole. The "Also connected" fold card cannot be pinned
    either.
  - *Alternative:* frames only, with no card pins. That is simpler, but "put this card there" would not be possible.
- **D2. Where pins apply.** Only at the wide size, a map 952px across or more. That is the layout the arrangement was
  made on. Narrower screens (tablets, phones) keep the automatic layout, because a 1360px arrangement cannot fit a phone.
  - *Alternative:* scale the pinned board down on small screens. It would be unreadable under about 700px.
- **D3. The network view (the rim radial) stays automatic in P2.** The agent plan names "board and network", but the
  rim is a radial layout with its own rules. Pinning it would be a second, smaller plan, written once the board's pins
  have proved out. *Alternative:* include it now, about two more tasks.
- **D4. How the arrangement is saved.**
  - Saving writes straight into `portals/<name>.yaml` when the operator presses **Save arrangement**, not on every
    drag.
  - The save is refused if the file changed since Arrange opened (a content hash).
  - The Hub commits nothing. The operator reviews the diff and commits it like any other config change.
  - *Alternative:* save into `state/` like the Organization map. That keeps git clean, but `portal build` would then
    read two places.
- **D5. Collisions.**
  - An unpinned frame that would sit on a pinned one is pushed down below it.
  - Pinned frames or cards that overlap are allowed, and the arrange bar says how many overlap.
  - *Alternative:* refuse to save while anything overlaps.
- **D6. Where Arrange appears.** Only in the Hub's members preview (`/portal?view=members[&portal=<name>]`), and only
  when the Hub's layout route answers. A published site never shows it, because its static files have no such route.

## Global Constraints

- The RKC portal renders exactly as today when its config has no `layout` key. The model and the server HTML stay
  byte-identical to the golden for members and public, checked with the acceptance script under
  `.superpowers/portals-easy/`.
- Keep every existing test green. Where an existing test deep-equals a structure this plan extends, add the new field
  to its expectation and change nothing else.
- No new dependency (no ELK, no dagre).
- Person ids, person names and handles are never written into a config, and never into a pin key or an error line.
  `data/private/people.yaml` is never printed.
- The public model carries no pin key for an entry the public view does not show.
- Never deploy, publish, push or merge. Never touch the demo on :4690 or the live share.
- Committed files hold no local paths, no private repo names and no live share address. Examples use `river-portal`.
- Heavy runs (admin suite, builds, playwright) go through the operator's heavy-run lock, one at a time.
- Commands in this plan run in `packages/admin`; its `vitest.config.ts` collects `tests/**/*.test.ts` and
  `app/src/**/*.test.ts(x)`, so a new test under `tests/` is `.ts`.
- Type check: `npx tsc --noEmit -p .` in `packages/admin`.
- Copy (exact strings):
  - Arrange button: `Arrange`.
  - Bar buttons: `Save arrangement`, `Undo changes`, `Reset to automatic`, `Done`.
  - Narrow note: `Widen the window to arrange: the arrangement is used at 952px and wider.`
  - Saved line: `Saved to <file>. Commit it when you are happy with it.`
  - Overlap line: `<n> overlap` (the n frames and cards that overlap).
  - Stale line (409): `<file> changed since you opened Arrange. Reload to arrange the newer version.`
  - Frame handle accessible name: `Move frame <label>`.

## Review Focus

1. **A record added after arranging** (a new home or project with no pin) lands in its automatic place and is pushed
   clear of pinned frames, never drawn under one. Pinned by a test in Task 2.
2. **The public model with pins for members-only entries** carries none of those keys, because a pin key names an
   entry. Pinned by a test in Task 1.
3. **A toggle turned on in arrange mode** (docs, calls, funds) shows its group in an automatic place clear of pins, and
   pinning that group works like any frame. Pinned by a test in Task 2 (extra frames) and Task 6.
4. **The config edited by hand while Arrange is open** must not be overwritten. Save answers 409 with the stale line.
   Pinned by a test in Task 4.
5. **A config with comments and key order the operator wrote** keeps them after Save. Only `layout.pins` changes.
   Pinned by a test in Task 4.

---

### Task 1: `layout.pins` in the config, the settings and the model

**Files:**
- Modify: `packages/admin/server/portal/config.ts` (TOP keys, parse `layout`)
- Modify: `packages/admin/app/src/portal/settings.ts` (`PortalSettings.layout`, `ResolvedSettings.pins`)
- Modify: `packages/admin/server/portal/build.ts` (filter the pins to the view)
- Test: `packages/admin/tests/portal/config.test.ts`, `packages/admin/tests/portal/build-config.test.ts`, `packages/admin/app/src/portal/settings.test.ts`, `packages/admin/tests/portal/pin-keys.test.ts` (new: the board-ids check)

**Interfaces:**
- Produces:
  - `type Pin = [number, number]`.
  - `PortalSettings.layout?: { pins: Record<string, Pin> }`.
  - `ResolvedSettings.pins: Record<string, Pin>`, which is `{}` when the model has none.
  - `isPinKey(key: string): boolean`, exported from `server/portal/config.ts`, next to `KINDS`. It is not in
    `settings.ts`, because only the server parses a config, and the app must not import the server. Key shapes:
    - a card: `<kind>/<slug>` with kind in `KINDS`, or a documents card `docs/<doc kind>@<holder>`. The holder is a
      card id, or one of `board.ts`'s tokens `people`, `joint`, `docs` (`board.ts:421`, `board.ts:228-230`).
      `person-*`, `unnamed-*` and `people/also` are never pin keys;
    - a frame: `frame/` followed by either a card id, `people/also` (the "Also connected" frame, whose head is
      `ALSO`), one of `host`, `core`, `people`, `container` (a frame with no head), or `extra/<slug>`.

- [ ] **Step 1: Write the failing tests.** Add to `config.test.ts`:
  - `layout: { pins: { 'frame/organization/river': [40, 0], 'project/weir': [12, 40] } }` parses to
    `settings.layout.pins` with those values.
  - Each of these is refused with a `PortalConfigError` that names `layout.pins` and the rule:
    - `person-3: [0, 0]`: the message is `layout.pins.person-3: a person's card is not pinned; move the people's frame (frame/people)`;
    - `[-1, 0]`: negative;
    - `[1.5, 0]`: not a whole number;
    - `[0]`: not two numbers;
    - `banana: [0, 0]`: not a key shape;
    - `layout: { grid: 8 }`: unknown key under layout.
  - Values above 20000 are refused as `too far`.
  - In `pin-keys.test.ts`, `every pinnable card id on the board is a pin key`: build the members model of a `makePortalInstance` instance
    (`tests/portal/fixture.ts`) with `buildPortalModel`, then run `boardOf` on it. Every item id except `person-*`, `unnamed-*` and `people/also` passes `isPinKey`, and so does
    `frame/<x>` for each of those. This keeps the key rule in step with `board.ts`.

  Add to `settings.test.ts`: `portalSettings` gives `pins: {}` with no layout, and the configured pins with one.

  Add to `build-config.test.ts`:
  - With pins for `project/a` (in the public view) and `project/b` (members only, not confirmed), the public model's
    `portal.layout.pins` has only `project/a`, and the members model has both.
  - A frame key is filtered by the id after `frame/`. A documents card key is filtered by its holder, when the
    holder is an id.
  - Place keys (`frame/people` and the like) are kept in both models.
  - With no `layout` in the config, `model.portal` has no `layout` key.
- [ ] **Step 2: Run** `npx vitest run tests/portal/config.test.ts tests/portal/build-config.test.ts app/src/portal/settings.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - Parse `layout.pins` in `parsePortalConfig`, using the existing `mapping` helper and the error style already there.
  - Add `layout` to `TOP`.
  - In `buildPortalModel`, when there are pins, keep a key when the id it names is a value of some `id` field anywhere
    in the built model. The id a key names is: the card id; for `frame/<x>`, the id `x` names by the same rule; for
    `docs/<kind>@<holder>`, the holder. Collect the model's ids with a small `modelIds(model): Set<string>` walk. Place
    keys and holder tokens (`people`, `joint`, `docs`) are always kept.
  - Set `portal.layout` only when at least one pin is left.
- [ ] **Step 4: Run** the same tests, then the RKC acceptance script under `.superpowers/portals-easy/` (with the RKC
  config, which has no layout). Expected: PASS, and the golden byte-identical for members and public.
- [ ] **Step 5: Commit** `feat(portal): layout.pins in the portal config, filtered to what each view shows`.

### Task 2: `pinLayout`, the pure step that places pins

**Files:**
- Create: `packages/admin/app/src/portal/pinLayout.ts`
- Modify: `packages/admin/app/src/map/layers.ts` (the `ArrangeMove` type)
- Test: `packages/admin/app/src/portal/pinLayout.test.ts`

**Interfaces:**
- Consumes:
  - `Pin` and `ResolvedSettings.pins` (Task 1);
  - `boardLayout`, `modeAt`, `BOARD_SPACE` (boardLayout.ts);
  - `BoardFrame`, `ALSO` (board.ts);
  - `MapLayout`, `GROUP` (map/layers.ts).
- Produces:
  - `frameKey(f: BoardFrame): string`. It is `'frame/' + (f.head ?? (f.place === 'extra' ? 'extra/' + slug(f.label) : f.place))`,
    where slug means lowercase, with every run of non-alphanumerics replaced by `-` and the ends trimmed. The also
    frame's head is `ALSO`, so its key is `frame/people/also`.
  - `pinnable(id: string): boolean`. False for `person-*`, `unnamed-*` and `ALSO`.
  - `pinLayout(layout: MapLayout, frames: readonly BoardFrame[], pins: Record<string, Pin>, width: number): MapLayout & { overlaps: number }`.
  - `arrangedLayout(board, width, shown?, names?, pins?)`: `boardLayout` then `pinLayout` when `modeAt(width) === 'wide'`
    and a pin applies; otherwise exactly `boardLayout`'s result. Same parameters as `boardLayout`, plus `pins`.
  - `type ArrangeMove = { card: string; at: { x: number; y: number } } | { frame: string /* label */; at: { x: number; y: number } }`,
    defined in `app/src/map/layers.ts` beside `MapLayout`, so the map does not import from the portal.
  - `pinOf(move: ArrangeMove, layout: MapLayout, frames: readonly BoardFrame[]): { key: string; pin: Pin } | null`.
    It turns a drop at canvas coordinates into the pin the config holds: for a top-level frame, board coordinates; for
    a card or a nested frame, relative to its frame. It is null for a card that cannot be pinned.

**Algorithm** (`pinLayout`; the tests below pin it):
0. Match each laid-out `GroupFrame` to its `BoardFrame` by label. `layout.frames` is in drawing order, not
   `board.frames` order, so never by index. Nesting comes from `BoardFrame.inside`, which is the parent's label. The
   card width follows the canvas (`cardWidth`, which is below `BOARD_CARD` under about 1036px), so a pin is a top-left
   corner, never a size.
1. Board coordinates: subtract the automatic layout's left offset (the least frame `x`), so pins do not depend on the
   canvas width.
2. Frames in drawing order. A top-level frame (no `inside`) that has a pin moves to it, carrying its cards and nested
   frames. A nested frame that has a pin moves to its parent's corner plus the pin.
3. A card pin places the card at its frame's corner plus the pin, held inside the frame's padding: x at least `pad`, y
   at least `GROUP.head + pad`. In a `bare` frame, card pins are ignored.
4. Every frame grows to the union of its automatic box and what it holds (pinned cards and grown nested frames) plus
   `pad` on each side. It never shrinks. A parent grows after its nested frames.
5. An unpinned top-level frame that meets a pinned one (boxes widened by half the gutter) moves down to just below the
   lowest one it meets, plus the mode's gutter. Repeat until it meets none, taking frames in drawing order. Frames
   already settled count as obstacles.
6. `overlaps`: the number of frames and cards, after all of this, that meet another one which is not their parent or
   their child.
7. Centre the whole on the canvas as `boardLayout` does: offset `max(0, (width - bboxW) / 2)`. Then `width` is
   `max(width, bboxW)` and `height` is the bbox height. `lanes`, `band` and `hush` are carried over unchanged.

- [ ] **Step 1: Write the failing tests** in `pinLayout.test.ts`, on a small board fixture (host ⊃ core, people, two
  homes, one extra) laid out with `boardLayout` at 1360:
  - `no pins → arrangedLayout equals boardLayout` (deep-equal, at 1360, 800 and 500).
  - `a frame pin moves the frame and its cards together`: every card keeps its offset inside the frame.
  - `pins are ignored under 952`: `arrangedLayout` at 800 deep-equals `boardLayout` at 800.
  - `pins do not depend on the canvas width`: a frame pinned at [40, 0] sits 40 right of the board's left edge at 1100
    and at 1360.
  - `a card pin is relative to its frame and the frame grows to hold it`: [400, 300] in a home moves the card there and
    the home's w and h cover it plus pad.
  - `a card pin is held inside the padding`: [0, 0] lands at (pad, head + pad).
  - `a nested frame pin is relative to its parent; the parent grows`.
  - `an unpinned frame on a pinned one is pushed below it`: pin a home over the second home's automatic place. The
    second home ends with its top at least gutter below the pinned home's bottom. Review Focus 1.
  - `an extra frame shown later is placed clear of pins`. Review Focus 3.
  - `overlaps counts pinned things that meet`: two homes pinned on top of each other give `overlaps: 2`.
  - `pins naming nothing are ignored`.
  - `frameKey` for the host, people, also, a home and an extra: exact strings, with the also frame giving
    `frame/people/also`.
  - `frames are matched by label, not index`: with a home drawn before the people, a pin on the home moves the home.
  - `pinOf`:
    - a card dropped at canvas (x, y) gives a pin relative to its frame's corner, rounded to whole numbers;
    - a frame drop gives board coordinates;
    - `person-1`, `unnamed-1` and `people/also` give null;
    - negative results are clamped to 0.
- [ ] **Step 2: Run** `npx vitest run app/src/portal/pinLayout.test.ts`. Expected: FAIL (no module).
- [ ] **Step 3: Implement** `pinLayout.ts`, following the algorithm above. Pure, with no React.
- [ ] **Step 4: Run** the same test, then `npx vitest run app/src/portal`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(portal): pinLayout — pinned frames and cards on today's board layout`.

### Task 3: The page draws the pins

**Files:**
- Modify: `packages/admin/app/src/portal/MapPlate.tsx` (`layoutAt`)
- Test: `packages/admin/app/src/portal/settings.board.test.tsx`

**Interfaces:**
- Consumes: `arrangedLayout` (Task 2) and `portalSettings(model).pins` (Task 1).

- [ ] **Step 1: Write the failing test.** A model whose `portal.layout.pins` pins a home: the `layoutAt` that MapPlate
  hands HouseMap, at 1360, places that home's frame at the pin plus the centring offset. To get at it without a
  browser, export MapPlate's layout factory as `plateLayoutAt(shown, names, pins)`. The server HTML for the RKC
  settings is unchanged (existing test).
- [ ] **Step 2: Run** `npx vitest run app/src/portal/settings.board.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** `layoutAt` calls `arrangedLayout(shown, w, ids, names, pins)`.
- [ ] **Step 4: Run** `npx vitest run app/src/portal`, then the acceptance script. Expected: PASS, golden byte-identical.
- [ ] **Step 5: Commit** `feat(portal): the board follows the config's pins at the wide size`.

### Task 4: Saving the pins, a guarded write into `portals/<name>.yaml`

**Files:**
- Create: `packages/admin/server/portal/yamlWrite.ts`. It holds the atomic, hash-guarded write
  (`fileHash(path): string`, `writeIfUnchanged(path, text, base): string`, which returns the new hash), so that P4's
  `peopleWrite.ts` can reuse it rather than write a second one.
- Create: `packages/admin/server/portal/configWrite.ts`
- Modify: `packages/admin/server/portal/routes.ts`, `packages/admin/app/src/api.ts`
- Modify: `packages/admin/tests/portal/fixture.ts`. Move the `app(repo, hosted)` helper there from
  `tests/portal/build.test.ts:470`: it is the app's own middleware, `withRequest` then `publicReads`, then
  `mountPortal`. `build.test.ts` then imports it.
- Test: `packages/admin/tests/portal/config-write.test.ts`, `packages/admin/tests/portal/routes-layout.test.ts`

**Interfaces:**
- Consumes: `parsePortalConfig`, `listPortals`, `PortalConfigError` and the NAME rule (config.ts).
- Produces:
  - `readPins(repo, name?): { name: string; file: string; pins: Record<string, Pin>; hash: string }`. `name` absent
    means the first portal by name. `hash` is the sha256 of the file's bytes, in hex.
  - `writePins(repo, name, pins, base: string): { hash: string }`.
    - Throws `HttpError(409, <stale line>)` when the file's hash is not `base`.
    - Throws `HttpError(404, 'this portal has no config file: create portals/<name>.yaml first')` when there is no
      file.
    - Throws `HttpError(400, <message>)` when the result does not parse. (`HttpError(status, message, code?)` is in
      `server/errors.ts`.)
    - An empty `pins` removes `layout.pins`, and removes `layout` too when that leaves it empty.
  - Routes, member-only (left out of `PUBLIC_READS`):
    - `GET /api/portal/layout?portal=<name>` answers `{ file, pins, hash }`.
    - `PUT /api/portal/layout?portal=<name>` takes `{ pins, base }` and answers `{ file, pins, hash }`.
  - Api client in `app/src/api.ts`:
    - `api.portalLayout(name?)`;
    - `api.savePortalLayout(name: string | undefined, pins, base)`, using the file's existing `json('PUT', body)`
      helper. Reset is a save with `{}`. A refusal throws `ApiError`, whose `status` is 409 for the stale case.
  - A portal with no config file answers the GET with 404, so it shows no Arrange button. Arranging needs
    `portals/<name>.yaml` to exist.

- [ ] **Step 1: Write the failing tests** in `config-write.test.ts`, on a temp repo:
  - `writePins keeps comments, key order and every other key`: a config with a comment above `copy:` and a trailing
    comment. After a write, the only text difference is the `layout:` block. The pins are written in flow style, as
    `[x, y]`. Review Focus 5.
  - `a stale base is refused with 409 and the file is untouched`. Review Focus 4.
  - `a missing config file is 404`.
  - `a bad pin (person-2) is 400 and the file is untouched`.
  - `an empty pins removes layout`.
  - `the write is atomic`: written to a temp file in the same directory, then renamed. Assert that no temp file is left
    behind and that the content is complete.
  - `a bad name is refused` (`../x`, `RKC`), using the NAME rule.

  In `routes-layout.test.ts`:
  - The GET and PUT round trip.
  - The public, the moved helper with `hosted = true`, is answered 401 `SIGN_IN` for both, through the app's
    `publicReads` gate, as the members preview is. `/api/portal/layout` stays out of `PUBLIC_READS`
    (`server/visibility/gate.ts:532`).
  - A GET for a portal with no config file is 404.
  - An empty `?portal=` is treated as absent.
- [ ] **Step 2: Run** `npx vitest run tests/portal/config-write.test.ts tests/portal/routes-layout.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Use `parseDocument` from `yaml`, then `doc.setIn(['layout', 'pins'], …)` with each pin a flow sequence.
  - Validate by running `parsePortalConfig` on the new text before anything is written.
  - In `yamlWrite.ts`, write `<file>.tmp-<pid>-<random>`, then `renameSync`. The temp name does not end in `.yaml`,
    so `listPortals` never sees it.
  - Mount the routes in `mountPortal`.
- [ ] **Step 4: Run** the same tests, then `npx vitest run tests/portal`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(portal): save the board's pins into the portal config, guarded by a hash`.

### Task 5: Arrange mode in `HouseMap`

**Files:**
- Modify: `packages/admin/app/src/map/HouseMap.tsx`
- Test: `packages/admin/app/src/map/moveMode.test.tsx` (extend), `packages/admin/app/src/map/HouseMap.test.tsx`

**Interfaces:**
- Consumes: `ArrangeMove` (Task 2, in `map/layers.ts`).
- Produces: a new prop,
  `arrange?: { onMove(move: ArrangeMove, layout: MapLayout): void; fixed?(id: string): boolean }`. It is valid with
  `layoutAt` and replaces the `positions` requirement for moving. While it is set:
  - every card but those `fixed(id)` returns true for is draggable;
  - each drawn frame's label is a handle: a button whose accessible name is the frame handle copy. The frames are
    drawn today inside an `aria-hidden="true"` div (`HouseMap.tsx`, the `groupFrames` ViewportPortal), and a button
    must not sit inside one. So the handles are drawn in their own ViewportPortal layer, outside the hidden frames,
    placed on each frame's eyebrow;
  - dragging the handle moves the frame's box and the cards inside it together, and on release calls
    `onMove({ frame: label, at }, layout)`;
  - the handle's keyboard move mode is the cards' existing one (arrows by `MOVE_STEP`, Shift by `MOVE_STEP_LARGE`,
    Enter keeps, Escape cancels), with the same announcements, naming the frame;
  - a card drop calls `onMove({ card: id, at }, layout)`;
  - the single-pointer move toolbar (`.hmap-move`: Move left/up/right/down, Done, Cancel; WCAG 2.5.7) serves a frame
    as it serves a card, its label naming the frame;
  - a click on a card does not follow the card's link (a drag must never navigate);
  - the view is fitted only when the set of cards changes, never on a drop. The non-kept `drawnKey` today includes
    positions, so without this change every drop would move the view under the pointer;
  - the `dragging` overlay is cleared when the layout changes. Today it is cleared only on `positions`, and with
    `layoutAt` a drop changes the layout instead;
  - on a right-to-left page `arrange` is ignored (the portal is left-to-right).
  - Without `arrange`, nothing changes: no handle is rendered and no card is draggable on the portal.

- [ ] **Step 1: Write the failing tests:**
  - `arrange makes portal cards draggable except fixed ones`: React Flow node `draggable` true and false.
  - `a frame label is a "Move frame <label>" button only in arrange mode`.
  - `keyboard: Enter on a frame handle, ArrowRight twice, Enter → onMove({frame}, layout) with x + 2*MOVE_STEP`.
  - `Escape puts the frame back and calls nothing`.
  - `a card moved with the keyboard in arrange mode calls onMove({card})`.
  - `the frame handles are not inside an aria-hidden element`.
  - `the move toolbar moves a frame`: Move right, then Done, gives `onMove({frame})` at x + MOVE_STEP.
  - `a drop does not refit the view`: spy on `fitView`; a card drop does not call it.
  - `without arrange the portal map renders as before`: an existing snapshot or assertion, unchanged.
- [ ] **Step 2: Run** `npx vitest run app/src/map`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - Generalise the move-mode state to `{ target: { card: string } | { frame: string }, from, at }`.
  - A frame drag offsets the frame and its member cards in the `dragging` overlay. `groupFrames` then reads the
    overlay too, because today it reads only `layout`. While a single card is dragged its frame does not grow; the
    frame grows on the drop, when the new pin goes through `pinLayout`.
  - `movable` stays as it is for kept layouts. Arrange is a separate condition (`p.arrange !== undefined && !rtl`), so
    the members' maps are unchanged.
  - Members are taken from the layout: cards inside the frame's box, and nested frames inside it.
  - Routing recomputes from `placed` as it does today.
- [ ] **Step 4: Run** `npx vitest run app/src/map app/src/portal`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(map): arrange mode — drag or key-move portal cards and frames`.

### Task 6: The Arrange bar in the Hub's members preview

**Files:**
- Modify: `packages/admin/app/src/portal/MapPlate.tsx`, `packages/admin/app/src/portal/PortalPage.tsx`, `packages/admin/app/src/App.tsx`
- Test: `packages/admin/app/src/portal/arrange.test.tsx` (new), `packages/admin/app/src/App.portal.test.tsx` (the
  existing `/portal` route tests)

**Interfaces:**
- Consumes: Tasks 2, 4 and 5.
- Produces: `PortalPage` and `MapPlate` take
  `arrange?: { file: string; pins: Record<string, Pin>; hash: string; save(pins: Record<string, Pin>, base: string): Promise<{ hash: string; pins: Record<string, Pin> }> }`.
  - `PortalRoute` passes it only when the members model was the one drawn (`answer.members` is true, so not the
    public fallback after a refusal), and only when `api.portalLayout(portal)` answered.
  - A failed or refused GET means no prop and no button. This is how a published site never shows it (D6).

- [ ] **Step 1: Write the failing tests** in `arrange.test.tsx`:
  - `no arrange prop → no Arrange button` (the published site).
  - `Arrange opens the bar; Done closes it`.
  - `a move updates the board at once (draft pins) and Save sends the draft with the base hash`.
  - `Undo changes returns to the saved pins`.
  - `Reset to automatic saves {}`.
  - `a 409 shows the stale line and keeps the draft`.
  - `the saved line names the file`.
  - `overlap count shows "<n> overlap" when pinLayout reports any`.
  - `under 952 the Arrange button is disabled with the narrow note`.
  - `people cards and the Also card are fixed`.
  - `the toggles stay usable in arrange mode`. Review Focus 3.

  In `App.portal.test.tsx`:
  - `/portal?view=members&portal=x` requests `/api/portal/layout?portal=x`;
  - `/portal` (public) does not;
  - a members request that fell back to the public model shows no Arrange button;
  - a layout GET answering 404 shows no Arrange button.
- [ ] **Step 2: Run** `npx vitest run app/src/portal/arrange.test.tsx app/src/App.portal.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - MapPlate keeps `draft` pins. The board draws `draft ?? model pins`.
  - `onMove` goes through `pinOf` into the draft.
  - The bar sits in `portal-plate-tools`, using the house's existing button classes.
  - The plate's width is read from the board's container, as HouseMap's `useWidth` does. Use the map's width (the
    plate's less its padding), the same number `layoutAt` is given, so the 952 rule matches what is drawn.
- [ ] **Step 4: Run** `npx vitest run app/src`. Then run the RKC acceptance script. Expected: PASS, golden
  byte-identical (no arrange prop on the server).
- [ ] **Step 5: Commit** `feat(portal): Arrange the board in the Hub's members preview and save it to the config`.

### Task 7: Docs, then the gates

**Files:**
- Modify: `docs/PORTALS.md` (a section "Arranging the board")
- Modify: `packages/admin/tests/portal/docs.test.ts`, only if the example changes

- [ ] **Step 1: Write the section.**
  - How to open Arrange: `/portal?view=members&portal=<name>` in the Hub.
  - What can be pinned, and what cannot (D1).
  - That pins apply at 952px and wider (D2).
  - That Save writes `portals/<name>.yaml` and the operator commits it (D4).
  - That stale pins (an entry gone) are ignored and can be deleted by hand.
  - That Reset removes them.
  - That Arrange needs `portals/<name>.yaml` to exist (a portal running on defaults has no file to save into).
  - A YAML example of `layout.pins` with `river-portal` ids. Add it to the parsed example, and keep the docs test
    green.
- [ ] **Step 2: Gates.**
  - The full admin suite, through the heavy-run lock: `npm test` in `packages/admin`.
  - `npx tsc --noEmit -p .`
  - The RKC acceptance script, for members and public.

  Expected: 0 failures, tsc clean, golden byte-identical.
- [ ] **Step 3: Commit** `docs(portal): arranging the board — pins, where they apply, saving`.

## After the plan

The operator's check, by hand:
1. Open the members preview in a Hub served from this branch, on a port other than :4690.
2. Arrange two frames and a card, then Save.
3. Read the diff of `portals/<name>.yaml`.
4. Run `npm run portal -- build <name>` and open the built `site/portal.html` to see the arrangement there.

Nothing is published.
