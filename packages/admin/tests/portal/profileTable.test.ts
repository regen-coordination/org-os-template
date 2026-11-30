import { describe, expect, it } from 'vitest'
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { profileTable } from '../../server/portal/profileTable.ts'

const proj = (id: string, name: string, href?: string, tool = false) => ({ id, name, links: href ? [{ label: 'Site', href }, { label: 'Other', href: 'https://other.test' }] : [], ...(tool ? { tool: true } : {}) })
const model = {
  organisations: [
    { id: 'organization/z', name: 'Zed | Co', projects: [] },
    { id: 'organization/b', name: 'Beta', projects: ['project/p1', 'project/p2'] },
    { id: 'organization/a', name: 'alpha', projects: ['project/p3'] },
  ],
  projects: [proj('project/p1', 'P One', 'https://p1.test', true), proj('project/p2', 'P Two'), proj('project/p3', 'P | Three', 'https://p3.test')],
  tools: [
    { id: 'tool/gardens', name: 'Gardens', href: 'https://gardens.test', builtHere: false, usedBy: [{ id: 'project/p1' }, { id: 'project/p3' }] },
    { id: 'project/p1', name: 'P One', href: 'https://p1.test', builtHere: true, usedBy: [] },
  ],
} as unknown as PortalModel

describe('profileTable', () => {
  it('is the start line, a blank line and the table, sorted by name, with links, (tool) and dashes', () => {
    expect(profileTable(model, 'https://rc.test')).toBe([
      'Start here → https://rc.test',
      '',
      '| Organisation | Projects | Tools |',
      '| --- | --- | --- |',
      '| alpha | [P \\| Three](https://p3.test) | [Gardens](https://gardens.test) |',
      '| Beta | [P One](https://p1.test) (tool), P Two | [Gardens](https://gardens.test) |',
      '| Zed \\| Co | — | — |',
      '',
    ].join('\n'))
  })
  it('with no address set, says so in a visible line', () => {
    expect(profileTable(model, '').split('\n')[0]).toBe('Start here → (address not set yet)')
  })
  const one = (name: string, href?: string) => profileTable({ organisations: [{ id: 'o', name, projects: ['p'] }], projects: [proj('p', name, href)] } as unknown as PortalModel, 'https://rc.test').split('\n')[4]!
  it('escapes markdown in names: backslash, pipe, brackets, angle, backtick, star, underscore, ampersand', () => {
    expect(one('a\\|b')).toBe('| a\\\\\\|b | a\\\\\\|b | — |') // a\|b becomes a\\\|b: the backslash escaped, then the pipe
    expect(one('x]y', 'https://e.test')).toContain('[x\\]y]')
    expect(one('[l](u) `c` *s* _u_ <b> &')).toBe('| \\[l\\](u) \\`c\\` \\*s\\* \\_u\\_ \\<b\\> &amp; | \\[l\\](u) \\`c\\` \\*s\\* \\_u\\_ \\<b\\> &amp; | — |')
  })
  it('a newline or a run of spaces in a name is one space, so the row stays one line', () => {
    const row = one('two\nlines\r\n  here')
    expect(row).toBe('| two lines here | two lines here | — |')
  })
  it('percent-encodes ( ) < > [ ] in an href', () => {
    expect(one('N', 'https://e.test/a(b)c[d]<e>')).toContain('[N](https://e.test/a%28b%29c%5Bd%5D%3Ce%3E)')
  })
  it('an href that is not http(s) renders the name as plain text', () => {
    expect(one('N', 'javascript:alert(1)')).toBe('| N | N | — |')
  })
})
