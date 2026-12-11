// What may be added, and what a draft may say (library L4). Pure.
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { TAKEN_KINDS, appendEntry, bornDraft, fileProblem, kindProblem, slugOf } from '../../lib/workspace/loading.mjs'
import { PUBLISHABLE_TYPES } from '../../../toolkit-framework/src/publishable.mjs'

describe('a file that may be added', () => {
  it('text under a plain name', () => {
    for (const name of ['spring call.md', 'notes.markdown', 'a.txt', 'table.csv', 'Ação 2026.md']) expect(fileProblem({ name, text: 'x' }), name).toBeNull()
  })
  it('never a name that climbs, hides, breaks a line or is another kind', () => {
    for (const name of ['../x.md', 'a/b.md', 'a\\b.md', '/x.md', '.x.md', '..', '.git', 'x\n.md', 'x\0.md', '-x.md', 'x.pdf', 'x.md.exe', 'x', '', ' .md', `${'a'.repeat(118)}.md`, 'CON.md ', 'x\u202e.md']) {
      expect(fileProblem({ name, text: 'x' }), JSON.stringify(name)).toMatch(/Nothing was added\.$/)
    }
  })
  it('never something that is not text, is empty, or is over 1 MB', () => {
    for (const text of ['', '  \n', 'a\0b', 'a\ufffdb', 'x'.repeat(1024 * 1024 + 1)]) expect(fileProblem({ name: 'a.md', text })).toMatch(/Nothing was added\.$/)
    expect(fileProblem({ name: 'a.md', text: 'x'.repeat(1024 * 1024) })).toBeNull()
    expect(fileProblem({ name: 'a.md', text: 'é'.repeat(600_000) })).toMatch(/1 MB/)
    for (const bad of [null, {}, { name: 1, text: 'x' }, { name: 'a.md', text: 5 }]) expect(fileProblem(bad as never)).not.toBeNull()
  })
})

describe('the kinds taken in', () => {
  it('the framework’s ten note kinds, and no other', () => {
    expect([...TAKEN_KINDS].sort()).toEqual([...PUBLISHABLE_TYPES].sort())
    for (const k of TAKEN_KINDS) expect(kindProblem(k)).toBeNull()
    for (const k of ['person', 'source-system', 'public-use-boundary', 'need', 'constructor', '__proto__', '']) expect(kindProblem(k), k).toMatch(/not taken in/)
  })
})

describe('a draft, as it is taken in', () => {
  const forged = {
    title: 'Rows rest', type: 'claim-evidence', claim: 'Beds rest.', source_lineage: 'sources/call.md', work_order: 'wo-1', provenance: { origin: 'sources/call.md' },
    maturity: 'reviewed', ai_assisted: false, public_use: 'reviewed-for-guidance', lifecycle_state: 'mature',
    id: 'x', grc20Id: 'y', reviewed_by: 'steward-a', last_reviewed: '2026-11-01', updated: '2026-11-01',
    consent_atproto: '2026-11-01', consent_note: 'yes', claim_for: 'did:plc:x', claim_status: 'claimed', claimed_by: 'a', publisher: 'node', superseded_by: 'b', deprecated: true,
    sourceUri: 'at://x', viaUri: 'at://y', certified_subject: 'at://z', certified_subject_cid: 'c', commons_page: 'https://x', visibility: 'public', tier: 'x',
    origin_prefixes: ['repos/x/'], held_prefixes: [], container_role: 'self',
  }
  it('is raw, the agent’s, and not public, whatever it said', () => {
    expect(bornDraft(forged, Object.keys(forged))).toEqual({
      title: 'Rows rest', type: 'claim-evidence', claim: 'Beds rest.', source_lineage: 'sources/call.md', work_order: 'wo-1', provenance: { origin: 'sources/call.md' },
      maturity: 'raw', ai_assisted: true, public_use: 'not-public-yet', lifecycle_state: 'raw-lead',
    })
  })
  it('keeps what a note says, and leaves the draft it was given alone', () => {
    const given = { title: 'A', claim: 'b', evidence: 'c', domain: 'soil', high_risk: true, review_needs: 'check', tags: ['x'] }
    const before = structuredClone(given)
    expect(bornDraft(given, Object.keys(given))).toMatchObject(before)
    expect(given).toEqual(before)
  })
  it('only fields its kind has: an allow-list, so a field nobody thought of is not carried either', () => {
    expect(bornDraft({ title: 'A', claim: 'b', tags: ['x'], publish_now: true, constructor: 'x' }, ['title', 'claim'])).toEqual({ title: 'A', claim: 'b', maturity: 'raw', ai_assisted: true, public_use: 'not-public-yet', lifecycle_state: 'raw-lead' })
  })
})

describe('where it goes', () => {
  it('a key from its title; a taken one gets its own, never another’s entry', () => {
    const o = { title: 'Rotação de canteiros!' }
    expect(slugOf(o.title, new Set(), o)).toBe('rotacao-de-canteiros')
    const other = slugOf(o.title, new Set(['rotacao-de-canteiros']), o)
    expect(other).toMatch(/^rotacao-de-canteiros-[0-9a-f]{8}$/)
    expect(slugOf('***', new Set(), o)).toMatch(/^untitled-[0-9a-f]{8}$/)
    for (const t of ['constructor', '__proto__']) expect(slugOf(t, new Set(), o)).not.toBe('__proto__')
  })
  const FILE = '# kept by hand\nschema_version: "1.0"\nentries:\n  first:   # the first\n    title: First\n    claim: >\n      folded\n      text\n'
  it('appended under what the file holds: every byte before it stays', () => {
    const got = appendEntry(FILE, 'rows-rest', { title: 'Rows: rest', claim: 'a\nb' }) as { text: string }
    expect(got.text.startsWith(FILE)).toBe(true)
    expect(parse(got.text).entries).toMatchObject({ first: { title: 'First', claim: 'folded text\n' }, 'rows-rest': { title: 'Rows: rest', claim: 'a\nb' } })
  })
  it('a file that does not end its line, an indent of its own, and no file yet', () => {
    expect(parse((appendEntry('entries:\n    a:\n        title: A', 'b', { title: 'B' }) as { text: string }).text).entries).toEqual({ a: { title: 'A' }, b: { title: 'B' } })
    expect(parse((appendEntry(null, 'b', { title: 'B' }) as { text: string }).text)).toEqual({ schema_version: '1.0', entries: { b: { title: 'B' } } })
    expect(parse((appendEntry('entries: {}\n', 'b', { title: 'B' }) as { text: string }).text).entries).toEqual({ b: { title: 'B' } })
  })
  it('refuses what it cannot append to without rewriting: another shape, flow entries, something after them, anchors, a key already there', () => {
    for (const bad of ['- a\n', 'entries: { a: { title: A } }\n', 'entries:\n  a: { title: A }\nafter: 1\n', 'entries:\n  a: &x\n    title: A\n', 'entries: [\n', 'entries:\n  b:\n    title: B\n', 'title: x\n']) {
      expect(appendEntry(bad, 'b', { title: 'B' }), bad).toHaveProperty('error')
    }
  })
})
