// packages/admin/lib/library-packages.mjs — what a library vendors: the one list (line c; p7D's ruling of 12 Dec 2026).
// The launcher writes it into a new library's config (open-instance.mjs), the clone checks a kms library has kms's
// part of it (scripts/clone-framework.mjs), the Hub asks whether a library's own copy can be read from
// (server/knowledge/kms.ts), and the tests lay a library out by it (tests/portal/fixture.ts). No other list is kept by
// hand; tests/lib/library-packages.test.ts holds the four to it. Pure; no imports.

/** What kms needs beside it to load: the framework it reads schemas through, and the shared AT Proto core it reads
 *  other accounts through. At line d this is kms's npm dependency list. @type {readonly string[]} */
export const KMS_CLOSURE = Object.freeze(['toolkit-framework', 'org-os-kms', 'atproto-core'])

/** What every library vendors: kms and what it needs, and the map package its page model loads. @type {readonly string[]} */
export const LIBRARY_PACKAGES = Object.freeze([...KMS_CLOSURE, 'org-os-federation-map'])

/** The sentence for a library whose copy lacks one of them (never a module error).
 *  @param {string} name @returns {string} */
export const missingPackage = (name) => `packages/${name} is missing: update the vendored packages`
