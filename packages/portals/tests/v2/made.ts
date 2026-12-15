/** The portal tests' folders: made as node makes them and taken away when the file that made them ends. Only what was made here, by its
 *  own path, while it is still the folder that was made: nothing is looked for, and nothing an earlier run left is touched. */
import { lstatSync, mkdtempSync as nodes, rmSync } from 'node:fs'
import { afterAll } from 'vitest'

const all: { path: string; ino: number }[] = []
export function mkdtempSync(prefix: string): string {
  const path = nodes(prefix); all.push({ path, ino: lstatSync(path).ino }); return path
}
/** One that can't be taken away is left: it is no fault of what was tested. */
export function takeAway(): void {
  for (const { path, ino } of all.splice(0)) try { if (lstatSync(path).ino === ino) rmSync(path, { recursive: true, force: true }) } catch { /* gone, or shut */ }
}
afterAll(takeAway)
