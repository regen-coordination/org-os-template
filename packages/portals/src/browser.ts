/** The engine's browser entry (0.2.0): what a page in a browser needs to read a portal file, assemble its wall from a
 *  group's account, draw it, and check its titles against a pasted list of names. Nothing reachable from here imports a
 *  Node module or uses a Node global (tests/v2/v2.browser.test.ts walks the graph). A board that reads an org-os folder's
 *  own files is left out of a page built here, and said. The files a page needs that are not code (the stylesheets, the
 *  globe, the fonts with their licences) and the starters are exported by their own paths: `@org-os/portals/assets/…`,
 *  `@org-os/portals/starters/<file>`. */
export { PortalConfigError } from './errors.ts'
export { isWallFile, parseWallConfig, type WallConfig } from './shape.ts'
export { buildWall, buildParts, wouldHoldBack, type HeldBack, type WallDeps, type WallPart, type DiskSources } from './wallCore.ts'
export { drawWall, drawBoard } from './page/draw.ts'
export { WORDS, LANGS, wordsOf, type Words } from './words.ts'
export { peopleOfNames, titleRuleOf, pageProblemsOf, type PeopleFile, type TitleRule } from './nameRules.ts'
export { WRITTEN, starterFileOf, fillStarter } from './starter.ts'
export { browserReader, hostRefusal, type BrowserReaderOptions } from './browserReader.ts'
export { DID_DOC_MAX_BYTES, LIST_MAX_BYTES, PAGE_LIMIT, TIMEOUT_MS, didDocUrl } from './readerOf.ts'
export type { WallModel } from './model.ts'
export { buildInMemory, sha256, type MemoryBuild } from './memory.ts'
// Begin from, in a browser (0.4.3, the website's export ask): the arrangement and a new file's text, no disk
export { ARRANGEMENT_FILE, arrangementAddress, arrangementText, beginFromText, pageOf } from './arrangement.ts'
