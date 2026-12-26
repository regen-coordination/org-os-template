// The pages a person sees while an agent asks to be let in (0.7.10): the consent page and the ones that say no. The words
// are the house's own and fixed. The instance gives each resource's name and its one sentence; the agent gives a name,
// which is shown cut and as what it says of itself. No script, nothing loaded from anywhere, and never inside a frame.
import { createHash } from 'node:crypto'

const STYLE = `:root{color-scheme:light dark}
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f6f6f3;color:#1c1c1a}
main{max-width:34rem;margin:8vh auto;padding:2rem;background:#fff;border:1px solid #dcdcd4;border-radius:6px}
h1{font-size:1.45rem;line-height:1.25;margin:0 0 1rem}
dl{margin:1.25rem 0;display:grid;grid-template-columns:9.5rem 1fr;gap:.6rem 1rem}
dt{color:#5c5c55}dd{margin:0;overflow-wrap:anywhere}dd p{margin:.15rem 0 0}
.k{color:#5c5c55;font-size:.9rem}
form{display:flex;gap:1rem .75rem;margin-top:1.5rem;flex-wrap:wrap}
button{font:inherit;padding:.6rem 1.1rem;border-radius:4px;border:1px solid #1c1c1a;background:#fff;color:#1c1c1a;cursor:pointer}
button[value=yes]{background:#1c1c1a;color:#fff}
form{animation:late 1s}@keyframes late{from,to{visibility:hidden}}
label{flex-basis:100%;display:flex;gap:.6rem;align-items:flex-start;cursor:pointer}input[type=checkbox]{width:1.25rem;height:1.25rem;margin:.15rem 0 0;flex:none;accent-color:currentcolor}
.again{border-left:3px solid #b3541e;padding-left:.75rem}
button:focus-visible,input:focus-visible{outline:3px solid #2f6fde;outline-offset:2px}
@media(max-width:30rem){main{margin:0;border:0;border-radius:0}dl{grid-template-columns:1fr;gap:.1rem}dd{margin-bottom:.7rem}}
@media(prefers-color-scheme:dark){body{background:#161614;color:#ecece6}main{background:#1f1f1c;border-color:#3a3a35}dt,.k{color:#aaaaa0}
button{background:#1f1f1c;color:#ecece6;border-color:#ecece6}button[value=yes]{background:#ecece6;color:#161614}}`
const STYLE_HASH = `sha256-${createHash('sha256').update(STYLE, 'utf8').digest('base64')}`

/** The headers of these pages. `formTo`: where the form's answer may lead besides this house; a browser holds a form to
 *  it through the redirect that follows. The referrer stays within the house, or the browser would send the house's own
 *  form with no origin to check. */
export function pageHeaders(formTo: string | null = null): Record<string, string> {
  return {
    'Content-Security-Policy': `default-src 'none'; style-src '${STYLE_HASH}'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'${formTo === null ? '' : ` ${formTo}`}`,
    'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-store',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    // Whatever an address has after its #, the page opens at its top: never straight at its buttons.
    'Document-Policy': 'force-load-at-top',
  }
}

export const esc = (s: string): string => s.replace(/[&<>"'`]/g, c => `&#${c.charCodeAt(0)};`)
const STATED_SHOWN = 40
/** Every mark that reads as a double quotation mark, or two single ones that do: the page puts the name between two. */
const DOUBLE_QUOTES = /["\u00ab\u00bb\u201c-\u201f\u02ba\u02dd\u02ee\u02f6\u05f4\u2033\u2034\u2036\u2037\u2057\u275d\u275e\u2760\u276e\u276f\u300c-\u300f\u301d-\u301f\u3003\uff02\u{1f676}-\u{1f678}]|['\u2018-\u201b\u2032\u2035\u02b9\u02bc`\u00b4\uff07]{2,}/gu
/** A stranger's name as it is shown: one line, nothing that hides or turns text around, no mark that could close the
 *  page's own quotation marks, cut short. One with nothing in it to see is none. */
export function statedName(name: string): string {
  const plain = name.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Co}\p{Cn}\u2800]/gu, ' ').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').replace(DOUBLE_QUOTES, '\'').replace(/\s+/g, ' ').trim()
  if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(plain)) return ''
  const letters = [...plain]
  return letters.length > STATED_SHOWN ? `${letters.slice(0, STATED_SHOWN).join('')}…` : plain
}

const page = (title: string, body: string): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`

export interface Asking {
  org: string; person: string
  /** The agent's name as it states it; where its description is kept, when it has one. */
  name: string; describedAt: string | null
  /** The return address's host, and whether that is a program on the person's own machine. */
  place: string; here: boolean
  resource: { name: string; reads: string; address: string }
  /** Where the person ends it again. */
  endAt: string
  action: string; ticket: string
  /** Why the page comes again after a yes that was not taken. */
  again?: string
}

export const NOT_TICKED = 'Nothing was sent: the box was not ticked. Tick it only if you started this.'
export const TOO_SOON = 'Nothing was sent: that answer came sooner than this page can be read. Read it, then answer.'

export function consentPage(a: Asking): string {
  const name = statedName(a.name)
  const place = a.place.startsWith('an app ') ? `A${a.place.slice(1)}` : a.place
  return page(`${a.again ? 'Not answered yet: ' : ''}Let an AI agent read as you?`, `<h1>Let an AI agent read as you?</h1>${a.again ? `<p class="again"><strong>${esc(a.again)}</strong></p>` : ''}
<p>You are signed in to ${esc(a.org)} as ${esc(a.person)}. An agent asks to read here with your Roles.</p>
<dl><dt>The agent</dt><dd>${name === '' ? 'It gives no name.' : `It says it is “${esc(name)}”.`}${a.describedAt === null ? '' : `<p class="k">It describes itself at ${esc(a.describedAt)}.</p>`}</dd>
<dt>Your answer goes to</dt><dd><strong>${esc(place)}</strong>${a.here ? '<p class="k">A program on this computer.</p>' : ''}</dd>
<dt>It will read</dt><dd>${esc(a.resource.name)}<p>${esc(a.resource.reads)}</p><p class="k">${esc(a.resource.address)}</p></dd></dl>
<p>What it reads goes to the company that runs the agent. It can change nothing here.</p>
<p>It reads until you end it, and for a year at most. You see and end your agents at ${esc(a.endAt)}.</p>
<p>Say yes only if you started this yourself, just now, in an agent you use.</p>
<form method="post" action="${esc(a.action)}"><input type="hidden" name="ticket" value="${esc(a.ticket)}"><label><input type="checkbox" name="mine" value="yes" required> I started this myself, just now.</label><button name="answer" value="yes">Let it read</button><button name="answer" value="no" formnovalidate>No</button></form>`)
}

/** A page that says no, and what to do. `detail`: the protocol's own words, for whoever builds the agent. */
export function refusedPage(title: string, sentences: string[], detail?: string): string {
  return page(title, `<h1>${esc(title)}</h1>${sentences.map(s => `<p>${esc(s)}</p>`).join('')}${detail ? `<p class="k">${esc(detail)}</p>` : ''}`)
}

export const NOT_CONNECTED = 'The agent was not connected'
export const START_AGAIN = 'Go back to your agent and start again from there.'

/** The library's own refusals, when there is no agent to send them to. */
export function libraryRefusal(out: { error?: unknown; error_description?: unknown }): string {
  const error = String(out.error ?? ''), more = String(out.error_description ?? '')
  const said = error === 'invalid_client' ? 'This house does not know the agent that sent you here.'
    : error === 'invalid_redirect_uri' ? 'The agent asked for the answer to go to an address it had not given before.'
      : 'The agent\'s request is not one this house can answer.'
  // Starting again from an agent that keeps the id it had would lead back to this page.
  return refusedPage(NOT_CONNECTED, [said, error === 'invalid_client' ? 'Remove this house\'s sign-in in your agent, then add it again.' : START_AGAIN], `${error}${more ? `: ${more}` : ''}`.slice(0, 300))
}
