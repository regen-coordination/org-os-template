/** The `calendar` source (spec 2026-11-27 §3.3): a public calendar's address (.ics), read with no credentials at
 *  build time. Only what is coming (from the build's day), soonest first: each event's title, day and https link. */
import type { Admitted, WallItem } from '../model.ts'
import type { AccountGuard, AccountReader } from './account.ts'
import { PortalConfigError } from '../errors.ts'
import { addressSaid } from './feed.ts'
import { admit } from '../membrane.ts'

/** The VEVENTs of an iCalendar text: SUMMARY, DTSTART (a day or a UTC time) and URL; folded lines unfolded. */
export function parseIcs(text: string): { summary?: string; start?: string; url?: string }[] {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)
  const out: { summary?: string; start?: string; url?: string }[] = []
  let ev: Record<string, string> | null = null
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = {}; continue }
    if (line === 'END:VEVENT') { if (ev) out.push({ ...(ev.SUMMARY ? { summary: ev.SUMMARY } : {}), ...(ev.DTSTART ? { start: ev.DTSTART } : {}), ...(ev.URL ? { url: ev.URL } : {}) }); ev = null; continue }
    if (!ev) continue
    const m = /^([A-Z-]+)(;[^:]*)?:(.*)$/.exec(line)
    if (!m) continue
    const [, key, , value] = m
    if (key === 'SUMMARY') ev.SUMMARY = value!.replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ')
    if (key === 'URL') ev.URL = value!
    if (key === 'DTSTART') { const d = /^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2})Z?)?/.exec(value!); if (d) ev.DTSTART = d[4] ? `${d[1]}-${d[2]}-${d[3]}T${d[5]}:${d[6]}:${d[7]}Z` : `${d[1]}-${d[2]}-${d[3]}` }
  }
  return out
}

/** What one calendar may weigh: the bound a dataset's picture has (0.4.1). */
export const CALENDAR_MAX_BYTES = 512 * 1024

/** A public calendar, read through the account reader's guard (0.4.1, item 1): a public https host that resolves only to
 *  public addresses, no redirect, one deadline, at most CALENDAR_MAX_BYTES; never a plain fetch. */
export async function readCalendar(url: string, reader: AccountReader, guard: AccountGuard, now = new Date(), limit = 10): Promise<Admitted<WallItem>[]> {
  // its origin and path, never its query or fragment, which can carry a key (0.6.0, one helper for every address a line prints)
  const bad = (why: string): never => { throw new PortalConfigError(`calendar ${addressSaid(url)}: ${why}`) }
  if (!reader.bytes) return bad('this build reads no calendar')
  const got = await reader.bytes(url, guard, { maxBytes: CALENDAR_MAX_BYTES, ...(guard.signal ? { signal: guard.signal } : {}) })
  if (!('bytes' in got)) return bad(`${got.problem.replace(/^Not read: /, '').replace(/\.$/, '')}; a calendar board reads only a public address`)
  const today = now.toISOString().slice(0, 10)
  return parseIcs(new TextDecoder().decode(got.bytes))
    .filter(e => e.start && e.start.slice(0, 10) >= today)
    .sort((a, b) => a.start!.localeCompare(b.start!))
    .slice(0, limit)
    .map(e => admit('a public calendar', e)).filter((x): x is Admitted<WallItem> => x !== null)
}
