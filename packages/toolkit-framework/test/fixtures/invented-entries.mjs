// packages/toolkit-framework/test/fixtures/invented-entries.mjs — one full invented entry per type, for the tests of the types' second
// edition: every field the schema declares and the floor does not hold private. No real network, organisation or person.
export const AUTH = 'example.invented.kb';
export const CID = 'bafyinventedhash0000000000000001'; export const CID2 = 'bafyinventedhash0000000000000002';
export const at = (name, key) => `at://did:plc:inventedpeer000000000000/${AUTH}.${name}/${key}`;

export const header = {
  title: 'Seed keeping in a dry year', maturity: 'reviewed', public_use: 'ok-with-caveat', lifecycle_state: 'mature', ai_assisted: true, domain: 'seed-keeping', function: 'explains',
  source_lineage: 'Read in an invented field book', steward: 'Field steward', last_reviewed: '2026-03-09', id: '00000000-0000-4000-8000-000000000001', grc20Id: 'g1',
  sourceUri: at('resource', 'o1'), viaUri: at('resource', 'p1'), caveat: 'Read from one farm only.',
  provenance: { origin: 'An invented field book', adapted_from: 'An older one', transformation: 'summarized', authorship: 'human-authored' },
  serves: ['reports'], summary_en: 'A short account.', lang: 'ca', locator: 'p. 12', unit_refs: ['unit-1'], tags: ['soil', 'water'], updated: '2026-04-01',
  description: 'A longer account.', superseded_by: 'a-newer-entry', source_system: 'the-field-book',
};
export const ENTRIES = {
  'encyclopedia-entry': { page_type: 'concept', summary: 'What it is.', audience: 'growers', known_tensions: ['cost'], related_concepts: ['seed bank'], related_resources: [at('resource', 'r1')] },
  'claim-evidence': { claim: 'Shade keeps seed longer.', evidence: 'Two seasons of notes.', evidence_stance: 'supporting' },
  'concept-lineage': { short_description: 'A word and where it is from.', source_traditions: ['dry farming'], toolkit_usage: 'As a label.', adjacent_meanings: ['storing'], important_distinctions: ['seed and grain'], related_concepts: ['seed bank'] },
  resource: { url: 'https://example.org/seeds', resource_type: 'tool', is_source_system_candidate: true, toolkit_route: 'resources', link_status: 'active', original_source: 'row 4', summary: 'A tool.', related_concepts: ['seed bank'],
    related_options: [at('optionEntry', 'x1')], related_resources: [at('resource', 'r2')], podcast_episode: 'Episode 3', commons_page: 'https://example.org/page', license: 'CC BY 4.0' },
  signal: { signal_type: 'content', affected_layer: 'layer 2', proposed_intervention: 'update' },
  'option-entry': { category: 'governance', use_cases: 'Small groups.', not_for: 'Large ones.', scale: 'local', context: 'A shared store.', required_deployment_checks: ['a keeper'], common_pairings: ['a-rota'], incompatibilities: ['no-keeper'], failure_modes: ['nobody turns it'], related_concepts: ['seed bank'] },
  organization: { org_type: 'cooperative', url: 'https://example.org', is_source_system_candidate: false, legal_form: 'cooperative', founded: '2019', governance: 'By assembly.', relation_to_public_administration: 'None.', evidence: 'Its own page.',
    membership: { count: 12, as_of: '2026-01-01', criteria: 'Those who keep seed.' }, stage: 'running', status: 'active', links: { x: '@invented', linkedin: 'invented', instagram: 'invented', telegram: 'invented' }, place: 'A valley', network_affiliations: ['An invented network'], part_of: 'A larger one', scale: 'local' },
  'relationship-record': { subject: 'Seed store', predicate: 'supplies', object: 'Field school', evidence: 'A signed note.', scope: '2026', confidence: 'high', direction: 'directed' },
  track: { audience: 'growers', starting_context: 'A shelf of jars.', outcome: ['a store'], concepts: [at('conceptLineage', 'c1')], options: [at('optionEntry', 'x1')], deployment_checks: ['a keeper'], failure_modes: ['damp'] },
  'implementation-record': { related_deployment: 'store-one', related_track: at('track', 't1'), context: 'A dry year.', source_position: 'self-report', what_worked: 'Shade.', what_failed: 'Tin lids.', adaptations: 'Cork.', what_returns_to_commons: 'The notes.', record_type: 'pilot', record_stage: 'retrospective' },
  'source-system': { type: 'forum', url: 'https://example.org/forum', what_it_curates: 'Notes.', why_it_matters: 'They are read.', how_to_credit: 'By name.', use_type: 'reading', reuse_conditions: 'Ask.', return_path: 'A post.', url_aliases: ['example.org/f'], currentness: 'current', update_rhythm: 'weekly', extraction_status: 'none', toolkit_route: 'sources' },
  'public-use-boundary': { tier: 'public', title: 'What may go out', source_lineage: 'An invented rule', review_type: 'assembly' },
};
export const full = (schema) => (schema === 'public-use-boundary' ? { type: schema, ...ENTRIES[schema] } : { type: schema, ...header, ...ENTRIES[schema] });
