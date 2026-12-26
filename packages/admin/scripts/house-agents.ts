// The agents people let in, from the command line (0.7.10, Ruling 10): for a house that finds something wrong and must not
// wait for each person to end their own.
//
//   npm run -s house:agents -- end --all              ends every agent's connection
//   npm run -s house:agents -- end --person <id>      ends one person's, by their id in the Roles
//
// The house may be running: from that moment no agent gets a new token, and the token one already has runs out within 15
// minutes. Sign-ins nobody has answered yet are dropped, whoever's they are. Nothing else is touched, and each person may let
// their agent in again. It says counts and never a name. The
// store is the one the server opens, as `house:roles` finds it; the repository is --repo <path>, else the folder npm was
// run from.
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { STORE_FILE } from '../server/private/paths.ts'
import { openPrivateStore } from '../server/private/store.ts'
import { storeDir } from './house-roles.ts'

export interface Io { repo: string; out: (text: string) => void; err: (text: string) => void; env?: Record<string, string | undefined> }

const USAGE = 'Use: npm run -s house:agents -- end --all, or npm run -s house:agents -- end --person <id>.'

export async function main(argv: string[], io: Io): Promise<number> {
  const all = argv.length === 2 && argv[0] === 'end' && argv[1] === '--all'
  const person = argv.length === 3 && argv[0] === 'end' && argv[1] === '--person' && argv[2]!.trim() !== '' ? argv[2]! : undefined
  if (!all && person === undefined) { io.err(USAGE); return 1 }
  const repo = resolve(io.repo)
  try {
    const dir = storeDir(repo, io.env ?? process.env)
    if (typeof dir !== 'string') { io.err(dir.refuse); return 1 }
    if (!existsSync(join(dir, STORE_FILE))) { io.err('There is no private store here, so nothing was ended.'); return 1 }
    const store = await openPrivateStore(repo, { dir })
    try {
      if (person !== undefined && store.person(person) === null) { io.err('The Roles have nobody by that id, so nothing was ended.'); return 1 }
      const done = await store.endAgents(person)
      if (done === undefined) { io.out('No agent was ever connected here.'); return 0 }
      const { ended: n, dropped } = done
      io.out([n === 0 ? 'No agent was connected.'
        : `${n} ${n === 1 ? 'agent\'s connection was' : 'agents\' connections were'} ended. An agent can still read for up to 15 minutes, until the access it already has runs out.`,
      dropped === 0 ? 'No sign-in was waiting for an answer.' : dropped === 1 ? '1 sign-in that nobody had answered yet was dropped. That person starts again from their agent.'
        : `${dropped} sign-ins that nobody had answered yet were dropped. Those people start again from their agent.`].join('\n'))
    } finally { store.close() }
    return 0
  } catch (err) {
    io.err(err instanceof Error ? err.message : String(err))
    return 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--repo')
  const repo = at >= 0 && args[at + 1] ? args.splice(at, 2)[1]! : process.env.INIT_CWD ?? process.cwd()
  process.exitCode = await main(args, { repo, out: t => console.log(t), err: t => console.error(t) })
}
