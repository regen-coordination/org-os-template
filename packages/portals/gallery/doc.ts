/** docs/BOARDS.md, written from the boards library's data and the engine (boards library, step 4): never by hand. A test
 *  holds the file to what this writes. `npm run gallery:doc` writes it. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseWallConfig } from '../src/shape.ts'
import { LOOK_THEMES, VARIANTS_OF, type BoardKind } from '../src/model.ts'
import { WORDS } from '../src/words.ts'
import { libraryOf, readLibrary, starterTextOf, ANY_DID } from './build.ts'

export const BOARDS_DOC = fileURLToPath(new URL('../docs/BOARDS.md', import.meta.url))

const list = (xs: readonly string[]) => xs.map(x => `\`${x}\``).join(', ')

export function boardsDoc(): string {
  const lib = readLibrary(), kinds = libraryOf(lib, [...LOOK_THEMES]), W = WORDS.en
  const out: string[] = [
    '# Boards',
    '',
    '<!-- Written by `npm run gallery:doc` from gallery/boards.yaml and the engine itself. Do not edit by hand: a test holds this file to what that writes. -->',
    '',
    `Every kind of board the portals engine draws (${kinds.length}), in five families by the question a reader brings to a page. Each is drawn,`,
    'in each of its ways and each of the six looks, by the gallery: `npm run gallery -- --out <an empty folder>`, from an invented',
    'world in which no group, person, funder or amount is real.',
    '',
    'A board is **ready** when it draws as said here; **thin** when it draws, but poorly or only one way, and the line under its',
    'name says what; a **stub** when it draws nothing yet, or cannot be built by the portals command yet. A source marked *written*',
    'holds words somebody wrote: a page with such a board is built only with a names list (`--names`).',
    '',
  ]
  for (const f of lib.families) {
    out.push(`## ${f.name}`, '', f.lead, '')
    for (const k of kinds.filter(x => x.family === f.id)) {
      const base = VARIANTS_OF[k.kind as BoardKind], look = k.variants[LOOK_THEMES[0]]!
      out.push(`### ${k.heading} — \`${k.kind}\`${k.mark === 'ready' ? '' : ` · ${k.mark}`}`, '', k.lead, '')
      if (k.markLine) out.push(`> **${k.mark === 'stub' ? 'Stub' : 'Thin'}.** ${k.markLine}`, '')
      out.push(
        `- **Reads:** ${k.reads.map(r => `\`${r.source}\`${r.written ? ' (*written*)' : ''}: ${r.says}`).join('; ')}.`,
        `- **Drawn as:** ${list(base)}${look.join() === base.join() ? '' : `; in the six looks: ${list(look)}`}. The first is the one a file gets when it names none (\`variant:\`).`,
        `- **A page of its own** (\`page: true\`): ${k.page ? 'yes, when it reads more than it draws' : 'no'}.`,
        `- **In the starters:** ${k.starters.length ? list(k.starters) : 'none'}.`,
        ...(k.pairedWith ? [`- **Its pair:** \`${k.pairedWith}\` (${W.headings[k.pairedWith as BoardKind]}): the same board under another heading, for now.`] : []),
        `- **Never shows:** ${k.never.join(' ')}`,
        '',
        '```yaml',
        'boards:',
        k.lines,
        '```',
        '',
      )
    }
  }
  out.push('## The starters', '', 'Which boards each starter writes, in its order. `portals new <name> --starter <starter>` writes one.', '')
  for (const s of lib.starters) {
    const wall = parseWallConfig(starterTextOf(s.starter, s.page, ANY_DID), s.page)
    out.push(`- **${s.name}** (\`${s.starter}\`, in ${wall.theme}): ${wall.boards.map(b => `\`${b.kind}\``).join(', ')}.`)
  }
  out.push('')
  return out.join('\n')
}

// `npm run gallery:doc` runs this file with --write; a test that imports it writes nothing
if (process.argv.includes('--write')) {
  mkdirSync(dirname(BOARDS_DOC), { recursive: true })
  writeFileSync(BOARDS_DOC, boardsDoc())
  console.log(`wrote ${BOARDS_DOC}`)
}
