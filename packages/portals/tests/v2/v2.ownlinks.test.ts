/** On a page in one of the six looks, a library's own titles that lead under the page's own address, to files this build
 *  does not write, are said at the build (0.5.0). Everything here is invented. */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { built, made } from './ownLibrary.ts'

const inLook = (theme: string, more: (d: Record<string, any>) => void = () => {}) => (d: Record<string, any>) => {
  for (const k of ['look', 'subjects', 'opening', 'sentence', 'words', 'leave_off']) delete d[k]
  d.theme = theme
  d.boards = [{ kind: 'collections', heading: 'Its notes', source: { library: { own: true, limit: 20 } } }]
  more(d)
}
const page = async (theme: string, more?: (d: Record<string, any>) => void, kms?: string) => {
  const { repo } = made({ file: inLook(theme, more) })
  if (kms) writeFileSync(join(repo, 'kms.yaml'), `publish: { base_url: "${kms}" }\n`)
  return built({ repo, file: inLook(theme, more) })
}

describe('titles that lead to files this build does not write', () => {
  it('are said once, by count, where they stand under the page\'s own address', async () => {
    const said = (await page('linen', undefined, 'https://tidepool.example')).warnings.filter(w => /does not write/.test(w))
    expect(said).toHaveLength(1); expect(said[0]).toMatch(/5 titles/); expect(said[0]).not.toMatch(/kiln|orchard/i)
  })
  it('and not where they lead elsewhere, or nowhere', async () => {
    for (const at of ['https://library.example', 'https://tidepool.example.org', undefined]) expect((await page('linen', undefined, at)).warnings.join('\n'), String(at)).not.toMatch(/does not write/)
  })
})
