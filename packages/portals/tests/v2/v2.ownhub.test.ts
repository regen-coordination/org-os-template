/** A page with its own look is made by the command (0.5.0): whatever draws a page another way, the Hub's preview and its
 *  build among them, says so and draws nothing, never the page without its sheet and with what its file holds back. */
import { describe, expect, it } from 'vitest'
import { buildWall } from '@org-os/portals/wall'
import { buildSite } from '@org-os/portals/build'
import { parseWallConfig } from '@org-os/portals/shape'
import { DISK } from '../../src/disk.ts'
import { made } from './ownLibrary.ts'

describe('a page with its own look, asked for elsewhere than the command', () => {
  it('is refused in a sentence that says what to run', async () => {
    const { repo, text } = made(), wall = parseWallConfig(text, 'home')
    const deps = { fetch, reader: {} as never, disk: DISK, names: () => () => true }
    await expect(buildWall(repo, wall, { ...deps, preview: true })).rejects.toThrow(/portals\/home\.yaml has its own stylesheet.*portals build home/)
    await expect(buildSite({ repo, wall, audience: 'public', preview: true, out: `${repo}/out`, ...deps } as never)).rejects.toThrow(/own stylesheet/)
  })
})
