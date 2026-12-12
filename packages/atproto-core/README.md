# @org-os/atproto-core

The shared AT Proto core (docs/plans/org-os-on-atproto.md step 3; built with line c). For now it holds one thing: the
guarded reader every caller that reads a public address or an account uses (`guardedRead`), with `hostRefusal`,
`isPublicAddress` and `networkLookup`. It asks a name once and connects to the addresses it checked (`fetchAt`), so a
host cannot answer one address to the check and another to the connection. kms and the Hub call it; the show rule never does (it imports no fetch).

Tests: `npm test` here (node's runner, under the no-network setup; the real DNS lookup refuses under any test run).
