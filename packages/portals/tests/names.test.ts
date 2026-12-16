// packages/portals/tests/names.test.ts — the command's name check (P3, portals 0.1.0): a group's own list of names, one a
// line, read by the engine and checked as the Hub checks its people file. Invented names only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pageProblemsOf, peopleOfNames, readNames, titleRuleOf } from '../src/names.ts'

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

test('a list that cannot be read is refused in a sentence that names the flag, not the file\'s contents', () => {
  const dir = mkdtempSync(join(tmpdir(), 'portals-names-'))
  assert.throws(() => readNames(join(dir, 'none.txt')), /given with --names cannot be read/)
  writeFileSync(join(dir, 'names.txt'), FILE)
  assert.equal(readNames(join(dir, 'names.txt')).people.length, 4)
})
