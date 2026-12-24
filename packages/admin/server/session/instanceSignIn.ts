// The instance's sign-in settings (0.7.8). An instance may carry `house/sign-in.yaml` to say which of the ways set up
// here its sign-in card offers, what to do when no mail comes, and the words of the sign-in mail. Nothing of any
// organisation is written into the framework: the words are the instance's, read like `house/bar.yaml` (instanceBar.ts).
// Absent, or not usable, each setting keeps what the Hub does without it, and the server's log names what is not used and
// the rule it broke, never its words.
//
//   offer: [email]                  # of email, atproto, wallet; only what is also set up on the server
//   help:                           # after asking for a link: the next step when no mail comes, the same for everyone
//     text: No mail after a few minutes? Look in your spam folder first. Still nothing?
//     link: { label: Write to the stewards, href: /contact }    # optional, one: a path here, or an http(s) address
//   mail:                           # plain text; the engine writes the link between them, and how long it works
//     subject: Sign in to Example Org
//     before: Hello from Example Org. Here is your link.
//     after: If you did not ask for it, ignore this mail.
import { lstatSync, readFileSync, statSync } from 'node:fs'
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
/** `offer` as the instance has it: no file at all; a file that does not say it; said in a way that cannot be used (and
 *  why); or the ways it names. */
export type OfferSetting = { kind: 'none' } | { kind: 'unset' } | { kind: 'wrong'; why: string } | { kind: 'list'; ways: Way[]; unknown: string[] }
export interface InstanceSignIn { offer: OfferSetting; help: SignInHelp | null; mail: MailWords | null }

/** What the log may say of the file, each on its own line. */
type Part = 'offer' | 'settings' | 'help' | 'help.text' | 'help.link' | 'mail' | 'mail.subject' | 'mail.before' | 'mail.after'
/** Every part but `offer`, whose line depends on what is set up on the server (`offeredWays`). */
const NOTED: readonly Part[] = ['settings', 'help', 'help.text', 'help.link', 'mail', 'mail.subject', 'mail.before', 'mail.after']
type Notes = Partial<Record<Part, string>>
type Read = InstanceSignIn & { notes: Notes }

const nothing = (offer: OfferSetting): Read => ({ offer, help: null, mail: null, notes: {} })
const broken = (why: string): Read => nothing({ kind: 'wrong', why: `${why}, so none of it is used.` })

const isMapping = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Words as they may be used, or the rule they broke. */
type Checked = { ok: string } | { why: string }
const okOf = (c: Checked): string | null => 'ok' in c ? c.ok : null

/** Control characters, the two line separators that are not `\n`, and the marks that turn text around: none belongs in
 *  a sentence. `CONTROL_IN_LINES` lets a line break and a tab through. */
const CONTROL = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u
const CONTROL_IN_LINES = /[^\P{Cc}\n\t]|[\u2028\u2029\u202A-\u202E\u2066-\u2069]/u

/** Plain words, trimmed, at most `max` characters; on one line unless `lines`. */
function words(v: unknown, max: number, lines = false): Checked {
  if (v === null || v === undefined) return { why: 'it is empty.' }
  if (typeof v !== 'string') return { why: 'it is not text.' }
  const t = v.replace(/\r\n?/g, '\n').trim()
  if (t === '') return { why: 'it is empty.' }
  if (t.length > max) return { why: `it is longer than ${max} characters.` }
  if (!lines && t.includes('\n')) return { why: 'it has a line break.' }
  return (lines ? CONTROL_IN_LINES : CONTROL).test(t) ? { why: 'it has a control character or a mark that turns text around.' } : { ok: t }
}

/** What is taken for an address or a link in the mail, since a mail program may make one of it: `scheme://`; one of the
 *  schemes named here with something straight after its colon; `www.`; a host name, or anything written like one (a
 *  letter, digit or hyphen, a full stop, two letters or more, no space), so `someone@example.org`, `p.ej.` and
 *  `it.Thanks` too; and four numbers with full stops between. Strict on purpose: a dropped part is said in the log.
 *  NOT caught: a phone number, and a name at a host with no full stop (`user@localhost`). */
const ADDRESS = /[a-z][a-z0-9+.-]*:\/\/|\b(?:javascript|vbscript|data|file|mailto|tel|sms|callto|skype|xmpp):\S|\bwww\.|[\p{L}\p{M}\p{N}-]\.[\p{L}\p{M}]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b/iu
/** Read with the other full stops made one (`\u3002`, `\uFF61`, and by NFKC the fullwidth one) and invisible characters out. */
const likeAddress = (t: string): boolean => ADDRESS.test(t.normalize('NFKC').replace(/[\u3002\uFF61]/g, '.').replace(/\p{Cf}/gu, ''))
const mailWords = (v: unknown, max: number, lines = false): Checked => {
  const c = words(v, max, lines)
  return 'ok' in c && likeAddress(c.ok) ? { why: 'it has something written like an address or a link.' } : c
}

/** A place in this house by a rooted path, or another site by its http(s) address; nothing else is a link. Stricter than
 *  the bar's: this one is drawn on the page where people sign in, so an address that hides its host (`\`, `user@`) is out. */
function linkHref(v: unknown): string | null {
  const t = typeof v === 'string' ? v.trim() : ''
  if (t === '' || t.length > 2000 || /[\s\\]/.test(t) || CONTROL.test(t)) return null
  if (/^\/(?!\/)/.test(t)) return t
  if (!/^https?:\/\//i.test(t)) return null
  try { const u = new URL(t); return u.username === '' && u.password === '' ? t : null } catch { return null }
}

/** The file's own words as the log may repeat them (a key, a way): quoted, cut short, on one line, the first five. */
const quoted = (list: string[]): string => list.slice(0, 5).map(w => JSON.stringify(w.slice(0, 40).replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '?'))).join(', ')
  + (list.length > 5 ? `, and ${list.length - 5} more` : '')

function offerOf(doc: Record<string, unknown>): OfferSetting {
  if (!('offer' in doc)) return { kind: 'unset' }
  const v = doc.offer
  if (v === null || (Array.isArray(v) && v.length === 0)) return { kind: 'wrong', why: 'offer is empty.' }
  if (!Array.isArray(v)) return { kind: 'wrong', why: 'offer is not a list, such as [email].' }
  const known = (w: unknown): w is Way => (WAYS as readonly unknown[]).includes(w)
  return { kind: 'list', ways: WAYS.filter(w => v.includes(w)), unknown: v.filter(w => !known(w)).map(w => typeof w === 'string' ? w : typeof w) }
}

const unused = (part: Part, why: string) => `${part} is not used: ${why}`
const HUBS_WORDS = " The Hub's own words stand in its place."

function helpOf(v: unknown, notes: Notes): SignInHelp | null {
  if (!isMapping(v)) { notes.help = unused('help', 'it is not a mapping with a text.'); return null }
  const text = words(typeof v.text === 'string' ? v.text.replace(/\s+/g, ' ') : v.text, HELP_TEXT_MAX)
  if ('why' in text) notes['help.text'] = unused('help.text', text.why) + HUBS_WORDS
  let link: SignInHelp['link']
  if ('link' in v) {
    const label = isMapping(v.link) ? words(v.link.label, HELP_LABEL_MAX) : null
    const href = isMapping(v.link) ? linkHref(v.link.href) : null
    if (label === null) notes['help.link'] = unused('help.link', 'it is not one mapping with a label and an href.')
    else if ('why' in label) notes['help.link'] = unused('help.link', label.why.replace(/^it /, 'its label '))
    else if (href === null) notes['help.link'] = unused('help.link', 'its href is neither a path on this Hub nor an http(s) address.')
    else link = { label: label.ok, href }
  }
  return 'ok' in text ? { text: text.ok, ...(link ? { link } : {}) } : null
}

/** The mail's words. A part that breaks a rule is not used at all and the engine's own words stand in its place: half a
 *  sentence would read worse than none. */
function mailOf(v: unknown, notes: Notes): MailWords | null {
  if (!isMapping(v)) { notes.mail = unused('mail', 'it is not a mapping with a subject, a before or an after.'); return null }
  const part = (name: 'subject' | 'before' | 'after', max: number, lines: boolean): string | null => {
    if (!(name in v)) return null
    const c = mailWords(v[name], max, lines)
    if ('why' in c) notes[`mail.${name}`] = unused(`mail.${name}`, c.why) + HUBS_WORDS
    return okOf(c)
  }
  const subject = part('subject', MAIL_SUBJECT_MAX, false), before = part('before', MAIL_LINES_MAX, true), after = part('after', MAIL_LINES_MAX, true)
  if (!subject && !before && !after) return null
  return { ...(subject ? { subject } : {}), ...(before ? { before } : {}), ...(after ? { after } : {}) }
}

/** The keys that name no setting, `help`'s and `mail`'s as `help.<key>`. */
function strangers(doc: Record<string, unknown>): string[] {
  const of = (v: unknown, known: string[], under = '') => isMapping(v) ? Object.keys(v).filter(k => !known.includes(k)).map(k => `${under}${k}`) : []
  return [...of(doc, ['offer', 'help', 'mail']), ...of(doc.help, ['text', 'link'], 'help.'), ...of(doc.mail, ['subject', 'before', 'after'], 'mail.')]
}

/** The file as it is now. Only no file at all is `none`: one that is there in name (a link to nothing, a `house` that is
 *  not a folder) was meant to say something. */
function readFile(repo: string): Read {
  const file = join(repo, INSTANCE_SIGN_IN_FILE), house = join(repo, 'house')
  const missing = { throwIfNoEntry: false } as const
  let doc: unknown
  try {
    if (!lstatSync(house, missing)) return nothing({ kind: 'none' })
    if (!statSync(house, missing)?.isDirectory()) return broken('house is not a folder')
    if (!lstatSync(file, missing)) return nothing({ kind: 'none' })
    const st = statSync(file, missing)
    if (!st) return broken('it is a link to a file that is not there')
    if (!st.isFile()) return broken('it is not a file')
    if (st.size > INSTANCE_SIGN_IN_MAX_BYTES) return broken(`it is larger than ${INSTANCE_SIGN_IN_MAX_BYTES / 1024} KB`)
    // `error`: the parser would otherwise print its warnings, once a request.
    doc = parse(readFileSync(file, 'utf8'), { logLevel: 'error' })
  } catch { return broken('it could not be read') }
  if (doc === null || doc === undefined) return nothing({ kind: 'unset' })
  if (!isMapping(doc)) return broken('it is not a mapping of settings')
  const notes: Notes = {}
  const unknown = strangers(doc)
  if (unknown.length > 0) notes.settings = `no such setting, so ignored: ${quoted(unknown)}. The settings are offer, help (text, link) and mail (subject, before, after).`
  return { offer: offerOf(doc), help: 'help' in doc ? helpOf(doc.help, notes) : null, mail: 'mail' in doc ? mailOf(doc.mail, notes) : null, notes }
}

/** What was last said in the log of each part of each instance's file, so a mistake is said once and not at every
 *  request, and again when it is mended and comes back. */
const said = new Map<string, Notes>()
function say(repo: string, part: Part, text: string | undefined): void {
  const last = said.get(repo) ?? {}
  if (text === last[part]) return
  said.set(repo, { ...last, [part]: text })
  if (text !== undefined) console.error(`org-os admin: ${INSTANCE_SIGN_IN_FILE}: ${text}`)
}

/** The instance's settings; none when it carries no file, or one that is not usable. Read on every call, so an edit shows
 *  on the next load without a restart. What is not used is said in the log. Never throws. */
export function readInstanceSignIn(repo: string): InstanceSignIn {
  const { notes, ...settings } = readFile(repo)
  for (const part of NOTED) say(repo, part, notes[part])
  return settings
}

/** The ways set up on this server: what `methods` says, whatever the instance's card offers. */
export function configuredWays(o: { email: boolean; atproto: boolean; wallet: boolean }): Way[] {
  return WAYS.filter(w => o[w])
}

/** Which ways are offered here: the one answer, asked by the card (through `GET /api/session`) and by the server before a
 *  sign-in by account, so the two never disagree. The ways `offer` names, of those `configured`; every configured one
 *  when it is not set, or when it would leave nobody a way in (empty, wrong, unreadable, or naming only ways not set
 *  up). Whenever there is a file and it leaves every way open, the log says so once: a refusal the instance meant to have
 *  may be off. `chosen`: the instance's file decided it. `settings`: the file as already read, for an answer that also
 *  uses its other parts. */
export function offeredWays(repo: string, configured: readonly Way[], settings: InstanceSignIn = readInstanceSignIn(repo)): { ways: Way[]; chosen: boolean } {
  const { offer } = settings
  const all = { ways: [...configured], chosen: false }
  const open = (why: string) => {
    say(repo, 'offer', `${why} Every way set up here is offered: ${configured.join(', ') || 'none'}.`)
    return all
  }
  if (offer.kind === 'none') { say(repo, 'offer', undefined); return all }
  if (offer.kind === 'unset') return open('it sets no offer.')
  if (offer.kind === 'wrong') return open(offer.why)
  // An account's session is signed with the emailed link's key (network/signin.ts), so alone it is no way in.
  const usable = configured.filter(w => w !== 'atproto' || configured.includes('email'))
  const ways = usable.filter(w => offer.ways.includes(w))
  if (ways.length === 0) {
    return open(offer.unknown.length > 0 ? `offer names ${quoted(offer.unknown)}, and no way to sign in that is set up here.` : 'offer names no way to sign in that is set up here.')
  }
  say(repo, 'offer', offer.unknown.length > 0 ? `offer names ${quoted(offer.unknown)}, which is not a way to sign in (${WAYS.join(', ')}). It is left out.` : undefined)
  return { ways, chosen: true }
}

/** Whether signing in with a Bluesky or Certified account is offered here: `offeredWays`, for the server's refusal. */
export const accountOffered = (repo: string, configured: readonly Way[]): boolean => offeredWays(repo, configured).ways.includes('atproto')

/** The sign-in card's own field in `GET /api/session`: the ways it offers when the instance chose them, and the next step
 *  when no mail comes. Null, so the answer is as it was, when the file sets neither. From one reading of the file, so one
 *  answer never mixes two versions of it. */
export interface SignInCard { offer?: Way[]; help?: SignInHelp }
export function signInCard(repo: string, configured: readonly Way[]): SignInCard | null {
  const settings = readInstanceSignIn(repo)
  const { ways, chosen } = offeredWays(repo, configured, settings)
  const { help } = settings
  return chosen || help ? { ...(chosen ? { offer: ways } : {}), ...(help ? { help } : {}) } : null
}
