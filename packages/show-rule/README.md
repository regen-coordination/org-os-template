# @org-os/show-rule

What a page may show, from records that are already public (STEP-C §3; line c). It leans on the floor
(`packages/toolkit-framework/src/floor-lists.mjs`) and keeps no list of its own; it never draws, reads a source or
fetches. A library's record comes in two editions of the types: `inFileNames` (`src/edition.mjs`) gives either one in the
file's own names, through the toolkit's one map (`packages/toolkit-framework/src/record-map.mjs`). `NETWORK`, the network's lexicon authority, is held once in `src/namespace.mjs`.

Tests: `npm test` here (node's runner, under the toolkit's no-network setup).
