// packages/portals/tests/installed.test.ts — the engine's own install (line d, C1): run by `npm test` here, after `npm ci` here.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { drawn } from '../src/installed.ts'

const here = fileURLToPath(new URL('../', import.meta.url))
const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))

test('C1: a file of the engine draws with react, react-dom/server and yaml, from its own folder', () => {
  assert.equal(drawn('title: Seeds'), '<button type="button">Seeds: 0</button>')
})

test('each of the three is the engine’s own copy, not one found further up', () => {
  const find = createRequire(new URL('../src/installed.ts', import.meta.url))
  for (const name of ['react', 'react-dom/server', 'yaml']) assert.ok(realpathSync(find.resolve(name)).startsWith(`${realpathSync(here)}/node_modules/`), name)
})

test('the engine and the Hub have the same version of each locked: what a server draws, a browser takes over', () => {
  const ours = json('../package-lock.json').packages; const hub = new URL('../../admin/package-lock.json', import.meta.url)
  if (!existsSync(hub)) return // the engine on its own, after the move
  const theirs = JSON.parse(readFileSync(hub, 'utf8')).packages
  for (const name of ['react', 'react-dom', 'scheduler', 'yaml']) assert.equal(ours[`node_modules/${name}`].version, theirs[`node_modules/${name}`].version, name)
})

test('react is a peer, never a dev dependency: a production install keeps it, and the Hub’s image needs it', () => {
  const { packages } = json('../package-lock.json')
  for (const name of ['react', 'react-dom', 'scheduler', 'yaml']) assert.equal(packages[`node_modules/${name}`].dev, undefined, name)
})
