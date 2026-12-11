import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { markedOnlyText } from '../../lib/workspace/unreviewed.mjs'

/** Whether this repository's library shows an unreviewed note only when marked (kms.yaml `publish.unreviewed`). */
export function markedOnlyIn(repo: string): boolean {
  let text: string | null = null
  try { text = readFileSync(join(repo, 'kms.yaml'), 'utf8') } catch { text = null }
  return markedOnlyText(text)
}
