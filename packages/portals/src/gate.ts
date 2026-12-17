/** The one gate where a built page's files are read before any is written (portals 0.4.0, GATE.md part 4, LD-2026-084
 *  point 1). A build makes its whole set of files in memory, path to bytes; the gate reads every file it can decode as
 *  text (UTF-8 with no NUL: not a list of endings, condition A), but the package's own shipped assets proven byte-equal by
 *  sha256, and hands each to the build's page check. One refusal refuses the set, and nothing of it is written: writing
 *  is the caller's, after this resolves (gateWrite.ts on disk; a browser keeps the set). This module reaches nothing of
 *  Node. */

/** A set the gate refused: the message says which file, never what it found there. */
export class GateRefusal extends Error {
  constructor(message: string) { super(message); this.name = 'GateRefusal' }
}

export interface GateOptions {
  /** The build's page check: throws, in a sentence that says the file and never the name, on a text that names somebody
   *  on the list or holds a word that must never show. */
  check: (text: string, file: string) => void
  /** The sha256 of bytes, as hex: Node's or Web Crypto's. */
  sha256: (bytes: Uint8Array) => Promise<string>
  /** The sha256 of each asset the package ships as the build writes it: a file whose bytes hash to one of these is not
   *  read, and a byte more makes it read. */
  shipped?: ReadonlySet<string>
}

const strict = new TextDecoder('utf-8', { fatal: true })
/** A file's text, where it is text: valid UTF-8 with no NUL; else undefined, and the gate does not read it. */
export const textOf = (bytes: Uint8Array): string | undefined => {
  if (bytes.includes(0)) return undefined
  try { return strict.decode(bytes) } catch { return undefined }
}

/** What the gate read of a set: how many files it did not read because they are not text and the package does not ship
 *  them (a picture, a font of the group's, a file in another encoding), so none is outside the check unsaid. */
export interface GateRead { notText: number }

/** The line for what the gate did not read, said by every path that gates: `portals build` and `portals tile`, and in the
 *  Hub its build (the portal script), its publishing (`publish.ts`), the GitHub Pages stage's summary (its dry run too) and
 *  its screen (0.4.1). Nothing when none. */
export const notTextLine = (n: number): string | undefined => n === 0 ? undefined
  : `${n.toLocaleString('en-GB')} ${n === 1 ? 'file' : 'files'} not read by the names check: ${n === 1 ? 'it is' : 'they are'} not text (a picture, or words in another encoding)`

/** A set's paths are written under one fresh folder: a path that is absolute, or has a `..` part, or is empty, is no path
 *  inside the build, and the set is refused before anything of it is read or written (p7D, 17 Dec 2026). */
export function insideTheBuild(files: ReadonlyMap<string, Uint8Array>): void {
  for (const path of files.keys()) {
    const parts = path.split(/[\\/]/)
    if (path === '' || /^[\\/]/.test(path) || /^[A-Za-z]:/.test(path) || parts.includes('..')) throw new GateRefusal(`${JSON.stringify(path)} is not a path inside the build: a set's files are written under its own folder only. Nothing is written`)
  }
}

/** Reads every file of the set; resolves with what it read when none is refused, rejects with a GateRefusal at the first
 *  that is. */
export async function gateSet(files: ReadonlyMap<string, Uint8Array>, o: GateOptions): Promise<GateRead> {
  insideTheBuild(files)
  let notText = 0
  for (const [file, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (o.shipped && o.shipped.size > 0 && o.shipped.has(await o.sha256(bytes))) continue
    const text = textOf(bytes)
    if (text === undefined) { notText++; continue }
    try { o.check(text, file) } catch (e) { throw new GateRefusal(e instanceof Error ? e.message : String(e)) }
  }
  return { notText }
}

/** The same gate, for a Node step that hashes as it goes (the Hub's GitHub Pages stage): every file of the set read, but
 *  the shipped by hash; a GateRefusal at the first refused. */
export function gateSetSync(files: ReadonlyMap<string, Uint8Array>, o: { check: GateOptions['check']; sha256: (bytes: Uint8Array) => string; shipped?: ReadonlySet<string> }): GateRead {
  insideTheBuild(files)
  let notText = 0
  for (const [file, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (o.shipped && o.shipped.size > 0 && o.shipped.has(o.sha256(bytes))) continue
    const text = textOf(bytes)
    if (text === undefined) { notText++; continue }
    try { o.check(text, file) } catch (e) { throw new GateRefusal(e instanceof Error ? e.message : String(e)) }
  }
  return { notText }
}
