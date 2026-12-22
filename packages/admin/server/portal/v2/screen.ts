/** The Hub's screen for making a portal (spec 2026-11-29 §2, §3): what a person holds on the screen is a small draft, the same
 *  shape the engine reads a file into. Here it is bounded, held to what the screen may change, turned into the file and read
 *  back by the engine, before anything is answered. Nothing here writes: the file goes through the change tray. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { Parser } from 'yaml'
import { LOOK_THEMES, variantsOf } from '@org-os/portals/model'
import { drawWall } from '@org-os/portals/page/draw'
import { blobId } from '../../workspace/files.ts'
import { PORTALS_DIR, PortalConfigError } from '../config.ts'
import { peoplePath, readPeople } from '../people.ts'
import { pageNameProblems } from '../sanitise.ts'
import { starterText } from '@org-os/portals/new'
import { BOARD_KINDS, drawsReadGroups, isWallFile, parseWallConfig, SOURCES_OF, THEMES, type BoardKind, type BoardSpec, type ListItem, type SourceSpec, type WallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from './wall.ts'
import { FIRST, inTheme, wallText } from '@org-os/portals/write'

const NAME = /^[a-z0-9][a-z0-9-]*$/
const bad = (why: string): never => { throw new PortalConfigError(why) }
const same = (a: unknown, b: unknown) => isDeepStrictEqual(a === undefined ? null : JSON.parse(JSON.stringify(a)), b === undefined ? null : JSON.parse(JSON.stringify(b)))
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** The kinds the screen adds: those a group fills in by hand, or from a library. */
export const ADDABLE: readonly BoardKind[] = BOARD_KINDS.filter(k => SOURCES_OF[k].includes('list') || SOURCES_OF[k].includes('library'))
const choicesOf = (theme: string) => ({ themes: THEMES, lookThemes: LOOK_THEMES, variants: Object.fromEntries(BOARD_KINDS.map(k => [k, variantsOf(k, theme)])), kinds: ADDABLE })

/** Whether a file has comments of a person's own (lost on a save); the line this screen writes at the top is not one. */
function hasComments(text: string): boolean {
  const found = (v: unknown): boolean => (Array.isArray(v) ? v.some(found) : v !== null && typeof v === 'object' ? (v as { type?: unknown }).type === 'comment' || Object.values(v).some(found) : false)
  return [...new Parser().parse(text.startsWith(FIRST) ? text.slice(FIRST.length) : text)].some(found)
}

export interface Draft { wall: WallConfig; base: string | null; comments: boolean; membersBoards: number; /** Whether it draws or counts groups that did not ask to be on it. */ readsGroups: boolean; choices: ReturnType<typeof choicesOf> }
const draft = (wall: WallConfig, base: string | null, comments: boolean): Draft => ({ wall, base, comments, membersBoards: wall.boards.filter(b => b.layer === 'member').length, readsGroups: drawsReadGroups(wall), choices: choicesOf(wall.theme) })

/** The portal's file as it is now, read once: the draft and the id a save is based on are of the same bytes. */
function fileOf(repo: string, name: string): { wall: WallConfig; text: string } | null {
  if (!NAME.test(name)) bad(`a portal's name must be lowercase letters, digits and hyphens, not ${JSON.stringify(name)}`)
  const path = join(repo, PORTALS_DIR, `${name}.yaml`)
  if (!existsSync(path)) return null
  const text = readFileSync(path, 'utf8')
  if (!isWallFile(text)) bad(`${PORTALS_DIR}/${name}.yaml is in the first shape, or does not read: the screen opens only portals of boards`)
  return { wall: parseWallConfig(text, name), text }
}
export function openDraft(repo: string, name: string): Draft {
  const f = fileOf(repo, name) ?? bad(`no such portal: ${name}`)
  return draft(f.wall, blobId(f.text), hasComments(f.text))
}
export function newDraft(repo: string, name: string, starter: string): Draft {
  return draft(parseWallConfig(starterText(repo, name, starter).text, name), null, false)
}

// ── a draft from a browser: how much of it there may be, and what of it is the screen's ─────────────────────────────
const MAX = { text: 5000, boards: 40, items: 200, body: 400_000 }
/** A body larger than this is not a portal: refused before it is parsed. */
export const BODY_MAX = MAX.body

/** What a save says against the file it changes (0.4.3, the first lead of cold read 042d): the screen may change the page
 *  where a group asks not to be shown, and lets a light or dark mode go with a theme that is not one of the looks. */
export const SAID = {
  leaveOffRemoved: 'The page where a group asks not to be shown (leave_off) is taken out of the file: a public build or a publish of a page that shows other groups is refused without it.',
  leaveOffChanged: 'The page where a group asks not to be shown (leave_off) is changed from what the file says.',
  modeLeftOut: `The light or dark mode is left out of the file: only the six looks (${LOOK_THEMES.join(', ')}) take one.`,
} as const

function bounded(v: unknown, depth = 0): void {
  if (typeof v === 'string' && v.length > MAX.text) bad(`a text in it is too long (${MAX.text} characters at most)`)
  if (depth > 12) bad('it is nested too much')
  if (Array.isArray(v)) { if (v.length > MAX.items) bad(`a list in it is too long (${MAX.items} at most)`); for (const x of v) bounded(x, depth + 1) }
  else if (v !== null && typeof v === 'object') for (const k of Object.keys(v)) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') bad('it has a key no portal has'); bounded((v as Record<string, unknown>)[k], depth + 1) }
}

/** The parts of a portal that are not the screen's: they are changed in the file, by whoever keeps it. */
const FILE_ONLY: [keyof WallConfig, string][] = [['shape', 'its shape'], ['name', 'its name'], ['file', 'its file'], ['starter', 'its starter'], ['about', 'what it is about'], ['publish', 'where it goes'], ['audience', 'who it is for'], ['shelves', 'its subjects'], ['testAccounts', 'its test accounts'], ['leaveOffWords', 'the words of the line where a group asks not to be shown'],
  // the top keys the screen does not set (0.4.2, cold read 042c S2): a draft that lacks one, or changes it, would write the file without it
  ['mode', 'its light or dark mode'], ['lang', 'its language'], ['listed', 'whether it is listed'], ['beganFrom', 'what it began from'], ['publication', 'its publication record'], ['ownAmounts', 'whether its own amount titles are left out of a public page'], ['workings', 'whether it shows how it is made']]
const KEPT_ON_AN_ITEM = ['image', 'caption', 'date', 'read'] as const

/** What an item has that the screen does not set: a picture, its caption, a day, and (with the day its page was read) its page. */
const kept = (i: ListItem) => ({ ...Object.fromEntries(KEPT_ON_AN_ITEM.filter(k => i[k] !== undefined).map(k => [k, i[k]])), ...(i.read !== undefined ? { href: i.href } : {}) })
const bare = (s: SourceSpec): unknown => { const [k, v] = Object.entries(s)[0]!; if (!isObject(v)) return s; const { limit: _l, notes: _n, ...rest } = v; return { [k]: rest } }

function held(draft: WallConfig, before: WallConfig): void {
  for (const [k, words] of FILE_ONLY) if (!same(draft[k], before[k])) bad(`${words} is changed in the file, not on this screen`)
  if (!same(draft.boards.filter(b => b.layer !== undefined), before.boards.filter(b => b.layer !== undefined))) bad('a members’ board is changed in the file, not on this screen')
  const items = before.boards.flatMap(b => ('list' in b.source ? b.source.list : []))
  const known = items.map(kept).filter(k => Object.keys(k).length > 0)
  const free = [...known]
  for (const b of draft.boards) {
    if (b.layer !== undefined) continue
    if ('list' in b.source) {
      for (const i of b.source.list) {
        const k = kept(i)
        if (Object.keys(k).length === 0) continue
        const at = free.findIndex(x => same(x, k))
        if (at < 0) bad('an item’s picture, its day, or the page that was read is changed in the file, not on this screen')
        free.splice(at, 1)
      }
      continue
    }
    if ('library' in b.source) continue
    if (!before.boards.some(x => x.kind === b.kind && x.layer === undefined && same(bare(x.source), bare(b.source)))) bad(`what a ${b.kind} board reads from is changed in the file, not on this screen`)
  }
}

/** A draft as the engine reads it, and its file: refused in the engine's words, or in the screen's where it is the screen's rule. */
export function checkDraft(repo: string, name: string, given: unknown, opts: { fit?: boolean } = {}): { wall: WallConfig; path: string; text: string; said: string[] } {
  if (!isObject(given)) bad('that is not a portal’s draft')
  const g = given as Record<string, unknown>
  if (Array.isArray(g.boards) && g.boards.length > MAX.boards) bad(`there are too many boards (${MAX.boards} at most)`)
  bounded(g)
  if (!isObject(g.copy) || !Array.isArray(g.boards) || !g.boards.every(b => isObject(b) && isObject(b.source) && Object.keys(b.source).length === 1 && typeof b.kind === 'string' && (!('list' in b.source) || (Array.isArray(b.source.list) && b.source.list.every(isObject))))) bad('that is not a portal’s draft')
  const existing = fileOf(repo, name)
  const before = existing?.wall ?? parseWallConfig(starterText(repo, name, typeof g.starter === 'string' ? g.starter : '').text, name)
  let wall = g as unknown as WallConfig
  held(wall, before)
  if (opts.fit) wall = inTheme(wall, wall.theme)
  // what the save lets go against the file, in a sentence each; a new file has nothing to be said against
  const said: string[] = []
  if (existing && existing.wall.leaveOff !== undefined && wall.leaveOff === undefined) said.push(SAID.leaveOffRemoved)
  else if (existing && existing.wall.leaveOff !== undefined && wall.leaveOff !== existing.wall.leaveOff) said.push(SAID.leaveOffChanged)
  if (before.mode !== undefined && wall.mode === undefined) said.push(SAID.modeLeftOut)
  return { wall, path: `${PORTALS_DIR}/${name}.yaml`, text: wallText(wall), said }
}

/** The page a draft would be, its own members' boards never read: checked for names as a build is, before it is answered. */
export async function drawDraft(repo: string, wall: WallConfig, deps: WallDeps): Promise<{ html: string; said: string[] }> {
  const said: string[] = []
  const model = await buildWall(repo, { ...wall, boards: wall.boards.filter((b: BoardSpec) => b.layer !== 'member') }, { ...deps, audience: 'public', empty: h => said.push(`${h} has nothing to show, and would be left out of the page.`), say: x => said.push(x), amounts: (h, n) => said.push(`${h}: ${n === 1 ? '1 note whose title states' : `${n} notes whose title states`} an amount of money would not be drawn.`) })
  const html = drawWall(model)
  if (pageNameProblems(html, readPeople(repo, peoplePath(repo)), {}).length > 0) bad('the page would name somebody of the people file: take the name out')
  return { html, said }
}
