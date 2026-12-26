// A second server process on the same private store, for the race tests (race.test.ts forks it). Its repository is its own.
import { recordingMailer } from '../../server/session/mail.ts'
import { readHostedConfig } from '../../server/hosted/config.ts'
import { startServer } from '../../server/serve.ts'
console.log = () => {}
const repo = process.argv[2]!, read = readHostedConfig(process.env, repo)
if ('refuse' in read) throw new Error(read.refuse)
const running = await startServer({ repo, port: 0, hosted: true, hostedConfig: read.config, mailer: recordingMailer() })
process.on('disconnect', () => { void running.close().finally(() => process.exit()) })
process.send!(running.port)
