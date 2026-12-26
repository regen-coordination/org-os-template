import { useEffect, useState } from 'react'
import { Link } from 'wouter'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CONNECTED_AGENTS } from '../../../lib/connected-agents.mjs'
import { PageHead } from '../design/PageHead.tsx'
import { Button } from '../design/Button.tsx'
import { Note } from '../design/Note.tsx'
import { dayText } from '../elements/atoms/FromMark.tsx'
import { useStatus } from '../queries.ts'
import { useSessionRead } from '../session/session.ts'
import { connectedAgents, endAgent } from '../session/connectedAgents.ts'
import NotFound from './NotFound.tsx'

const ABOUT = 'The AI agents you let read as you, with your Roles. Each asked you once, here, and reads until you end it, until it leaves off for 30 days, or for a year at most.'
/** Beside every End, before and after: ending stops the next token, not the one the agent already has. */
const STILL = 'End stops an agent from getting new access. It can still read for up to 15 minutes, until the access it already has runs out.'
const NOBODY = 'You are signed in with an account that belongs to nobody on this organisation’s records, so no agent can read as you.'
const KEY = ['session', 'agents'] as const

/** /connected-agents (0.7.10, Ruling 4): a person's own list of the agents they let in, each with End. Any person the house
 *  knows may open it, with a Role or without. While the instance has no agents' sign-in it is a page that is not there. */
export default function ConnectedAgents() {
  const org = useStatus().data?.org ?? 'org-os'
  const { session, failed } = useSessionRead()
  const person = session?.agents === true && session.signedIn === true && session.via === 'email'
  const qc = useQueryClient()
  const list = useQuery({ queryKey: KEY, queryFn: connectedAgents, enabled: person, retry: false })
  const [ending, setEnding] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const on = session?.agents === true
  useEffect(() => { if (on) document.title = `Connected agents · ${org}` }, [org, on])

  if (!session && !failed) return null // not known yet: a house without it must not flash this page
  if (session && !on) return <NotFound />
  const end = (id: string) => {
    setEnding(id); setError(null)
    endAgent(id).catch((err: unknown) => { setError(err instanceof Error ? err.message : 'It could not be ended.') })
      .then(() => qc.invalidateQueries({ queryKey: KEY })).finally(() => setEnding(null))
  }
  const now = new Date()
  return (
    <div className="account-links">
      <PageHead title="Connected agents" about={person ? ABOUT : undefined} />
      {failed && <Note state="error">Who is signed in here could not be read. Reload the page to try again.</Note>}
      {session && !session.signedIn && <p className="signin-p"><Link href={`/sign-in?next=${CONNECTED_AGENTS}`}>Sign in</Link> to see the agents you let read as you.</p>}
      {session?.signedIn && !person && <Note state="unavailable">{NOBODY}</Note>}
      {person && <>
        {list.isError && <Note state="error">{list.error.message}</Note>}
        {list.data && list.data.length > 0 && (
          <ul className="account-links-list agents-list">
            {list.data.map(a => (
              <li key={a.id}>
                <div>
                  <p className="who-t">{a.name === '' ? 'It gives no name.' : `It says it is “${a.name}”.`}</p>
                  <p className="signin-p">Its answers go to {a.host}. It reads {a.resource}.</p>
                  <p className="signin-p">Let in {dayText(a.since, now)}. Last used {dayText(a.lastUsed, now)}. Ends {dayText(a.ends, now)} at the latest.</p>
                </div>
                <Button small onClick={() => end(a.id)} label={a.name === '' ? `End the agent at ${a.host}` : `End ${a.name}`} {...(ending === a.id ? { busy: 'Ending…' } : {})}>End</Button>
              </li>
            ))}
          </ul>
        )}
        {list.data && list.data.length === 0 && <p className="signin-p">No agent is connected as you.</p>}
        {error && <Note state="error">{error}</Note>}
        {list.data && <p className="signin-p">{STILL}</p>}
      </>}
    </div>
  )
}
