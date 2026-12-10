import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PortalConfigError } from '../../server/portal/config.ts'
import { whyOf } from '../../server/portal/v2/membrane.ts'
import { readDevelopment } from '../../server/portal/v2/sources/development.ts'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER'
/** Every field the record holds that a portal must never show carries the marker. */
const RECORD = `
projects:
  - id: org-os-network
    name: the org-os network ${M}
    layer: connect
    standing: built
    standing_note: "${M} note"
    repos:
      - { path: "../${M}", remote: "someone/${M}", trunk: "origin/${M}", branches: ["${M}"] }
    held_by: ["${M}"]
    next: "${M} next"
    dates: [{ on: "2026-12-10", what: "${M}", whose: "${M}" }]
    waits: [{ id: w, on: operator, what: "${M}", words: "${M}", since: "2026-11-26T13:59Z", kind: merge }]
  - id: odd
    layer: fund
    standing: shipping
`
const repoWith = (text?: string) => {
  const repo = mkdtempSync(join(tmpdir(), 'portal-dev-'))
  if (text !== undefined) { mkdirSync(join(repo, 'data')); writeFileSync(join(repo, 'data', 'development.yaml'), text) }
  return repo
}

describe('the development source', () => {
  it('admits the standing and the layer, and nothing else', () => {
    const s = readDevelopment(repoWith(RECORD), 'org-os-network')
    expect(s).toEqual({ word: 'built', layer: 'connect' })
    expect(JSON.stringify(s)).not.toContain(M)
    expect(whyOf(s)).toBe('development record, public fields')
  })
  it('an id the record does not hold stops the build', () =>
    expect(() => readDevelopment(repoWith(RECORD), 'nobody')).toThrow('data/development.yaml holds no project "nobody"'))
  it('a standing off the scale stops the build', () =>
    expect(() => readDevelopment(repoWith(RECORD), 'odd')).toThrow('idea, built, in-first-use, open'))
  it('no record stops the build', () => {
    expect(() => readDevelopment(repoWith(), 'org-os')).toThrow(PortalConfigError)
    expect(() => readDevelopment(repoWith(), 'org-os')).toThrow('no data/development.yaml')
  })
  it('a record that is not YAML stops the build', () =>
    expect(() => readDevelopment(repoWith('projects: [ : '), 'org-os')).toThrow('not valid YAML'))
})
