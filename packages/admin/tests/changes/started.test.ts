// A Hub that says it has started hears every file changed after that. A change made in its first moment was told to
// nobody (the watchers were not yet watching, or the first reading of the resources already held it), until the file
// changed again or the page was read again.
import { describe, it, expect } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { removeFixtureRepo } from '../fixtures.ts'
import { makeChangeRepo } from './fixtures.ts'
import { startServer } from '../../server/serve.ts'

type Heard = { type: string; registry?: string; ids?: string[] }
const until = async (ok: () => boolean, ms = 6000) => { for (let i = 0; i < ms / 25 && !ok(); i++) await new Promise(r => setTimeout(r, 25)) }

describe('a Hub that has started', () => {
  it('tells an open page of a file changed the moment it said it had started', async () => {
    const repo = makeChangeRepo()
    const server = await startServer({ repo, port: 0 })
    const heard: Heard[] = []
    let ws: WebSocket | undefined
    try {
      // At once: no wait for the Hub to settle, which is what a person may do as the Hub opens.
      const file = join(repo, 'data', 'projects.yaml')
      writeFileSync(file, readFileSync(file, 'utf8').replace('status: "execute"', 'status: "develop"'))
      ws = new WebSocket(`ws://127.0.0.1:${server.port}/api/events`)
      ws.on('message', d => heard.push(JSON.parse(String(d)) as Heard))
      await new Promise((resolve, reject) => { ws!.on('open', resolve); ws!.on('error', reject) })
      const told = () => heard.some(x => x.type === 'resources-changed' && (x.ids ?? []).includes('project:proj-001'))
      await until(told)
      expect(heard.filter(x => x.type === 'resources-changed').flatMap(x => x.ids ?? [])).toContain('project:proj-001')
    } finally {
      ws?.terminate()
      await server.close()
      removeFixtureRepo(repo)
    }
  }, 30_000)
})
