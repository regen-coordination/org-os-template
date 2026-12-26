// Says how many files of the protocol library a house loads (mount.test.ts runs it): a house of its own, started as the
// command line starts one, asked once, and stopped.
import { registerHooks } from 'node:module'
let files = 0
registerHooks({ load: (url, context, next) => { if (url.includes('/node_modules/oidc-provider/')) files++; return next(url, context) } })
const { recordingMailer } = await import('../../server/session/mail.ts'), { readHostedConfig } = await import('../../server/hosted/config.ts'), { startServer } = await import('../../server/serve.ts')
const say = console.log; console.log = () => {}
const repo = process.argv[2]!, read = readHostedConfig(process.env, repo)
if ('refuse' in read) throw new Error(read.refuse)
const running = await startServer({ repo, port: 0, hosted: true, hostedConfig: read.config, mailer: recordingMailer() })
await fetch(`http://127.0.0.1:${running.port}/.well-known/oauth-authorization-server`)
await running.close()
say(JSON.stringify({ files }))
process.exit()
