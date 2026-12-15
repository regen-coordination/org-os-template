/** The keeper's list of who asked to be left off, as the Hub's screen keeps it (spec 2026-11-29 §4): in the Hub's own state folder on
 *  this machine, never in the repository. The one named for the Hub (ORG_OS_NETWORK_LEAVE_OFF) wins and is never written here. How many
 *  are on it is said; who is, never: what was asked to be added or taken off is not repeated, in an answer or an error.
 *  Each change is written down beside it first (leave-off-changes.jsonl): when, the member who made it, what was done and how many are
 *  on the list after it; never who. A change that can't be written down is not made. */
import { appendFileSync, chmodSync, lstatSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { leaveOffOf } from '../../../../show-rule/src/leave-off.mjs'
import { HttpError } from '../../errors.ts'
import { readLeaveOff, type LeaveOff } from '@org-os/portals/leaveOff'

export interface ListPlace { /** The Hub's state folder. */ state: string; /** The one named for this Hub, where one is. */ named?: string }
export interface ListSays { where: 'named' | 'here' | 'none'; /** How many are on it; null for one that can't be read. */ count: number | null }
const ours = (p: ListPlace) => join(p.state, 'portals', 'leave-off.json')
/** Whether a list is there. Only what is seen not to be there is none: the file is gone, and the nearest thing above it is a folder that
 *  can be looked at. What can't be (a link to nothing, there or above, as a disk that is not mounted; a closed folder) may hold one, so it
 *  is there, and nobody can read it and nobody is shown: taken for no list, everybody would be. */
function there(file: string): boolean {
  for (let at = file; ; at = dirname(at)) {
    try { lstatSync(at) } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT' && at !== dirname(at)) continue; return true }
    if (at === file) return true
    try { statSync(at); return false } catch { return true }
  }
}
/** The file in force, for everything of this Hub that reads the network (the portals, the window, the shelf; serve.ts hands it to each):
 *  the named one, whatever it holds; else the screen's, once there is one; else none. Asked at each reading. */
export const listFile = (p: ListPlace): string | undefined => p.named ?? (there(ours(p)) ? ours(p) : undefined)

export function listSays(p: ListPlace): ListSays {
  const file = listFile(p)
  if (file === undefined) return { where: 'none', count: null }
  const where = p.named !== undefined ? 'named' as const : 'here' as const
  try { const l = readLeaveOff(file); return { where, count: l.dids.length + (l.sites ?? []).length } } catch { return { where, count: null } }
}
/** Written whole or not at all, and only for the one who runs the Hub to read. */
function write(p: ListPlace, list: LeaveOff, by: string, did: 'start' | 'add' | 'remove' | 'checked'): void {
  const file = ours(p), tmp = `${file}.${process.pid}.new`, book = join(dirname(file), 'leave-off-changes.jsonl')
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const line = { at: new Date().toISOString(), by, did, count: list.dids.length + (list.sites ?? []).length }
  try { appendFileSync(book, `${JSON.stringify(line)}\n`, { mode: 0o600 }) } catch { throw new HttpError(409, 'The change can’t be written down, so it was not made.') }
  writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`, { mode: 0o600 }); chmodSync(tmp, 0o600); renameSync(tmp, file)
}
const mine = (p: ListPlace) => { if (p.named !== undefined) throw new HttpError(409, 'The list is the one named for this Hub (ORG_OS_NETWORK_LEAVE_OFF): it is changed there.') }

export function startList(p: ListPlace, by: string): ListSays {
  mine(p)
  if (listFile(p) !== undefined) throw new HttpError(409, 'There is a list already.')
  write(p, { dids: [], sites: [], checked: [] }, by, 'start')
  return listSays(p)
}
export function changeList(p: ListPlace, body: unknown, by: string): ListSays {
  mine(p)
  const b = body !== null && typeof body === 'object' && !Array.isArray(body) ? Object.entries(body) : []
  if (b.length !== 1 || !['add', 'remove', 'checked'].includes(b[0]![0])) throw new HttpError(400, 'One thing at a time: add, remove or checked.')
  const [what, v] = b[0] as ['add' | 'remove' | 'checked', unknown]
  const isDid = typeof v === 'string' && leaveOffOf({ dids: [v] }) !== null, isSite = typeof v === 'string' && leaveOffOf({ dids: [], sites: [v] }) !== null && !/[\s@]/.test(v)
  if (!(isSite || (isDid && what !== 'checked'))) throw new HttpError(400, what === 'checked' ? 'That is not a whole https address.' : 'That is neither an account (did:…) nor a whole https address.')
  if (listFile(p) === undefined) throw new HttpError(409, 'There is no list yet: start it first.')
  let list: LeaveOff
  try { list = readLeaveOff(ours(p)) } catch { throw new HttpError(409, 'The list can’t be read, so it is not written over.') }
  const key = what === 'checked' ? 'checked' as const : isDid ? 'dids' as const : 'sites' as const, now = list[key] ?? []
  if (what === 'remove' && !now.includes(v as string)) throw new HttpError(404, 'That is not on the list, as it is written there.')
  if (what !== 'remove' && now.includes(v as string)) return listSays(p)
  write(p, { ...list, [key]: what === 'remove' ? now.filter(x => x !== v) : [...now, v as string] }, by, what)
  return listSays(p)
}
