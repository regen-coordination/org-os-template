// A person's own list of the agents they let in, and End (0.7.10, Ruling 4): what the page at /connected-agents asks. Each
// person sees and ends only their own; another's connection answers as an unknown one does. While the feature is off
// these addresses are not here.
import type { Context, Hono } from 'hono'
import type { PrivateStore } from '../private/store.ts'
import { MEMBERS_ONLY } from '../visibility/gate.ts'
import { placeWords } from './addresses.ts'
import type { AgentSettings } from './config.ts'
import { statedName } from './pages.ts'
import { LONGEST_CONNECTION_S } from './rows.ts'

export interface MineDeps {
  store: PrivateStore
  /** The settings while the feature is on; null when it is off. */
  settings: () => AgentSettings | null
  /** The person the request is signed in as, or null: a Guest, a wallet, nobody. */
  personOf: (c: Context) => string | null
}

export function mountMine(app: Hono, d: MineDeps): void {
  const none = (c: Context) => c.json({ error: 'not found' }, 404)
  const refused = (c: Context) => c.json({ error: MEMBERS_ONLY, code: 'SIGN_IN' }, 401)
  const day = (s: number) => new Date(s * 1000).toISOString()

  app.get('/api/session/agents', async c => {
    const settings = d.settings()
    if (settings === null) return none(c)
    const person = d.personOf(c)
    if (person === null) return refused(c)
    const rows = await d.store.agentRows()
    c.header('Cache-Control', 'no-store')
    return c.json({ agents: rows.connectionsOf(person).map(a => ({
      id: a.id, name: statedName(a.name), host: placeWords(a.host),
      resource: settings.resources.find(r => r.address === a.resource)?.name ?? a.resource, since: day(a.created), lastUsed: day(a.lastUsed ?? a.created),
      ends: day(a.created + LONGEST_CONNECTION_S),
    })) })
  })

  app.delete('/api/session/agents/:id', async c => {
    if (d.settings() === null) return none(c)
    const person = d.personOf(c)
    if (person === null) return refused(c)
    const rows = await d.store.agentRows()
    return await rows.endConnection(c.req.param('id'), 'by the person', person) ? c.body(null, 204) : c.json({ error: 'You have no connected agent like that.' }, 404)
  })
}
