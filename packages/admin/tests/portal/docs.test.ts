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
})
