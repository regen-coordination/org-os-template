/** A portal config's `commons:` block (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A1): which commons
 *  checkout the Commons view reads, where its site and node are, and the page's own copy (peers, asks, next steps).
 *  Read as strictly as `parsePortalConfig`: an unknown key, a bad value or a bad shape is a `PortalConfigError` that
 *  names the file; nothing falls back to a guess. `root` stays relative: the caller resolves it against the repository
 *  (it may be a symlink to a checkout elsewhere) and hands the result to `readCommons` only. */
import { PortalConfigError } from './config.ts'
import type { CommonsInput } from './commons.ts'
import type { AtprotoStage, CommonsPeer, CommonsStep, PeerState } from '../../app/src/portal/commons.model.ts'

const KEYS = ['name', 'root', 'site', 'koi_health', 'koi_rid', 'atproto_stage', 'site_readers', 'peers', 'asks', 'next']
const STAGES: readonly AtprotoStage[] = ['development', 'production', 'unset']
const STATES: readonly PeerState[] = ['proposed', 'running']

export function parseCommonsBlock(v: unknown, file: string): CommonsInput {
  const bad = (why: string): never => { throw new PortalConfigError(`${file}: ${why}`) }
  const show = (x: unknown) => (typeof x === 'string' ? `"${x}"` : JSON.stringify(x))
  const mapping = (x: unknown, at: string, keys: readonly string[]): Record<string, unknown> => {
    if (x === null || typeof x !== 'object' || Array.isArray(x)) bad(`${at} must be a mapping, not ${show(x)}`)
    for (const k of Object.keys(x as object)) if (!keys.includes(k)) bad(`${at}: unknown key "${k}" (expected ${keys.join(', ')})`)
    return x as Record<string, unknown>
  }
  const text = (x: unknown, at: string): string => {
    if (typeof x !== 'string' || x.trim() === '') bad(`${at} must be a non-empty string, not ${show(x)}`)
    return (x as string).trim()
  }
  const required = (x: unknown, at: string): string => (x === undefined ? bad(`${at} is required`) : text(x, at))
  const https = (x: unknown, at: string): string => {
    const s = text(x, at)
    if (!/^https:\/\/[^\s/]+/.test(s)) bad(`${at} must be an https URL, not ${show(s)}`)
    return s
  }
  const oneOf = <T extends string>(x: unknown, at: string, all: readonly T[]): T => {
    if (typeof x !== 'string' || !all.includes(x as T)) bad(`${at} must be one of ${all.join(', ')}, not ${show(x)}`)
    return x as T
  }
  const items = <T>(x: unknown, at: string, one: (item: unknown, at: string) => T): T[] => {
    if (x === undefined) return []
    if (!Array.isArray(x)) bad(`${at} must be a list, not ${show(x)}`)
    return (x as unknown[]).map((item, i) => one(item, `${at}[${i}]`))
  }
  const peer = (x: unknown, at: string): CommonsPeer => {
    const m = mapping(x, at, ['name', 'line', 'state'])
    return { name: required(m.name, `${at}.name`), line: required(m.line, `${at}.line`), state: oneOf(m.state, `${at}.state`, STATES) }
  }
  const step = (x: unknown, at: string): CommonsStep => {
    const m = mapping(x, at, ['title', 'text', 'label'])
    return { title: required(m.title, `${at}.title`), text: required(m.text, `${at}.text`), ...(m.label !== undefined ? { label: text(m.label, `${at}.label`) } : {}) }
  }

  const m = mapping(v, 'commons', KEYS)
  const root = required(m.root, 'commons.root')
  if (root.startsWith('/') || /^[A-Za-z]:/.test(root) || root.split(/[\\/]/).includes('..')) bad(`commons.root must be a path inside the repository, not ${show(root)}`)
  if (m.site === undefined) bad('commons.site is required')
  const out: CommonsInput = { name: required(m.name, 'commons.name'), root, site: https(m.site, 'commons.site').replace(/\/+$/, '') }
  if (m.koi_health !== undefined) out.koiHealth = https(m.koi_health, 'commons.koi_health')
  if (m.koi_rid !== undefined) {
    const rid = text(m.koi_rid, 'commons.koi_rid')
    if (!rid.startsWith('orn:koi-net.node:')) bad(`commons.koi_rid must be orn:koi-net.node:<name>+<hash>, not ${show(rid)}`)
    out.koiRid = rid
  }
  if (m.atproto_stage !== undefined) out.atprotoStage = oneOf(m.atproto_stage, 'commons.atproto_stage', STAGES)
  if (m.site_readers !== undefined) out.siteReaders = text(m.site_readers, 'commons.site_readers')
  out.peers = items(m.peers, 'commons.peers', peer)
  out.asks = items(m.asks, 'commons.asks', step)
  out.next = items(m.next, 'commons.next', step)
  return out
}
