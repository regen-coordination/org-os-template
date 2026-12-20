// NEVER MERGE: P8's hook (portals 0.1.0's install proof). Loaded with `node --import` before a package's own tests, it
// sends every module the tests reach in the checkout's source to the INSTALLED package's file of the same name, so the
// tests run unchanged against what a group installs:
//   packages/show-rule/src/<f>.mjs               -> <group>/node_modules/@org-os/show-rule/<f>.mjs
//   packages/toolkit-framework/src/floor-lists.mjs, record-map.mjs
//                                                -> <group>/node_modules/@org-os/show-rule/floor/<f>.mjs
//   packages/atproto-core/src/reader.mjs         -> <group>/node_modules/@org-os/atproto-core/reader.mjs
// A source file with no installed twin fails the import (never quietly the source). Each redirection is written to
// PROOF_LOG, so the workflow can show the tests reached the installed files and not the source.
// Environment: PROOF_REPO (the checkout's root), PROOF_NM (the group's node_modules), PROOF_LOG (a file).
import { register } from 'node:module';

register(new URL('./installed-hooks.mjs', import.meta.url));
