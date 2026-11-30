/** Doors of a library that only a person goes through (LD-2026-058: the group's agent is started by a person's click and by nothing
 *  else; and what is published is a person's to publish). Asked of the member by the roster: one that cannot be read makes nobody a
 *  person. */
import type { Context } from 'hono'
import type { KnownActor } from '../actor.ts'
import { HttpError } from '../errors.ts'
import { knownActorOf } from '../request.ts'
import { kindOfMember } from './only-a-person.ts'

export const ONLY_A_PERSON_HERE = 'Only a person does this here. Nothing was done.'

export function personOf(repo: string, c: Context): KnownActor {
  const actor = knownActorOf(c)
  if (actor.kind !== 'person' || kindOfMember(repo, actor.id) !== 'person') throw new HttpError(403, ONLY_A_PERSON_HERE)
  return actor
}
