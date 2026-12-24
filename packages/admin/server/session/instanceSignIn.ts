// The instance's sign-in settings (0.7.8). An instance may carry `house/sign-in.yaml` to say which of the ways set up
// here its sign-in card offers, what to do when no mail comes, and the words of the sign-in mail. Nothing of any
// organisation is written into the framework: the words are the instance's, read like `house/bar.yaml` (instanceBar.ts).
// Absent, or not usable, each setting keeps what the Hub does without it.
//
//   offer: [email]                  # of email, atproto, wallet; only what is also set up on the server
//   help:                           # after asking for a link: the next step when no mail comes, the same for everyone
//     text: No mail after a few minutes? Check your spam folder, or write to the stewards.
//     link: { label: Write to the stewards, href: /contact }    # optional, one: a path here, or an http(s) address
//   mail:                           # plain text; the engine writes the link between them, and how long it works
//     subject: Sign in to Example Org
//     before: Hello from Example Org. Here is your link.
//     after: If you did not ask for it, ignore this mail.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

/** Where an instance keeps its sign-in settings, from its root. */
export const INSTANCE_SIGN_IN_FILE = join('house', 'sign-in.yaml')
/** The settings are a handful of lines; a bigger file is a mistake. */
export const INSTANCE_SIGN_IN_MAX_BYTES = 16 * 1024
export const HELP_TEXT_MAX = 400
export const HELP_LABEL_MAX = 60
export const MAIL_SUBJECT_MAX = 120
export const MAIL_LINES_MAX = 1000

/** A way to sign in, in the words `GET /api/session`'s `methods` uses, in its order. */
export const WAYS = ['email', 'atproto', 'wallet'] as const
export type Way = typeof WAYS[number]

export interface SignInHelp { text: string; link?: { label: string; href: string } }
/** The mail's words the instance gives; each one left out keeps the engine's. */
export interface MailWords { subject?: string; before?: string; after?: string }
/** `offer` as the file has it: not said, said in a way that cannot be used (and why), or the ways it names. */
export type OfferSetting = { kind: 'unset' } | { kind: 'wrong'; why: string } | { kind: 'list'; ways: Way[]; unknown: string[] }
export interface InstanceSignIn { offer: OfferSetting; help: SignInHelp | null; mail: MailWords | null }

const NONE: InstanceSignIn = { offer: { kind: 'unset' }, help: null, mail: null }
const broken = (why: string): InstanceSignIn => ({ offer: { kind: 'wrong', why }, help: null, mail: null })

const isMapping = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Control characters, the two line separators that are not `\n`, and the marks that turn text around: none belongs in
 *  a sentence. `LINES` lets a line break and a tab through. */
const CONTROL = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u
const CONTROL_IN_LINES = /[^\P{Cc}\n\t]|[\u2028\u2029\u202A-\u202E\u2066-\u2069]/u

/** One line of plain words, trimmed, at most `max` long; else null. */
const line = (v: unknown, max: number): string | null => {
  const t = typeof v === 'string' ? v.trim() : ''
  return t !== '' && t.length <= max && !CONTROL.test(t) ? t : null
}

/** What a mail program turns into a link, or reads one from: a scheme, `www.`, a host name (so an e-mail address too)
 *  or an IPv4 address. Read with look-alike dots folded and invisible characters out. */
const ADDRESS = /[a-z][a-z0-9+.-]*:\/\/|\b(?:javascript|vbscript|data|mailto|tel):\S|\bwww\.|[\p{L}\p{N}-]\.\p{L}{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b/iu
const carriesAddress = (t: string): boolean => ADDRESS.test(t.normalize('NFKC').replace(/\p{Cf}/gu, ''))

/** A place in this house by a rooted path, or another site by its http(s) address; nothing else is a link. Stricter than
 *  the bar's: this one is drawn on the page where people sign in, so an address that hides its host (`\`, `user@`) is out. */
function linkHref(v: unknown): string | null {
  const t = typeof v === 'string' ? v.trim() : ''
  if (t === '' || t.length > 2000 || /[\s\\]/.test(t) || CONTROL.test(t)) return null
  if (/^\/(?!\/)/.test(t)) return t
  if (!/^https?:\/\//i.test(t)) return null
  try { const u = new URL(t); return u.username === '' && u.password === '' ? t : null } catch { return null }
}

function offerOf(doc: Record<string, unknown>): OfferSetting {
  if (!('offer' in doc)) return { kind: 'unset' }
  const v = doc.offer
  if (v === null || (Array.isArray(v) && v.length === 0)) return { kind: 'wrong', why: 'offer is empty.' }
  if (!Array.isArray(v)) return { kind: 'wrong', why: 'offer is not a list, such as [email].' }
  const known = (w: unknown): w is Way => (WAYS as readonly unknown[]).includes(w)
  return { kind: 'list', ways: WAYS.filter(w => v.includes(w)), unknown: v.filter(w => !known(w)).map(w => typeof w === 'string' ? w : typeof w) }
}

function helpOf(v: unknown): SignInHelp | null {
  if (!isMapping(v)) return null
  const text = line(typeof v.text === 'string' ? v.text.replace(/\s+/g, ' ') : null, HELP_TEXT_MAX)
  if (!text) return null
  const label = isMapping(v.link) ? line(v.link.label, HELP_LABEL_MAX) : null
  const href = isMapping(v.link) ? linkHref(v.link.href) : null
  return { text, ...(label && href ? { link: { label, href } } : {}) }
}

/** The mail's words. A part that breaks a rule (a line break in the subject, a control character, an address, too long)
 *  is not used at all and the engine's own words stand in its place: half a sentence would read worse than none. */
function mailOf(v: unknown): MailWords | null {
  if (!isMapping(v)) return null
  const lines = (part: unknown): string | null => {
    const t = typeof part === 'string' ? part.replace(/\r\n?/g, '\n').trim() : ''
    return t !== '' && t.length <= MAIL_LINES_MAX && !CONTROL_IN_LINES.test(t) && !carriesAddress(t) ? t : null
  }
  const given = line(v.subject, MAIL_SUBJECT_MAX)
  const subject = given && !carriesAddress(given) ? given : null
  const before = lines(v.before), after = lines(v.after)
  if (!subject && !before && !after) return null
  return { ...(subject ? { subject } : {}), ...(before ? { before } : {}), ...(after ? { after } : {}) }
}

/** The instance's settings; none when it carries no file, and none but a wrong `offer` when the file is not one. Read on
 *  every call, so an edit shows on the next load without a restart. Never throws. */
export function readInstanceSignIn(repo: string): InstanceSignIn {
  const file = join(repo, INSTANCE_SIGN_IN_FILE)
  let doc: unknown
  try {
    const st = statSync(file, { throwIfNoEntry: false })
    if (!st) return NONE
    if (!st.isFile()) return broken('it is not a file.')
    if (st.size > INSTANCE_SIGN_IN_MAX_BYTES) return broken(`it is larger than ${INSTANCE_SIGN_IN_MAX_BYTES / 1024} KB.`)
    // `error`: the parser would otherwise print its warnings, once a request.
    doc = parse(readFileSync(file, 'utf8'), { logLevel: 'error' })
  } catch { return broken('it could not be read.') }
  if (doc === null || doc === undefined) return NONE
  if (!isMapping(doc)) return broken('it is not a mapping of settings.')
  return { offer: offerOf(doc), help: helpOf(doc.help), mail: mailOf(doc.mail) }
}

/** The ways set up on this server: what `methods` says, whatever the instance's card offers. */
export function configuredWays(o: { email: boolean; atproto: boolean; wallet: boolean }): Way[] {
  return WAYS.filter(w => o[w])
}

/** What was last said in the log for each instance, so a mistake in its file is said once and not at every request. */
const said = new Map<string, string>()
function say(repo: string, text: string | null): void {
  if (text === (said.get(repo) ?? null)) return
  if (text === null) { said.delete(repo); return }
  said.set(repo, text)
  console.error(`org-os admin: ${INSTANCE_SIGN_IN_FILE}: ${text}`)
}
const quoted = (words: string[]) => words.slice(0, 5).map(w => JSON.stringify(w.slice(0, 40))).join(', ')

/** Which ways are offered here: the one answer, asked by the card (through `GET /api/session`) and by the server before a
 *  sign-in by account, so the two never disagree. The ways `offer` names, of those `configured`; every configured one
 *  when it is not set, or when it would leave nobody a way in (empty, wrong, unreadable, or naming only ways not set
 *  up), which the log then says once. `chosen`: the instance's file decided it. */
export function offeredWays(repo: string, configured: readonly Way[]): { ways: Way[]; chosen: boolean } {
  const { offer } = readInstanceSignIn(repo)
  const all = { ways: [...configured], chosen: false }
  const fallBack = (why: string) => {
    say(repo, `${why} Every way set up here is offered: ${configured.join(', ') || 'none'}.`)
    return all
  }
  if (offer.kind === 'unset') { say(repo, null); return all }
  if (offer.kind === 'wrong') return fallBack(offer.why)
  // An account's session is signed with the emailed link's key (network/signin.ts), so alone it is no way in.
  const usable = configured.filter(w => w !== 'atproto' || configured.includes('email'))
  const ways = usable.filter(w => offer.ways.includes(w))
  if (ways.length === 0) {
    return fallBack(offer.unknown.length > 0 ? `offer names ${quoted(offer.unknown)}, and no way to sign in that is set up here.` : 'offer names no way to sign in that is set up here.')
  }
  say(repo, offer.unknown.length > 0 ? `offer names ${quoted(offer.unknown)}, which is not a way to sign in (${WAYS.join(', ')}). It is left out.` : null)
  return { ways, chosen: true }
}

/** Whether signing in with a Bluesky or Certified account is offered here: `offeredWays`, for the server's refusal. */
export const accountOffered = (repo: string, configured: readonly Way[]): boolean => offeredWays(repo, configured).ways.includes('atproto')

/** The sign-in card's own field in `GET /api/session`: the ways it offers when the instance chose them, and the next step
 *  when no mail comes. Null, so the answer is as it was, when the file sets neither. */
export interface SignInCard { offer?: Way[]; help?: SignInHelp }
export function signInCard(repo: string, configured: readonly Way[]): SignInCard | null {
  const { ways, chosen } = offeredWays(repo, configured)
  const { help } = readInstanceSignIn(repo)
  return chosen || help ? { ...(chosen ? { offer: ways } : {}), ...(help ? { help } : {}) } : null
}
