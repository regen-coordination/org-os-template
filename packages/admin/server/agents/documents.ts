// An agent known by an address of its own (a client id metadata document): the house reads the document there, once a
// person is signed in and asking, and keeps what it says (0.7.10, Ruling 2). It is read by our code, through the guard
// every read of another host goes through (`guardedJson`: https on its own port, a public host by name and by number, no
// redirect, a limit of time and of size), never by the protocol library. A connection never needs the document again: it
// goes on with what was kept. The document is read again at most once a day, at the next time a person is asked.
import { guardedJson, type GuardDeps } from '../federation/remote.ts'
import { agentFacts } from './addresses.ts'
import { ClientsFull, DAY_S, type AgentRows } from './rows.ts'

export const DOCUMENT_MAX_BYTES = 5 * 1024

/** An agent's id that is an address a document can be at: https, a path, no port, login, query or fragment, and written
 *  the way it is read, so that one document has one id. */
export function isDocumentId(id: string): boolean {
  if (id.length > 500 || !id.startsWith('https://') || /[?#\\\s]/.test(id)) return false
  let u: URL
  try { u = new URL(id) } catch { return false }
  return u.href === id && u.pathname !== '/' && u.port === '' && u.username === '' && u.password === ''
}

/** Has the document `id` names kept and no older than a day. Null, or why not, in words for the person who is asking. */
export async function keepDocument(rows: AgentRows, id: string, deps: GuardDeps): Promise<string | null> {
  const kept = rows.client(id)
  if (kept && kept.readAt > Math.floor(Date.now() / 1000) - DAY_S) return null
  const got = await guardedJson(id, deps, { maxBytes: DOCUMENT_MAX_BYTES, defaultPort: true })
  // One sentence whatever happened: the reason would tell whoever wrote the address what is there.
  if (!('json' in got)) return 'The description this agent gives of itself could not be read.'
  const said = got.json as Record<string, unknown> | null
  if (said === null || typeof said !== 'object' || said.client_id !== id) return 'The description this agent gives of itself is not its own.'
  const read = agentFacts(said)
  if ('error' in read) return `The description this agent gives of itself cannot be used: ${read.why}.`
  try { await rows.putClient(id, 'document', { ...read.facts, client_id: id }) } catch (err) {
    if (err instanceof ClientsFull) return 'This house keeps no more agents for now.'
    throw err
  }
  return null
}
