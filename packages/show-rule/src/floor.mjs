// The show rule's one seam to the floor (item 9a, p7D, 16 Dec 2026). The floor's lists and its record map live in
// toolkit-framework; this is the only file under packages/show-rule/src that names a path leaving the folder, and every
// other file imports what it needs from here. No package name, no link, no lock: when the show rule moves, this one file
// says where the floor is. It re-exports the floor's own values, never copies (S1: they are the floor's, by identity).
export { PUBLISHABLE_PUBLIC_USE, PRIVATE_FIELDS, WITH_CAVEAT, UNREVIEWED } from '../../toolkit-framework/src/floor-lists.mjs';
export { readRecord, schemaOfName } from '../../toolkit-framework/src/record-map.mjs';
