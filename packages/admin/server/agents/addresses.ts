// What an agent says of itself, and where it may ask to be answered (0.7.10). Everything here is a stranger's text: only
// named fields are taken, and an address is https, or http on the person's own machine. An installed app's own scheme is
// only ever named by the house itself, in house/agents.yaml: which program answers it on a person's computer, no
// stranger may say.

export const LOOPBACK: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]'])
/** Schemes that are the browser's or the system's own, or that a website can take for itself (`web+`): none is an app's,
 *  and not even the house can name one. */
const NOT_AN_APP = new RegExp(`^(?:${[
  'javascript|vbscript|data|blob|filesystem|file|about|view-source|wss?|jar|resource|wyciwyg|devtools|edge|brave|opera|vivaldi|firefox|microsoft-edge|googlechromes?|chrome.*|.*-extension',
  'web\\+.*|[a-z]|ms-.*|x-apple.*|com\\.apple\\..*|x-(?:man-page|help-action)|itms.*|macappstores?|prefs|app-prefs|shortcuts|applescript|help|hcp|mk|its|shell|res|search|search-ms|intent|android-app|market',
  'tel|sms|mms|mailto|facetime.*|imessage|callto|sips?|webcal|maps|geo|afp|smb|nfs|cifs|s?ftps?|ssh|telnet|vnc|rdp|ldaps?|dict|gopher|news|s?nntp|snews|cid|mid|urn',
].join('|')}):$`)

/** Why `v` cannot be a return address (the words after "the address …"), or null. */
export function returnProblem(v: unknown): string | null {
  if (typeof v !== 'string' || v === '' || v.length > 2000) return 'is not an address'
  let u: URL
  try { u = new URL(v) } catch { return 'is not an address' }
  if (v.includes('#')) return 'has a #'
  if (u.username !== '' || u.password !== '') return 'has a login in it'
  if (/^https?:$/.test(u.protocol) && !/^(?:[a-z0-9._-]+|\[[0-9a-f:.]+\])$/.test(u.hostname)) return 'has a host with a mark in it'
  if (u.protocol === 'https:') return null
  if (u.protocol === 'http:') return LOOPBACK.has(u.hostname) ? null : 'is http:// and not on the person\'s own machine'
  return NOT_AN_APP.test(u.protocol) ? 'has a scheme that is the browser\'s, the system\'s or any website\'s, not one app\'s' : null
}

/** The same for an address an agent gives of itself. */
const strangerProblem = (v: unknown): string | null => typeof v === 'string' && v !== '' && !/^https?:/i.test(v.trim()) ? 'is not https:// or on the person\'s own machine' : returnProblem(v)

/** True when an address is on the person's own machine or an app's own, which only an installed program can be behind. */
const installed = (address: string): boolean => { const u = new URL(address); return u.protocol !== 'https:' && (u.protocol !== 'http:' || LOOPBACK.has(u.hostname)) }

export const RETURNS_MAX = 10
export const STATED_NAME_MAX = 100

/** What the house keeps of an agent. */
export interface AgentFacts {
  client_id?: string; client_name?: string; redirect_uris: string[]; application_type: 'native' | 'web'
  token_endpoint_auth_method: 'none'; grant_types: string[]; response_types: ['code']
}

/** What is taken from an agent's own description (its metadata document, or its registration): named fields only, each
 *  checked, everything else left. An agent that does not say whether it is an installed program is one when any of its
 *  addresses can only be one: the protocol's default is "web", and then no program on a person's machine could sign in.
 *  Or why it is refused. `by` the house: what house/agents.yaml says of one made beforehand. */
export function agentFacts(said: unknown, by: 'itself' | 'the house' = 'itself'): { facts: AgentFacts } | { error: 'invalid_redirect_uri' | 'invalid_client_metadata'; why: string } {
  const no = (why: string, error: 'invalid_redirect_uri' | 'invalid_client_metadata' = 'invalid_client_metadata') => ({ error, why })
  if (said === null || typeof said !== 'object' || Array.isArray(said)) return no('the description is not a JSON object')
  const m = said as Record<string, unknown>
  const uris = m.redirect_uris
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > RETURNS_MAX) return no(`redirect_uris must be a list of 1 to ${RETURNS_MAX} addresses`, 'invalid_redirect_uri')
  for (const u of uris) { const p = (by === 'itself' ? strangerProblem : returnProblem)(u); if (p !== null) return no(`an address in redirect_uris ${p}`, 'invalid_redirect_uri') }
  if (m.token_endpoint_auth_method !== undefined && m.token_endpoint_auth_method !== 'none') return no('only token_endpoint_auth_method "none" is taken')
  if (m.client_secret !== undefined) return no('no client_secret is taken')
  if (m.client_name !== undefined && typeof m.client_name !== 'string') return no('client_name must be text')
  // What else it could do elsewhere is its own matter; here it does this one thing, and is told so in the answer.
  const without = (v: unknown, needs: string): boolean => v !== undefined && !(Array.isArray(v) && v.includes(needs))
  if (without(m.grant_types, 'authorization_code')) return no('grant_types must have authorization_code in it')
  if (without(m.response_types, 'code')) return no('response_types must have code in it')
  if (m.application_type !== undefined && m.application_type !== 'native' && m.application_type !== 'web') return no('application_type must be native or web')
  const redirect_uris = [...new Set(uris as string[])]
  const name = ((m.client_name as string | undefined) ?? '').slice(0, STATED_NAME_MAX)
  return {
    facts: {
      ...(name.trim() === '' ? {} : { client_name: name }), redirect_uris,
      application_type: (m.application_type as 'native' | 'web' | undefined) ?? (redirect_uris.some(installed) ? 'native' : 'web'),
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
    },
  }
}

/** Where the answer goes, as it is kept: a host with its port, or an app's scheme with its colon. */
export function placeOf(redirectUri: string): { shown: string; source: string } {
  const u = new URL(redirectUri)
  return u.protocol === 'https:' || u.protocol === 'http:' ? { shown: u.host, source: u.origin } : { shown: u.protocol, source: u.protocol }
}

/** The same in words, for the consent page and the person's list: a scheme never stands there as a host would. */
export const placeWords = (shown: string): string => shown.endsWith(':') ? `an app on your computer that opens ${shown} addresses` : shown
