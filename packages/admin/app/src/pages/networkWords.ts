// The Network page's words (the member's window): pure, so each sentence is tested on its own. A private peer is only
// ever a count here; never its name or DID.
import type { Mark } from '../design/StatusMark.tsx'
import type { DraftWhy, WindowLink } from '../api.ts'
import { READ_ONLY } from '../viewAs/ViewAs.tsx'

/** A link as the page says it: a short label beside its mark, and one line of what it means. The states are the
 *  Federation page's (lib/federation/state.mjs); "peers by files" is a mutual link their atproto records don't show. */
export function linkChip(l: Pick<WindowLink, 'state' | 'atproto' | 'did'>): { label: string; mark: Mark; line: string } {
  const noAccount = l.did === null ? ' Your federation file names no atproto account for them yet.' : ''
  switch (l.state) {
    case 'mutual':
      return l.atproto === 'lists-us'
        ? { label: 'Mutual', mark: 'ok', line: 'Both sides have published the link.' }
        : { label: 'Peers by files', mark: 'open', line: `Both federation files list each other; the link isn't published on atproto yet.${noAccount}` }
    case 'requested': return { label: 'Requested', mark: 'open', line: 'You asked to join. Waiting for their answer.' }
    case 'claimed': return { label: 'Claimed by you', mark: 'needs', line: `Only your side lists it.${noAccount}` }
    case 'left': return { label: 'Left', mark: 'closed', line: 'They no longer list you.' }
    case 'not-an-instance': return { label: 'Not an instance', mark: 'stale', line: 'It is a repository, not an org-os instance.' }
    default:
      return l.did === null
        ? { label: 'No account named', mark: 'aged', line: "Listed in your federation file. Their side hasn't been read here, and your file names no atproto account for them." }
        : { label: 'Not checked yet', mark: 'aged', line: "Their side hasn't been read here yet. Check links on the Federation page." }
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A date (a day, or a datetime read on its UTC day) as "20 Sep 2026"; the text as given when it isn't one. */
export function dayWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`
}

/** A record's own date with what it is: "published 2 Nov 2026" (its createdAt), "reviewed 20 Sep 2026" (last_reviewed). */
export function dateLine(date: { at: string; by: 'created' | 'reviewed' | 'reviewed-ai' } | null): string | null {
  if (!date) return null
  if (date.by === 'reviewed-ai') return `its record says reviewed and drafted with AI, ${dayWords(date.at)}`
  return `${date.by === 'created' ? 'published' : 'reviewed'} ${dayWords(date.at)}`
}

/** Why the drafted profile can't be published from here, in the order they'd have to be fixed; read-only last. */
export function draftReasons(why: readonly DraftWhy[], readOnly: boolean): string[] {
  const out: string[] = []
  if (why.includes('no-did')) out.push('No DID yet: this organisation has no atproto account to publish from.')
  if (why.includes('type-unpublished')) out.push("The profile type isn't published under orgosnetwork.org yet, so a live account would refuse it.")
  if (readOnly) out.push(READ_ONLY)
  return out
}

/** Private peers, counted. */
export function privateLine(n: number): string | null {
  if (!(n > 0)) return null
  return `${n} private ${n === 1 ? 'peer' : 'peers'}: counted, never named.`
}

/** Where the page's network records come from, once, in the head's meta line. */
export function indexLine(index: { rebuiltAt: string | null; records: number }): string {
  const count = `${index.records.toLocaleString('en-US')} ${index.records === 1 ? 'record' : 'records'}`
  return index.rebuiltAt ? `Network index rebuilt ${dayWords(index.rebuiltAt)} · ${count}` : `Network index · ${count}`
}

/** The network profile, as the strip says it. */
export function profileWord(p: 'published' | 'not-published' | 'unknown'): string {
  return p === 'published' ? 'Published' : p === 'not-published' ? 'Not published yet' : 'Not checked yet'
}
