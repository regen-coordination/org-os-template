// packages/portals/tests/names.test.ts — the command's name check (P3, portals 0.1.0): a group's own list of names, one a
// line, read by the engine and checked as the Hub checks its people file. Invented names only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { namesCountOf, pageProblemsOf, peopleOfNames, readNames, titleRuleOf } from '../src/names.ts'

const FILE = '# the group\'s own list: never shipped\nWren Halvorsen\n@quillon.example\n\nOtto\n  Mira Castellane  \n'

test('a line is a name, a line beginning with @ a handle; blank lines and # lines are nothing', () => {
  assert.deepEqual(peopleOfNames(FILE), { people: [
    { handle: '', title: '', full_name: 'Wren Halvorsen' },
    { handle: '@quillon.example', title: '' },
    { handle: '', title: '', full_name: 'Otto' },
    { handle: '', title: '', full_name: 'Mira Castellane' },
  ] })
})

test('a title is drawn unless it names somebody on the list, in either order, or a handle; a name of one word is not looked for', () => {
  const may = titleRuleOf(peopleOfNames(FILE))
  assert.equal(may('Seed banks in the valley'), true)
  assert.equal(may('Notes from Wren Halvorsen'), false)
  assert.equal(may('halvorsen, wren: the minutes'), false)
  assert.equal(may('A thread by @quillon.example'), false)
  assert.equal(may('Otto cycles and engines'), true)
  assert.equal(may(undefined), false)
})

test('a drawn page that names somebody on the list is a problem, in its text or an attribute, and the name is never repeated', () => {
  const people = peopleOfNames(FILE)
  assert.deepEqual(pageProblemsOf(people, '<p>Seed banks</p>'), [])
  const text = pageProblemsOf(people, '<p>Mira   Castellane wrote it</p>')
  const attr = pageProblemsOf(people, '<a title="Mira Castellane">x</a>')
  assert.equal(text.length, 1); assert.equal(attr.length, 1)
  assert.ok(![...text, ...attr].some(p => p.includes('Mira')))
})

// 0.4.0 (GATE.md part 2, ruled 16 Dec 2026): a line `never: <word>` in the one names file is a word that must never show,
// one word included; the title rule and the page check, both callers of the one matcher, refuse it alike
const NEVER = `${FILE}never: Tidewater\nNEVER:  Saltmarsh Commons \nnever:\n`

test('a line never: <word> is a word that must never show; an empty one is nothing, and a list without one has none', () => {
  const f = peopleOfNames(NEVER)
  assert.deepEqual(f.never, ['Tidewater', 'Saltmarsh Commons'])
  assert.equal(f.people.length, 4)
  assert.equal('never' in peopleOfNames(FILE), false)
})

test('a never-show word is refused in a title and on a page alike, one word included, and never said', () => {
  const f = peopleOfNames(NEVER), may = titleRuleOf(f)
  assert.equal(may('The tidewater survey'), false)
  assert.equal(may('saltmarsh-commons: the minutes'), false)
  assert.equal(may('Tidewaters and marshes'), true)
  const page = pageProblemsOf(f, '<p>From Tidewater</p>')
  assert.equal(page.length, 1)
  assert.ok(!page.some(p => /tidewater/i.test(p)))
  assert.deepEqual(pageProblemsOf(f, '<p>From the coast</p>'), [])
})

test('the page check is as strict as the title rule: a name in either order, accents folded, a handle', () => {
  const people = peopleOfNames(FILE)
  for (const html of ['<p>Castellane, Mira</p>', '<p>Míra Castellané</p>', '<p>by quillon.example</p>', '<a href="/u/wrenhalvorsen">x</a>'])
    assert.equal(pageProblemsOf(people, html).length > 0, true, html)
})

test('the count says names and handles looked for, never-show words, and one-word names left out', () => {
  assert.deepEqual(namesCountOf(peopleOfNames(NEVER)), { looked: 3, never: 2, left: 1 })
  assert.deepEqual(namesCountOf(peopleOfNames(FILE)), { looked: 3, never: 0, left: 1 })
})

test('a list that cannot be read is refused in a sentence that names the flag, not the file\'s contents', () => {
  const dir = mkdtempSync(join(tmpdir(), 'portals-names-'))
  assert.throws(() => readNames(join(dir, 'none.txt')), /given with --names cannot be read/)
  writeFileSync(join(dir, 'names.txt'), FILE)
  assert.equal(readNames(join(dir, 'names.txt')).people.length, 4)
})
