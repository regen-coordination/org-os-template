/** docs/PORTALS.md: its example parses as a portal config, and the defaults it states are the code's. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { KINDS, parsePortalConfig } from '../../server/portal/config.ts'
import { BOARD_TOGGLES, DEFAULT_CONFIRM, PORTAL_VIEWS } from '../../app/src/portal/settings.ts'

const DOC = readFileSync(new URL('../../../../docs/PORTALS.md', import.meta.url), 'utf8')

describe('docs/PORTALS.md', () => {
  it('its first yaml example parses', () => {
    const yaml = /```yaml\n([\s\S]*?)```/.exec(DOC)?.[1]
    expect(yaml).toBeDefined()
    const c = parsePortalConfig(yaml!, 'river')
    expect(c.settings.centre).toBe('organization/river-commons')
    expect(c.publish?.url).toBe('https://river-portal.pages.dev')
  })

  it('states the defaults and the allowed values the code has', () => {
    expect(DOC).toContain(DEFAULT_CONFIRM)
    expect(DOC).toContain(`\`${PORTAL_VIEWS.join(', ')}\``)
    expect(DOC).toContain(`\`${BOARD_TOGGLES.join(', ')}\``)
    for (const k of KINDS) expect(DOC, k).toContain(`\`${k}\``)
  })

  it('documents what the RC public portal added: its keys, flags, files, record fields and the leak check\'s limits', () => {
    for (const s of ['`copy.description`', '`--preview`', '`profile-table.md`', '`portal.html`', '`org_consent`', '`tool: true`', '`aliases`']) expect(DOC, s).toContain(s)
    // pass_months is read by nothing yet
    expect(DOC).toMatch(/`limits\.pass_months`[^\n]*reserved/i)
    // the organisations' gate needs a review and a yes with its note, and takes the organisation's projects and links with it
    const gate = DOC.split('\n').find(l => l.startsWith('| `gate.organizations`'))!
    for (const w of ['`org_consent: yes`', '`consent_note`', '`last_reviewed`', 'projects']) expect(gate, w).toContain(w)
    // the allow list never clears a handle
    expect(DOC).toMatch(/`allow`[\s\S]*never[^.]*handle/)
  })
})
