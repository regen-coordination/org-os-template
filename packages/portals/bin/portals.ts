#!/usr/bin/env node
/** The portals command (src/cli.ts). In the repository it runs with tsx; the published package runs its built copy. */
import { run } from '../src/cli.ts'

process.exitCode = await run(process.argv.slice(2), { out: line => console.log(line), err: line => console.error(line), cwd: process.cwd(), env: process.env })
