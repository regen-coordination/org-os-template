# The portal builder's test instance

A small kms instance carrying the `org-os-network-map` pack, copied into a temp dir per test by
`tests/portal/fixture.ts`. `packages/org-os-network-map/` and `kms/portal-gate.mjs` are copies of the demo instance's
(`regen-commons-proto`, branch `portal-projects`); kms and the framework are vendored beside the pack at test time,
because kms loads a pack from its own sibling directory. Every person here is invented, and every handle differs from
its title so a leaked handle is caught.

The projects' connections are framework `relationship-record` entries (`data/kb/relationship-record.yaml`), as in the
demo instance: a project carries no `connections` field.
