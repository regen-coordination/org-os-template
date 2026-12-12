// packages/toolkit-framework/src/floor-lists.mjs — the floor's two lists, alone, in a module with no imports (line c).
// publishable.mjs re-exports them and applies them; packages/show-rule imports them from here, so a page never keeps a
// copy of its own, and the Hub's image carries this one file instead of the whole toolkit.

// The public use of a note nobody has reviewed yet: one of the four, named so a page can say it without spelling it.
export const UNREVIEWED = 'source-linked-unreviewed';
// The public use of a note shared with a caveat: one of the four, named for the same reason.
export const WITH_CAVEAT = 'ok-with-caveat';
// The public uses the floor publishes.
export const PUBLISHABLE_PUBLIC_USE = Object.freeze([
  WITH_CAVEAT, UNREVIEWED, 'reviewed-for-explanation', 'reviewed-for-guidance',
]);
// Editorial internals that never leave the instance (records, static entries, published stores).
export const PRIVATE_FIELDS = Object.freeze([
  'notes', 'work_order', 'reviewed_by', 'review_needs', 'interpretation', 'uncertainty', 'tensions',
  'risks_of_flattening', 'high_risk', 'consent_note', 'salvaged_from', 'legacy_status', 'additional_provenance',
]);
