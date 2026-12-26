// The agents' sign-in in the private store (org-os 0.7.10): connections (a person's yes to one agent), what the protocol
// library keeps (codes, refresh tokens, sign-ins under way), and the agents that made themselves known. The tables are
// made when the feature is first on (`openAgentRows`), beside the store's own and with no change to its schema number: a
// house without the feature has none of them, and an older org-os still opens the file.
//
// No code, token or cookie value is kept: each row is found by the SHA-256 of its value, and the value is taken out of
// what is written beside it. Every write that depends on what it read is one transaction, so two requests, or two
// processes, never both use one code or one refresh token: the second ends the connection.
//
// One exception, for a lost answer: a refresh token just spent, sent again within a minute, is told the successor it
// already has (`spend`). That successor is kept as it is, in this process's memory and nowhere else, for that minute. How
// many renewals in a row needed it is counted in the file, with the successor (`repeats`).
import { createHash, randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'

const TABLES = `
CREATE TABLE IF NOT EXISTS agent_connections (id TEXT NOT NULL PRIMARY KEY, person TEXT NOT NULL, client TEXT NOT NULL, name TEXT NOT NULL,
  host TEXT NOT NULL, resource TEXT NOT NULL, created INTEGER NOT NULL, last_used INTEGER, ended INTEGER, why TEXT) STRICT;
CREATE INDEX IF NOT EXISTS agent_connections_person ON agent_connections (person);
CREATE INDEX IF NOT EXISTS agent_connections_client ON agent_connections (client);
CREATE TABLE IF NOT EXISTS agent_items (model TEXT NOT NULL, id TEXT NOT NULL, connection TEXT, uid TEXT, payload TEXT NOT NULL,
  consumed INTEGER, expires INTEGER NOT NULL, repeats INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (model, id)) STRICT;
CREATE INDEX IF NOT EXISTS agent_items_connection ON agent_items (connection);
CREATE INDEX IF NOT EXISTS agent_items_expires ON agent_items (expires);
CREATE TABLE IF NOT EXISTS agent_clients (id TEXT NOT NULL PRIMARY KEY, way TEXT NOT NULL CHECK (way IN ('document', 'registration')),
  payload TEXT NOT NULL, created INTEGER NOT NULL, read_at INTEGER NOT NULL, used INTEGER) STRICT;
`

export const DAY_S = 86_400
/** A connection its agent has not used for this long is over. */
export const UNUSED_CONNECTION_S = 30 * DAY_S
/** A connection's end, whatever its use: this long after the person's yes. */
export const LONGEST_CONNECTION_S = 365 * DAY_S
/** An agent nobody said yes to is forgotten after a day; one whose last connection ended, a day after that. */
export const UNUSED_CLIENT_S = DAY_S
/** The most connections one person has at a time. */
export const CONNECTIONS_MAX = 25
/** The most agents kept from each of the two open ways. It goes with `REGISTRATIONS` (mount.ts, which says how)
 *  and `TTL.asking`. */
export const CLIENT_CAP = 1000
/** How long after a renewal the token it spent may come again, for an answer that never arrived. */
export const LOST_ANSWER_MS = 60_000
/** How many renewals in a row may each have needed that. An honest agent loses an answer now and then; someone who holds a
 *  copy of its token has to come again after every single one. */
export const REPEATS_IN_A_ROW = 3
/** How long a yes may wait for its agent to come for it, before the row goes. */
const UNCLAIMED_S = 10 * 60

export type ClientWay = 'document' | 'registration'
export type EndWhy = 'by the person' | 'by the agent' | 'the person is no longer on the records' | 'a code was used twice' | 'a refresh token was used twice' | 'a backup was put back' | 'its year is over' | 'by the house'
export interface Connection { id: string; person: string; client: string; name: string; host: string; resource: string; created: number; lastUsed: number | null }
export interface KeptClient { id: string; way: ClientWay; payload: Record<string, unknown>; created: number; readAt: number; used: number | null }

/** Told apart by the adapter, which answers the library in its own words. */
export class ConnectionOver extends Error { constructor(text = 'the connection has ended') { super(text) } }
export class UsedTwice extends Error { constructor() { super('it was already used') } }
export class TooMany extends Error { constructor() { super('the person has as many connections as one may') } }
export class ClientsFull extends Error { constructor() { super('no more agents can register for now') } }

const hash = (value: string) => createHash('sha256').update(`org-os agents:${value}`).digest('hex')
const seconds = () => Math.floor(Date.now() / 1000)
/** A renewal of the last minute, by the hash of the token it spent. `next` is null until its successor is kept. */
interface Renewed { connection: string; at: number; next: string | null; done: Promise<void>; settle: () => void }
/** Whether the request is by the connection's own agent, for its own resource. */
export type SameAsker = (c: { client: string; resource: string }) => boolean
/** Stands in a row for the row's own value, wherever the library repeats it (a sign-in's return address holds its id). */
const SELF = '~self~'
const HELD = new Set(['AuthorizationCode', 'RefreshToken'])

/** A connection's id, and so the `sub` of its tokens: random, never made from the person. */
export const newConnectionId = () => `conn_${randomBytes(18).toString('base64url')}`

const twice = (model: string): EndWhy => model === 'AuthorizationCode' ? 'a code was used twice' : 'a refresh token was used twice'
const END = 'UPDATE agent_connections SET ended = ?, why = ? WHERE id = ? AND ended IS NULL'

/** Ends every connection of a person the Roles table does not hold, inside the caller's transaction (a Roles load). A
 *  store that never had the feature on has no such table, and nothing is done. */
export function endWithoutPerson(db: DatabaseSync): void {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'agent_connections'").get()) return
  const gone = "SELECT id FROM agent_connections WHERE ended IS NULL AND person NOT IN (SELECT person_id FROM roles)"
  db.exec(`DELETE FROM agent_items WHERE connection IN (${gone})`)
  db.prepare(`UPDATE agent_connections SET ended = ?, why = ? WHERE id IN (${gone})`).run(seconds(), 'the person is no longer on the records' satisfies EndWhy)
}

/** What the sweep takes away among connections: one that ended a day ago or longer, one unused for 30 days and a day, one
 *  nobody came for. `?1` is the time. */
const OLD_CONNECTION = `(ifnull(ended <= ?1 - ${DAY_S}, 0) OR ifnull(last_used <= ?1 - ${UNUSED_CONNECTION_S + DAY_S}, 0) OR (last_used IS NULL AND created <= ?1 - ${UNCLAIMED_S}))`
/** The agents the next sweep forgets at `t`, all of them or `id` alone: kept for a day or longer, with no connection left
 *  once the sweep has been. The sweep and `client` both ask here, so an agent is never found and then gone. */
const forgotten = (db: DatabaseSync, t: number, id: string | null = null): string[] => (db.prepare(`SELECT id FROM agent_clients a WHERE (?2 IS NULL OR id = ?2)
  AND created <= ?1 - ${UNUSED_CLIENT_S} AND NOT EXISTS (SELECT 1 FROM agent_connections WHERE client = a.id AND NOT ${OLD_CONNECTION})`).all(t, id) as { id: string }[]).map(r => r.id)

/** Ends every connection there is, or one person's, inside the caller's transaction or on a store file of its own: a backup
 *  being put back (what was ended or used since that copy was made is not in it, so its codes and tokens would open
 *  again), or the house's operator. Nothing under way becomes one afterwards: codes go with their connection, and every
 *  sign-in nobody has said yes to goes too, for one person's as well, since the store does not know whose it is; its person
 *  starts again. How many were running, and how many sign-ins were waiting for an answer; nothing where no agent ever was. */
export function endAll(db: DatabaseSync, why: EndWhy = 'a backup was put back', person?: string): { ended: number; dropped: number } | undefined {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'agent_connections'").get()) return undefined
  const { dropped } = db.prepare("SELECT count(*) AS dropped FROM agent_items WHERE model = 'Interaction' AND connection IS NULL AND expires > ? AND json_extract(payload, '$.result') IS NULL").get(seconds()) as { dropped: number }
  if (person === undefined) {
    db.exec('DELETE FROM agent_items')
    return { ended: Number(db.prepare('UPDATE agent_connections SET ended = ?, why = ? WHERE ended IS NULL').run(seconds(), why).changes), dropped }
  }
  db.prepare("DELETE FROM agent_items WHERE (model = 'Interaction' AND connection IS NULL) OR connection IN (SELECT id FROM agent_connections WHERE person = ?)").run(person)
  return { ended: Number(db.prepare('UPDATE agent_connections SET ended = ?, why = ? WHERE ended IS NULL AND person = ?').run(seconds(), why, person).changes), dropped }
}

/** Made once per store by `PrivateStore.agentRows`: `locked` is the store's write lock. */
export class AgentRows {
  private readonly kept = new Map<string, Renewed>()
  constructor(private readonly db: DatabaseSync, private readonly reader: DatabaseSync, private readonly locked: <T>(fn: () => T) => Promise<T>) {}

  static async open(db: DatabaseSync, reader: DatabaseSync, locked: <T>(fn: () => T) => Promise<T>): Promise<AgentRows> {
    const rows = new AgentRows(db, reader, locked)
    await rows.tx(() => {
      db.exec(TABLES)
      // A store from before the count (a 0.7.10 not yet released): never run without it.
      if (!db.prepare('PRAGMA table_info(agent_items)').all().some(c => c.name === 'repeats')) db.exec('ALTER TABLE agent_items ADD COLUMN repeats INTEGER NOT NULL DEFAULT 0')
    })
    return rows
  }

  private tx<T>(fn: () => T): Promise<T> {
    return this.locked(() => {
      this.db.exec('BEGIN IMMEDIATE')
      try { const out = fn(); this.db.exec('COMMIT'); return out } catch (err) {
        try { this.db.exec('ROLLBACK') } catch { /* the error to tell is fn's */ }
        throw err
      }
    })
  }

  // ── connections ──────────────────────────────────────────────────────────────────────────────

  /** Whether the person has as many connections as one may, those whose agent has not come yet among them. */
  full(person: string, db = this.reader): boolean {
    const t = seconds()
    return (db.prepare(`SELECT count(*) AS n FROM agent_connections WHERE person = ? AND ended IS NULL AND created > ?
      AND (last_used > ? OR (last_used IS NULL AND created > ?))`).get(person, t - LONGEST_CONNECTION_S, t - UNUSED_CONNECTION_S, t - UNCLAIMED_S) as { n: number }).n >= CONNECTIONS_MAX
  }

  /** A person's yes: the connection, before its agent comes for it. Refused for a person no longer on the records, and
   *  (`TooMany`) for one who has as many as one may. `asked`: the sign-in it answers, which must still be kept; the house's
   *  operator may have ended everything since the page was found open. A sign-in has one connection: the same yes sent again
   *  is told the one it made. The connection's id. */
  async addConnection(c: Omit<Connection, 'created' | 'lastUsed'>, asked?: string): Promise<string> {
    return this.tx(() => {
      if (asked !== undefined && !this.waiting(asked, this.db)) throw new ConnectionOver('the sign-in is over')
      const made = asked === undefined ? null : this.answered(asked, this.db)
      if (made !== null) {
        if (!this.db.prepare('SELECT 1 FROM agent_connections WHERE id = ? AND person = ? AND ended IS NULL').get(made, c.person)) throw new ConnectionOver()
        return made
      }
      if (this.full(c.person, this.db)) throw new TooMany()
      if (!this.db.prepare('SELECT 1 FROM roles WHERE person_id = ?').get(c.person)) throw new ConnectionOver('the person is no longer on the records')
      this.db.prepare('INSERT INTO agent_connections (id, person, client, name, host, resource, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(c.id, c.person, c.client, c.name, c.host, c.resource, seconds())
      if (asked !== undefined) this.db.prepare("UPDATE agent_items SET connection = ? WHERE model = 'Interaction' AND id = ?").run(c.id, hash(asked))
      return c.id
    })
  }

  /** Whether the sign-in `uid` is still kept, answered or not. */
  waiting(uid: string, db = this.reader): boolean {
    return db.prepare("SELECT 1 FROM agent_items WHERE model = 'Interaction' AND id = ?").get(hash(uid)) !== undefined
  }

  /** The connection a yes to the sign-in `uid` made; null when nobody said yes to it. */
  answered(uid: string, db = this.reader): string | null {
    return (db.prepare("SELECT connection FROM agent_items WHERE model = 'Interaction' AND id = ?").get(hash(uid)) as { connection: string | null } | undefined)?.connection ?? null
  }

  /** The person's connections in use, the last used first. One nobody came for, or unused for 30 days, is not among them. */
  connectionsOf(person: string): Connection[] {
    const rows = this.reader.prepare(`SELECT id, person, client, name, host, resource, created, last_used FROM agent_connections
      WHERE person = ? AND ended IS NULL AND last_used > ? AND created > ? ORDER BY last_used DESC, id`).all(person, seconds() - UNUSED_CONNECTION_S, seconds() - LONGEST_CONNECTION_S) as
      { id: string; person: string; client: string; name: string; host: string; resource: string; created: number; last_used: number }[]
    return rows.map(({ last_used, ...r }) => ({ ...r, lastUsed: last_used }))
  }

  /** Whether connection `id` is live, and whose. */
  liveConnection(id: string): { person: string } | null {
    return (this.reader.prepare('SELECT person FROM agent_connections WHERE id = ? AND ended IS NULL AND created > ?').get(id, seconds() - LONGEST_CONNECTION_S) as { person: string } | undefined) ?? null
  }

  /** Ends connection `id` (only when it is `person`'s, when given): what was kept for it goes, and nothing more is written
   *  for it. False when there was no such live connection. */
  async endConnection(id: string, why: EndWhy, person?: string): Promise<boolean> {
    return this.tx(() => {
      if (person !== undefined && !this.db.prepare('SELECT 1 FROM agent_connections WHERE id = ? AND person = ?').get(id, person)) return false
      return this.end(id, why)
    })
  }
  async endConnectionsOf(person: string, why: EndWhy): Promise<void> {
    await this.tx(() => {
      for (const { id } of this.db.prepare('SELECT id FROM agent_connections WHERE person = ? AND ended IS NULL').all(person) as { id: string }[]) this.end(id, why)
    })
  }
  /** Inside an open transaction. */
  private end(id: string, why: EndWhy): boolean {
    const n = Number(this.db.prepare(END).run(seconds(), why, id).changes)
    this.db.prepare('DELETE FROM agent_items WHERE connection = ?').run(id)
    for (const [k, r] of this.kept) if (r.connection === id) this.kept.delete(k)
    return n === 1
  }
  /** `end`, for a code or token used twice: the log says it, by the connection's id. */
  private endReused(id: string, model: string): void {
    if (this.end(id, twice(model))) console.error(`org-os admin: agents: connection ${id} ended: ${twice(model)}.`)
  }
  /** What is kept in memory for a connection that is over goes too: a Roles load ends them in the file (`endWithoutPerson`). */
  forgetEnded(): void {
    for (const [k, r] of this.kept) if (this.liveConnection(r.connection) === null) this.kept.delete(k)
  }

  // ── what the library keeps ───────────────────────────────────────────────────────────────────

  async put(model: string, value: string, payload: Record<string, unknown>, ttl: number): Promise<void> {
    await this.tx(() => {
      const t = seconds()
      this.sweep(t) // so a connection whose year is over is ended before anything is written for it
      const { jti: _value, ...rest } = payload
      const connection = model === 'Grant' ? value : HELD.has(model) ? String(payload.grantId ?? '') : model === 'Interaction' ? this.answered(value, this.db) : null
      if (connection !== null) {
        const row = this.db.prepare('SELECT client FROM agent_connections WHERE id = ? AND ended IS NULL').get(connection) as { client: string } | undefined
        if (!row) throw new ConnectionOver()
        if (model === 'RefreshToken') {
          this.db.prepare('UPDATE agent_connections SET last_used = ? WHERE id = ?').run(t, connection)
          this.db.prepare('UPDATE agent_clients SET used = ? WHERE id = ?').run(t, row.client)
        }
      }
      // An answer is written into its sign-in, never in place of one that was dropped meanwhile.
      if (model === 'Interaction' && payload.result !== undefined && !this.waiting(value, this.db)) throw new ConnectionOver('the sign-in is over')
      this.db.prepare('INSERT OR REPLACE INTO agent_items (model, id, connection, uid, payload, consumed, expires) VALUES (?, ?, ?, ?, ?, NULL, ?)')
        .run(model, hash(value), connection, typeof payload.uid === 'string' ? hash(payload.uid) : null, JSON.stringify(rest).replaceAll(value, SELF), t + ttl)
    })
  }

  /** `again`: given for a refresh token at the token address, where one just spent may be asking for a lost answer. */
  async find(model: string, value: string, again?: SameAsker): Promise<Record<string, unknown> | undefined> {
    const r = this.reader.prepare('SELECT connection, payload, consumed, expires FROM agent_items WHERE model = ? AND id = ?').get(model, hash(value)) as
      { connection: string | null; payload: string; consumed: number | null; expires: number } | undefined
    if (!r) return undefined
    if (r.connection !== null && this.liveConnection(r.connection) === null) {
      await this.tx(() => { this.endOld(seconds()) }) // its year is over
      return undefined
    }
    // A code or token that was used and comes again: whoever sends it, one of the two is not the agent the person said yes
    // to. Said here, before the library looks at its age, which would only call a used code old after its minute.
    if (r.consumed !== null) {
      const lost = model === 'RefreshToken' && again !== undefined && await this.successor(value, again) !== null
      if (!lost) {
        if (r.connection) await this.tx(() => { this.endReused(r.connection!, model) })
        return undefined
      }
    }
    return { ...JSON.parse(r.payload.replaceAll(SELF, value)) as Record<string, unknown>, jti: value }
  }

  findByUid(model: string, uid: string): Record<string, unknown> | undefined {
    const r = this.reader.prepare('SELECT payload FROM agent_items WHERE model = ? AND uid = ?').get(model, hash(uid)) as { payload: string } | undefined
    return r ? JSON.parse(r.payload) as Record<string, unknown> : undefined
  }

  /** Marks a code or a refresh token used. Whoever comes second, however close, has used it twice: the connection ends and
   *  `UsedTwice` is thrown, since the library reads no answer from here. */
  async consume(model: string, value: string): Promise<void> {
    const second = await this.tx(() => {
      const id = hash(value)
      if (Number(this.db.prepare('UPDATE agent_items SET consumed = ? WHERE model = ? AND id = ? AND consumed IS NULL').run(seconds(), model, id).changes) === 1) return false
      const r = this.db.prepare('SELECT connection FROM agent_items WHERE model = ? AND id = ?').get(model, id) as { connection: string | null } | undefined
      if (r?.connection) this.endReused(r.connection, model)
      return true
    })
    if (second) throw new UsedTwice()
  }

  /** Spends a refresh token: null for the one request that does, which then keeps its successor (`succeed`) and in any case
   *  says that it is done (`settle`). Another that brings the same token gets that successor while `successor` allows it;
   *  otherwise the connection ends and `UsedTwice` is thrown. */
  async spend(value: string, same: SameAsker): Promise<{ next: string; connection: string } | null> {
    const id = hash(value)
    const first = await this.tx(() => {
      if (Number(this.db.prepare("UPDATE agent_items SET consumed = ? WHERE model = 'RefreshToken' AND id = ? AND consumed IS NULL").run(seconds(), id).changes) !== 1) return false
      const { connection } = this.db.prepare("SELECT connection FROM agent_items WHERE model = 'RefreshToken' AND id = ?").get(id) as { connection: string }
      for (const [k, r] of this.kept) if (r.next === value) this.kept.delete(k) // used now, so never told again
      let settle!: () => void
      const done = new Promise<void>(ok => { settle = ok })
      const mine: Renewed = { connection, at: Date.now(), next: null, done, settle }
      this.kept.set(id, mine)
      setTimeout(() => { if (this.kept.get(id) === mine) this.kept.delete(id) }, LOST_ANSWER_MS).unref()
      return true
    })
    if (first) return null
    const found = await this.successor(value, same, true)
    if (found !== null) { console.error(`org-os admin: agents: connection ${found.connection}: the answer to its last renewal was given again.`); return found }
    await this.tx(() => {
      const r = this.db.prepare("SELECT connection FROM agent_items WHERE model = 'RefreshToken' AND id = ?").get(id) as { connection: string } | undefined
      if (r) this.endReused(r.connection, 'RefreshToken')
    })
    throw new UsedTwice()
  }
  /** The successor of the token `value`, now that it is in the file. */
  succeed(value: string, next: string): void { const r = this.kept.get(hash(value)); if (r) r.next = next }
  /** The renewal that spent `value` is over, well or not: whoever waits for its successor goes on. */
  settle(value: string): void { this.kept.get(hash(value))?.settle() }

  /** The successor of a spent refresh token, for its own agent and resource, within the minute and while nobody has used it;
   *  else null. First of all: the connection is live and its person on the records. Null too when each of the last
   *  `REPEATS_IN_A_ROW` renewals needed a repeat already. `given`: this one is handed out, and counts with its successor,
   *  once however often it is asked for. */
  private async successor(value: string, same: SameAsker, given = false): Promise<{ next: string; connection: string } | null> {
    const kept = this.kept.get(hash(value))
    if (!kept) return null
    await kept.done
    return this.tx(() => {
      const c = this.db.prepare('SELECT client, resource FROM agent_connections WHERE id = ? AND ended IS NULL AND created > ? AND person IN (SELECT person_id FROM roles)').get(kept.connection, seconds() - LONGEST_CONNECTION_S) as
        { client: string; resource: string } | undefined
      if (!c || kept.next === null || !same(c)) return null
      const age = Date.now() - kept.at
      if (age < 0 || age > LOST_ANSWER_MS) return null
      const unused = this.db.prepare("SELECT 1 FROM agent_items WHERE model = 'RefreshToken' AND id = ? AND consumed IS NULL").get(hash(kept.next))
      const before = (this.db.prepare("SELECT repeats FROM agent_items WHERE model = 'RefreshToken' AND id = ?").get(hash(value)) as { repeats: number } | undefined)?.repeats
      if (!unused || before === undefined || before >= REPEATS_IN_A_ROW) return null
      if (given) this.db.prepare("UPDATE agent_items SET repeats = ? WHERE model = 'RefreshToken' AND id = ?").run(before + 1, hash(kept.next))
      return { next: kept.next, connection: kept.connection }
    })
  }

  async drop(model: string, value: string): Promise<void> {
    await this.locked(() => { this.db.prepare('DELETE FROM agent_items WHERE model = ? AND id = ?').run(model, hash(value)) })
  }
  async dropOf(model: string, connection: string): Promise<void> {
    await this.locked(() => { this.db.prepare('DELETE FROM agent_items WHERE model = ? AND connection = ?').run(model, connection) })
  }

  /** What is over goes, inside an open transaction. A connection's row stays a day past its end, so that a used code or
   *  token sent late is still known as one; a sign-in nobody answered has nothing to be known by. */
  private sweep(t: number): void {
    this.endOld(t)
    this.db.prepare("DELETE FROM agent_items WHERE expires <= ? OR ((connection IS NULL OR model = 'Interaction') AND expires <= ?)").run(t - DAY_S, t)
    // A connection's row is there for a day after its end, and so its agent.
    for (const id of forgotten(this.db, t)) this.db.prepare('DELETE FROM agent_clients WHERE id = ?').run(id)
    this.db.prepare(`DELETE FROM agent_connections WHERE ${OLD_CONNECTION}`).run(t)
  }
  /** Ends what was agreed to a year ago, inside an open transaction. */
  private endOld(t: number): void {
    for (const { id } of this.db.prepare('SELECT id FROM agent_connections WHERE ended IS NULL AND created <= ?').all(t - LONGEST_CONNECTION_S) as { id: string }[]) this.end(id, 'its year is over')
  }

  // ── the agents that made themselves known ────────────────────────────────────────────────────

  /** An agent, or null for one not kept, and for one the next sweep would take: the sign-in being stored now would do it. */
  client(id: string): KeptClient | null {
    const r = this.reader.prepare('SELECT id, way, payload, created, read_at, used FROM agent_clients WHERE id = ?').get(id) as
      { id: string; way: ClientWay; payload: string; created: number; read_at: number; used: number | null } | undefined
    if (!r || forgotten(this.reader, seconds(), id).length > 0) return null
    return { id: r.id, way: r.way, payload: JSON.parse(r.payload) as Record<string, unknown>, created: r.created, readAt: r.read_at, used: r.used }
  }

  /** Keeps an agent, or, for a document read again, what it says now. At the cap of its way the oldest one that nobody said
   *  yes to makes room, so a stranger cannot fill the house; when there is none, `ClientsFull`. A stranger who goes on
   *  sending can still keep registration busy, by its limit for the whole house (mount.ts); the other two ways are not
   *  touched by that. */
  async putClient(id: string, way: ClientWay, payload: Record<string, unknown>, cap = CLIENT_CAP): Promise<void> {
    await this.tx(() => {
      const t = seconds()
      this.sweep(t)
      const known = this.db.prepare('SELECT 1 FROM agent_clients WHERE id = ?').get(id)
      if (!known && (this.db.prepare('SELECT count(*) AS n FROM agent_clients WHERE way = ?').get(way) as { n: number }).n >= cap) {
        const gone = this.db.prepare(`DELETE FROM agent_clients WHERE id = (SELECT id FROM agent_clients WHERE way = ? AND used IS NULL
          AND NOT EXISTS (SELECT 1 FROM agent_connections c WHERE c.client = agent_clients.id) ORDER BY created, rowid LIMIT 1)`).run(way)
        if (Number(gone.changes) !== 1) throw new ClientsFull()
      }
      this.db.prepare(`INSERT INTO agent_clients (id, way, payload, created, read_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET payload = excluded.payload, read_at = excluded.read_at`).run(id, way, JSON.stringify(payload), t, t)
    })
  }
}
