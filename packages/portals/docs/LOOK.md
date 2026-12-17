# A page's look: 0.5.0's design (a draft)

A text draft for the product architect's read, 17 Dec 2026 (portals lead, w5:p6S). **No code is written from it before
Luiz has seen the pictures.** It is built on 0.4.1 (`release/portals-041-2`, 802254ee). Its input:

- Luiz's words of 17 Dec, carried in the architect's ruling "A SKIN is more than a palette" (04:31Z);
- the architect's rulings of 04:45Z (the names, and arrangements kept apart) and 04:52Z (the layer, one list, fonts);
- the elements tab's `ELEMENTS.md`, sections 1 to 3 (w5:p8A, merged with w5:p8B's two skins).

Every group named here or in the pictures is invented.

## 1. What 0.5.0 is

A page in one of the looks gets **three named choices** beside its theme, each a word in the portal file. None of them is
markup the file writes:

```yaml
theme: basin          # the tokens: colours, faces, the board as a box or a line (section 3)
header: band          # band | bar | title | split | masthead | poster
background: terrain   # flat | grain | field | terrain | wall | sheet
nav: map              # contents | tabs | side | foot | map
places: [The pass, The plain, The delta]   # only what nav: map and a place: read (section 5)
```

A skin is those four together. It is **not** a way to arrange the page. Every board stays where the file puts it, drawn by
its own kind and variant. The pictures show more than a skin. Section 6 says which part of each picture 0.5.0 gives and
which it does not, so nobody takes a picture for a promise.

## 2. A file that makes no choice is the same page, byte for byte

This holds, and it needs no named difference. The architect asked whether putting the engine's sheets in a CSS layer
breaks it. It does not, because nothing changes for a file without a choice:

- **A file with none of `header:`, `background:`, `nav:`, `places:`, and one of today's six themes,** links today's three
  sheets (`page.css`, `portal.css`, `wall.css`) with today's bytes, and draws today's frame. The byte proof against 0.4.1
  runs with **no allowance**.
- **A file with any choice, or a new theme,** links one sheet instead, `assets/skin.css`. The build writes it as:
  1. the `@font-face` and `@property` rules of the three engine sheets, taken out of their blocks and kept first. These
     rules name things; a layer would change nothing in them, and they cannot all sit inside one;
  2. `@layer engine { … }` holding the rest of the three sheets, byte for byte as the engine writes them today;
  3. the skin's own rules, outside any layer.

  Rules outside a layer win over rules in one, whatever their selector. So the skin is plain CSS that needs no
  `[data-wall][data-lock]` repeated on every block, the wall the elements tab met in `dress.css`.
- The skin's rules are the engine's own, one block per choice, in the package (`assets/skins/`). The file names a choice;
  it never brings CSS.

So "a layer for everyone" becomes "a layer when a skin is chosen". A page in a skin loads one sheet in place of three.

## 3. The tokens: a theme

- **Today's six themes** (`linen atlas meadow commons evening refi`) stay in `wall.css`, untouched.
- **New themes** come from the elements tab's skins, each with its light and dark values: `basin`, `network`, `practice`,
  `library`, and p8B's two. Each lives in its own block under `assets/skins/`, and only a page that names it carries it
  (in `skin.css`). Putting them into `wall.css` would change every page's sheet, which section 2 rules out.
  - **The names are the architect's to rule.** The case names say what a theme is for, but a theme may fit other cases.
    p8B's two are Portuguese words with a cedilla and an accent (`lambe-lambe`, `mimeógrafo`); the file's values are
    plain ASCII today. I propose `lambe` and `mimeo`.
- **The tokens a theme sets,** beyond today's, are ELEMENTS.md §1's:
  - `--board --board-line --board-pad`: a board drawn as a box, or as a line under its heading;
  - `--on --off`: the two sides, for 0.6.0's mark;
  - `--f1 --f2 --fi --fm`: a field, and the ink on it;
  - `--s1` to `--s6`: one colour for each board, each with its ink.
- **A group's own tokens, from its own repository,** come in a later step of 0.5.0 (section 9, question 2).
- **Fonts:** all four families the skins use are already in the package, each with its licence beside it (Allo,
  Fraunces, Geist Mono, Plex Mono). No new font is taken in. A build carries only the faces its theme names, as it does
  today, and the practice theme names the reader's own serif last, never copied into a build.

## 4. The three choices

Each choice is drawn by the engine from what the file already holds. **A need the file does not meet falls back, as the
table says, and is never refused.** A word that is not one of the names (a typo) is refused at its place in the file, as
any other shape error is. A file in one of the Hub's own skins (`house bare rc plain instance`) that names a choice is
refused in one sentence, as a look theme is there today.

| `header:` | Draws | Needs | Falls back to |
|---|---|---|---|
| `band` (default for basin) | the name over the background, tall | `copy.title`, one sentence | the name alone |
| `bar` | name and tabs on one line, the sentence on a field under it | nothing | – |
| `title` | the name as large as its longest word allows | a short name | steps down by the longest word; its font preloaded |
| `split` | words left, a picture made from the boards right | a collections board | words across the width |
| `masthead` | the name between rules, the contents under it | nothing | – |
| `poster` | the name over a horizon, two flat colours | a name of one to three words | steps down; past three lines, `band` |

| `background:` | Draws | Needs | Falls back to |
|---|---|---|---|
| `flat` | one colour | – | – |
| `grain` | a paper grain, an SVG filter inside the sheet | – | – |
| `field` | a gradient of the theme's two field colours, behind the header only | – | – |
| `terrain` | contour lines, a river and its streams (section 5) | `terrain: { seed, course }` | the seed alone: hills, no river; no seed: `field` |
| `wall` | a darker ground the boards are pasted on | – | – |
| `sheet` | the page as one sheet of paper on a ground | – | – |

| `nav:` | Draws | Needs | Falls back to |
|---|---|---|---|
| `contents` (today) | the numbered list of boards in the opening | – | – |
| `tabs` | one line that stays, sideways on a phone | – | – |
| `side` | the numbered list at the side, staying; above the boards on a phone | – | – |
| `foot` | an index with dot leaders at the foot, one link to it at the top | – | – |
| `map` | a strip of places in order, staying at the top | `places:`, and a `place:` on what the file writes | the same strip with the boards' names |

**Where the code changes.** `PortalTop` and the opening become one frame component that takes the three choices. The
frame's markup for today's `contents` with no choice is today's markup, held by the byte proof. Each form is a function
of the model, with no script added. The tabs' current-tab mark uses `:target-current`: a browser without it shows no mark
and loses nothing. The menu disclosure under 900 px stays for `bar` and `tabs`.

## 5. Places, and the terrain

- **`places:`** is an ordered list of names in the file, and a **`place:`** may sit on what the file itself writes (a list
  item, a shelf note, a board). These are the file's own words, with no new record type, and they go through the names
  check like every other word a page shows. A place read from a record or an instance is a later question (ruling 04:45Z,
  3). In 0.5.0 a place is used only by `nav: map`. Grouping boards by place is an arrangement (section 6).
- **The terrain** is drawn at build by the engine's own code, with no dependency, from
  `terrain: { seed: <a whole number>, course: [[x, y], …] }`:
  - the course is 6 to 12 points in the unit square;
  - a seeded value-noise field, its contour lines by marching squares;
  - the river as a smoothed line through the course, its streams branching from the seed.
  - The paths are written to one decimal place into an SVG in the page, under 40 kB.

  **The same seed and course give the same bytes, which a test holds,** and another seed gives other bytes. It is drawn
  once per build, never in the reader's browser.

## 6. What the pictures show that 0.5.0 does not give

This is ELEMENTS.md §3 sorted by release. The honest picture of 0.5.0 is `skins/same-*.html`: one group and the same ten
boards, with only the skin differing.

| Piece in a picture | What it is | When |
|---|---|---|
| header forms, background, nav forms, tokens, board as box or line | **skin** | 0.5.0 |
| round and square marks for the two sides | frame | 0.6.0 |
| boards grouped by place; the river down the side; the map inside the header | **arrangement** | after 0.6.0 |
| a card with a last post beside a last release; a table with a column for each side; a tool's "last said / last released" | **variant** reading two sources | 0.6.0 |
| essays by year; an index by letter | **variant**: a list that groups | later |
| the week as days in a row | **variant** of the calendar board | later |
| decisions, parts, releases side by side | boards from an instance, `width: half` | 0.6.0's instance source |

## 7. Through the one gate

Everything a skin adds is a file in the build's set, so `gateSet` reads it:

- `skin.css`, the terrain's SVG in the page, and the theme's fonts (counted as not read, not being text).
- Every new word (`places`, `place`, a header's sentence) is a word the page shows, so the names check reads it.
- **No outside request.** A skin's rules name no address outside the build: the only `url()` they hold is a font
  beside the sheet. A test holds every skin's sheet to that.

## 8. How it is shown to work

- **Byte proof against 0.4.1, no allowance,** for today's fixtures, which make no choice.
- **A drawn check in Chrome** (the design check's next rows): each header, background and nav form, in each theme, light
  and dark, at 320, 390 and 1280 px. It must find:
  - nothing wider than the page;
  - the name whole;
  - the nav reachable by keyboard;
  - the current tab marked where the browser can.

  Each rule is broken once as a control.
- **The fallback table:** one test for each fallback row, and one for each word refused.
- **The terrain:** the same bytes for the same seed, and a size cap.
- **The layer:**
  - a page in a skin loads `skin.css` only;
  - with the skin's block removed, the engine's rules draw it (the layer holds them);
  - every `@font-face` and `@property` in the three engine sheets is outside the layer.
- **The install proof's starters:** each starter names its case's skin (section 9, question 1), and a starter's preview
  is drawn in it.

## 9. Questions before code

1. **Does a file name a skin by one word,** for example `skin: basin` for the theme and three choices together, each
   still overridable? Or does it write the four lines? *Mine:* the four lines, no `skin:` word. Each starter writes the
   four lines for its case, so a group sees the choices and changes one at a time, and there is one name fewer to keep.
2. **A group's own tokens from its repository:** a fixed list of tokens in YAML, each value checked (a colour, a length,
   one of the shipped families or its own font with a licence file beside it)? Or a CSS sheet of its own? *Mine:* the
   YAML list, read into the same `skin.css` and never free CSS, as a later step of 0.5.0 after the six themes.
3. **The new themes' names,** and p8B's two in ASCII (`lambe`, `mimeo`)?
4. **The starters:** does each starter take its case's skin (library → `library`, network → `network`, collection →
   `basin`, group → `practice`), changing what `portals new` writes? Or do they keep today's look until a group chooses?
   *Mine:* take them, since Luiz's word is that pages should not all look the same. A file written before 0.5.0 is
   unchanged.
