// The doors only a person goes through ask two things, and each alone is not enough: the request's actor says it is a
// person, AND the roster says that member is one (an unreadable roster says it of nobody). The doors' own tests sign in
// people the roster agrees with, so they could not tell the two apart; these cases set them apart.
import { describe, it, expect, afterEach } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import type { KnownActor } from '../../../server/actor.ts'
import { HttpError } from '../../../server/errors.ts'
import { personOf } from '../../../server/knowledge/person.ts'
import { withRequest } from '../../../server/request.ts'
import { makeFixtureRepo, removeFixtureRepo, MEMBERS_YAML } from '../../fixtures.ts'

const repos: string[] = []
afterEach(() => { for (const r of repos.splice(0)) removeFixtureRepo(r) })

/** A repository whose roster is `members` (the fixture's, by default), and what personOf answers for `actor` in it. */
async function ask(actor: KnownActor, members: string = MEMBERS_YAML): Promise<number | string> {
  const repo = makeFixtureRepo()
  repos.push(repo)
  writeFileSync(join(repo, 'data', 'members.yaml'), members)
  const app = new Hono()
  // The Hub's own request middleware binds the repository; then the actor is the one the case gives, as a door's
  // request would carry it after sign-in.
  app.use(withRequest({ repo, hosted: false, membership: null }))
  app.use(async (c, next) => { c.set('actor', actor); await next() })
  app.get('/', c => {
    try { return c.text(personOf(repo, c).id) } catch (err) {
      if (err instanceof HttpError) return c.text(String(err.status))
      throw err
    }
  })
  const text = await (await app.request('/')).text()
  return /^\d{3}$/.test(text) ? Number(text) : text
}

const ana = (kind: string): KnownActor => ({ id: 'ana', name: 'Ana Silva', kind }) as KnownActor
const anaAnAgent = MEMBERS_YAML.replace('    name: "Ana Silva" # prefers async comms\n', '    name: "Ana Silva" # prefers async comms\n    kind: "agent"\n')

describe('a door only a person goes through', () => {
  it('lets in a person the roster also holds as a person', async () => {
    expect(await ask(ana('person'))).toBe('ana')
  })

  it('refuses an actor that is no person, even where the roster holds that member as one', async () => {
    expect(await ask(ana('agent'))).toBe(403)
  })

  it('refuses an actor that says it is a person where the roster holds that member as an agent', async () => {
    expect(anaAnAgent).toContain('kind: "agent"')
    expect(await ask(ana('person'), anaAnAgent)).toBe(403)
  })

  it('refuses an actor that says it is a person where the roster cannot be read', async () => {
    expect(await ask(ana('person'), 'members: [this is: not, yaml\n')).toBe(403)
  })
})
