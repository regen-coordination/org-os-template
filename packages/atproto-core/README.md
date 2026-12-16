# @org-os/atproto-core

The shared AT Proto core (docs/plans/org-os-on-atproto.md step 3; built with line c). For now it holds one thing: the
guarded reader every caller that reads a public address or an account uses (`guardedRead`), with `hostRefusal`,
`isPublicAddress` and `networkLookup`. It asks a name once and connects to the addresses it checked (`fetchAt`), so a
host cannot answer one address to the check and another to the connection. kms and the Hub call it; the show rule never does (it imports no fetch).

Tests: `npm test` here (node's runner, under the no-network setup; the real DNS lookup refuses under any test run).

## Published as `@org-os/atproto-core`

This folder's package file stays private and exports the source, so kms and the Hub read the source. The published
package is written by `npm run build:dist` into `dist/` (ignored by git): `src/reader.mjs` and its types as they are, this
README, the repository's MIT LICENSE, and a package file of its own (version 0.1.0, no dependencies, Node 22.13 or later).
It is packed and published from there (`npm pack ./dist`), never from this folder. The build refuses if the reader ever
imports anything but Node's own modules. `test/dist.test.mjs` builds into a temporary folder and checks what it wrote.
