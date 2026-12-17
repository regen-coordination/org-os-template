/** The keeper's leave-off list as a judge: one function from the list a build is given, used with or without an index
 *  (A LEAVE-OFF FAULT, 17 Dec 2026). No file is read here, so a browser takes it too. */
import { leaveOffOf as judge } from './showRule.ts'
import { PortalConfigError } from './errors.ts'
import type { LeaveOff } from './leaveOff.ts'

/** What the list says of an account or an address, by the window's own rule (packages/show-rule/src/leave-off.mjs; docs/LEAVE-OFF.md §1).
 *  A list that is not one is refused rather than read as empty. Where it can't be told, it stops and asks, by the entry's place. */
/** The list's canonical form: each of its three lists without repeats, in code-point order. Two lists that say the same
 *  thing have the same form, whatever their order (0.4.1, the one thing left). */
export function listCanonical(list: LeaveOff): string {
  const one = (xs: readonly string[] | undefined) => [...new Set(xs ?? [])].sort()
  return JSON.stringify({ dids: one(list.dids), sites: one(list.sites), checked: one(list.checked) })
}
/** Which list it is, as the sha256 of its canonical form, by Web Crypto: nothing of what it holds (0.4.1). */
export async function listSha(list: LeaveOff): Promise<string> {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(listCanonical(list)))
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export function leaveOffJudge(list: LeaveOff | undefined) {
  if (list === undefined) return { did: () => false, any: () => false, site: () => false }
  const held = judge(list)
  if (!held) throw new PortalConfigError('the leave-off list must be { dids: [DIDs], sites: [https addresses], checked: [https addresses] }')
  const told = (thing: { sites: readonly unknown[]; dids: readonly unknown[] }): boolean => {
    const answer = held.answer(thing)
    if (answer !== 'ask') return answer === 'off'
    const i = list.sites.findIndex(s => judge({ dids: [], sites: [s], checked: list.checked ?? [] })?.answer(thing) === 'ask')
    throw new PortalConfigError(`the leave-off list: entry ${i + 1} of its sites could mean something this page would show, and it can’t be told. Put the address that is meant in "sites", or the one that is not in "checked". Nothing was built`)
  }
  return { did: (d: unknown) => typeof d === 'string' && told({ dids: [d], sites: [] }), any: told, site: (v: unknown) => told({ dids: [], sites: [v] }) }
}
