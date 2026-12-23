/** The portal's record, written by the engine (Portals 0.4.6; p7D, 23 Dec 2026, on Luiz's word; LD-2026-077's "the engine
 *  writing the record"). discover.ts makes the site.standard.publication record; this module sends it to the group's own
 *  account, on its own server, after the group signs in with an app password: the calls, the record's key, the line the
 *  portal's file keeps its address in. The command (`portals record <name> --apply`, cli.ts) runs it; nothing else does.
 *  - The password comes from the environment only (ATPROTO_APP_PASSWORD, as @org-os/kms reads it). This module is handed it
 *    and sends it to the account's server once, to sign in; no sentence it makes holds it.
 *  - Every call has a deadline and follows no redirect. The server is the one the account's DID document names, which the
 *    account reader has already found to be a public https address.
 *  No SDK, and no delete: a group deletes its record itself (README.dist, "The portal's record"). */
import { readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { PUBLICATION, type Publication } from './discover.ts'

/** Where the app password is read from: the environment only, never the portal's file. */
export const APP_PASSWORD = 'ATPROTO_APP_PASSWORD'
/** The deadline over one call to the account's server. */
export const CALL_MS = 10_000

const S32 = '234567abcdefghijklmnopqrstuvwxyz'
/** A record key as the type asks: a TID (AT Proto's timestamp identifier), thirteen characters of sortable base32 over 64
 *  bits: the top bit 0, then microseconds since 1970, then a clock id of 10 bits. */
export function tid(micros: bigint, clock: number): string {
  let v = ((micros << 10n) | BigInt(clock & 1023)) & ((1n << 63n) - 1n)
  let out = ''
  for (let i = 0; i < 13; i++) { out = S32[Number(v & 31n)]! + out; v >>= 5n }
  return out
}
/** A TID for now: the clock id is random, so two writers in the same microsecond do not meet. */
export const tidNow = (ms: number = Date.now()): string => tid(BigInt(ms) * 1000n + BigInt(Math.floor(Math.random() * 1000)), Math.floor(Math.random() * 1024))

/** The portal's file with its record's address kept at its end, as `publication:`: the rest of the file, its comments
 *  too, is as it was. */
export const withPublication = (text: string, uri: string): string => `${text}${text.endsWith('\n') ? '' : '\n'}publication: "${uri}"\n`

/** Writes the portal's file with its record's address kept (0.4.6): the one file this module writes, the group's own,
 *  never a built page (the Hub's list of writers names it, tests/portal/v2.writers.test.ts). Written to a file beside it
 *  and moved into place in one rename, so a stop part-way never leaves half a file; and not written at all, answering
 *  'changed', if the file on disk is no longer the text the command read (p7C's read: an edit made meanwhile is kept). */
export function keepPublication(path: string, read: string, next: string): 'kept' | 'changed' {
  if (readFileSync(path, 'utf8') !== read) return 'changed'
  const beside = join(dirname(path), `.${basename(path)}.${process.pid}.${Date.now()}.tmp`)
  // the file beside is taken away when its write or the rename fails (0.4.9, the second read's first should): a write that
  // fails once the file is opened (a full disk, an I/O error) leaves nothing beside the group's file. One that was never
  // made (it was there already) is not this command's to take away.
  try { writeFileSync(beside, next, { flag: 'wx' }); renameSync(beside, path) } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') try { unlinkSync(beside) } catch { /* the first error is the one said */ }
    throw e
  }
  return 'kept'
}

/** Two records the same, whatever order their keys come in. */
export const sameRecord = (a: unknown, b: unknown): boolean => isDeepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)))

/** One account's server, and the session once signed in: its access token, and the refresh token that closes it. */
export interface Server { base: string; fetch: typeof fetch; jwt?: string; refresh?: string }

/** The fields the engine makes of a publication (discover.ts): every other field of a record it updates is kept as read. */
export const ENGINE_FIELDS = ['$type', 'url', 'name', 'description', 'preferences'] as const
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The record an update sends (0.4.6, p7D's F1): the one read, with only the engine's fields replaced: url, name,
 *  description and preferences.showInDiscover. Every other top-level field and every other preference is kept as read,
 *  in its place. The description goes where the file gives none: the engine makes it from the file's headline, and a
 *  description the file no longer gives would say what the group took out. */
export function updated(read: unknown, ours: Publication): Record<string, unknown> {
  const was = isObj(read) ? read : {}
  const out: Record<string, unknown> = { ...was, $type: ours.$type, url: ours.url, name: ours.name, ...(ours.description !== undefined ? { description: ours.description } : {}), preferences: { ...(isObj(was.preferences) ? was.preferences : {}), showInDiscover: ours.preferences.showInDiscover } }
  if (ours.description === undefined) delete out.description
  return out
}
/** Whether the record read already says what the engine makes: judged on the engine's fields alone. */
export const sameAsOurs = (read: unknown, ours: Publication): boolean => isObj(read) && sameRecord(updated(read, ours), read)
/** The fields of a record read that an update keeps as they are, by name: top-level, and each preference but the list's. */
export function keptFields(read: unknown): string[] {
  if (!isObj(read)) return []
  const top = Object.keys(read).filter(k => !(ENGINE_FIELDS as readonly string[]).includes(k))
  const prefs = isObj(read.preferences) ? Object.keys(read.preferences).filter(k => k !== 'showInDiscover').map(k => `preferences.${k}`) : []
  return [...top, ...prefs]
}

/** A failure said plainly: the server by its host, what it answered, never a password nor a token. */
export class RecordFailure extends Error {}
/** A refusal once signed in that comes before any write, so it is said alone: nothing was sent that could have made a
 *  record (0.4.9, the second read: the wrong-account refusal is one sentence that does not contradict itself). */
export class RefusedBeforeWrite extends RecordFailure {}

const hostOf = (s: Server): string => new URL(s.base).host

async function call(s: Server, nsid: string, o: { query?: Record<string, string>; body?: Record<string, unknown>; post?: true }): Promise<{ status: number; json: Record<string, unknown> }> {
  const url = new URL(`${s.base}/xrpc/${nsid}`)
  for (const [k, v] of Object.entries(o.query ?? {})) url.searchParams.set(k, v)
  const headers: Record<string, string> = {}
  if (o.body) headers['content-type'] = 'application/json'
  if (s.jwt) headers.authorization = `Bearer ${s.jwt}`
  let res: Response
  try {
    res = await s.fetch(url.href, { method: o.body || o.post ? 'POST' : 'GET', headers, ...(o.body ? { body: JSON.stringify(o.body) } : {}), redirect: 'error', signal: AbortSignal.timeout(CALL_MS) })
  } catch (e) {
    throw new RecordFailure(`the account's server at ${hostOf(s)} could not be reached (${(e as Error).name === 'TimeoutError' ? `no answer in ${CALL_MS / 1000} seconds` : 'the connection failed'})`)
  }
  const text = await res.text()
  let json: Record<string, unknown> = {}
  try { const v: unknown = text ? JSON.parse(text) : {}; if (typeof v === 'object' && v !== null && !Array.isArray(v)) json = v as Record<string, unknown> } catch { /* not JSON: said by its status */ }
  return { status: res.status, json }
}
const answered = (r: { status: number; json: Record<string, unknown> }): string => `${r.status}${typeof r.json.error === 'string' ? ` (${r.json.error.slice(0, 60)})` : ''}`

/** Signs in with the account and its app password: the account the session is for, and the session kept on `s`. */
export async function signIn(s: Server, identifier: string, password: string): Promise<{ did: string }> {
  const r = await call(s, 'com.atproto.server.createSession', { body: { identifier, password } })
  if (r.status !== 200 || typeof r.json.accessJwt !== 'string' || typeof r.json.did !== 'string') {
    throw new RecordFailure(`signing in to ${hostOf(s)} as ${identifier} failed: the server answered ${answered(r)}. ${APP_PASSWORD} must hold an app password made for this account; nothing was written`)
  }
  s.jwt = r.json.accessJwt
  if (typeof r.json.refreshJwt === 'string') s.refresh = r.json.refreshJwt
  return { did: r.json.did }
}

/** Closes the session (0.4.6, p7D's F2): deleteSession with the refresh token. Answers null when closed, else the one line
 *  that says it was not; neither token is in it. */
export async function signOut(s: Server): Promise<string | null> {
  if (!s.refresh) { s.jwt = undefined; return null }
  const r = await call({ ...s, jwt: s.refresh }, 'com.atproto.server.deleteSession', { post: true }).catch((e: Error) => e)
  s.jwt = undefined; s.refresh = undefined
  if (r instanceof Error) return `the session on ${hostOf(s)} was not closed (${r.message.replace(/^the account's server at [^ ]+ /, '')}); it ends on its own when it expires`
  return r.status === 200 ? null : `the session on ${hostOf(s)} was not closed: the server answered ${answered(r)}; it ends on its own when it expires`
}

/** The portal's record at its key on the account, with the cid it is at, or null where there is none. */
export async function readPublication(s: Server, did: string, rkey: string): Promise<{ value: unknown; cid: string | undefined } | null> {
  const r = await call(s, 'com.atproto.repo.getRecord', { query: { repo: did, collection: PUBLICATION, rkey } })
  if (r.status === 400 && r.json.error === 'RecordNotFound') return null
  if (r.status !== 200 || !('value' in r.json)) throw new RecordFailure(`the record at at://${did}/${PUBLICATION}/${rkey} could not be read from ${hostOf(s)}: the server answered ${answered(r)}`)
  return { value: r.json.value, cid: typeof r.json.cid === 'string' ? r.json.cid : undefined }
}

/** Writes the record at its key: a new one (createRecord), or over the one there (putRecord, swapping the cid read, so a
 *  record changed in between is not written over). Answers the address the server gives. */
export async function writePublication(s: Server, did: string, rkey: string, record: Record<string, unknown>, how: { create: true } | { create: false; swap?: string }): Promise<string> {
  const body = { repo: did, collection: PUBLICATION, rkey, record, validate: false, ...(!how.create && how.swap ? { swapRecord: how.swap } : {}) }
  const r = await call(s, how.create ? 'com.atproto.repo.createRecord' : 'com.atproto.repo.putRecord', { body })
  if (r.status !== 200 || typeof r.json.uri !== 'string') throw new RecordFailure(`the record was not written to ${hostOf(s)}: the server answered ${answered(r)}`)
  return r.json.uri
}
