/** The keeper's list of who asked to be left off, read from its file (org-os-network docs/LEAVE-OFF.md §1a): the one reader for a
 *  Hub's walls and for a build, and the same lists are refused as in the window: what is not a file, is over a megabyte, is not
 *  JSON, or is not a list. Neither its place nor anybody in it is ever said. */
import { readFileSync, statSync } from 'node:fs'
import { leaveOffOf } from '../../../../show-rule/src/leave-off.mjs'
import { PortalConfigError } from '../config.ts'

export interface LeaveOff { dids: string[]; sites: string[]; /** Addresses the keeper looked at: not the one meant. */ checked?: string[] }
/** A list larger than this is not one. */
const LIST_MAX = 1024 * 1024

export function readLeaveOff(file: string): LeaveOff {
  try {
    const st = statSync(file)
    if (st.isFile() && st.size <= LIST_MAX) { const list = JSON.parse(readFileSync(file, 'utf8')) as unknown; if (leaveOffOf(list)) return list as LeaveOff }
  } catch { /* the one sentence below */ }
  throw new PortalConfigError('the leave-off list can’t be read, or is not one: nothing is shown without it')
}
