/** A build's folder, as the engine writes it (0.4.1): paths from the build's `out` (`site/portal.html`,
 *  `functions/_middleware.js`), each to its bytes. The engine writes nothing to disk itself: a build of a look is made in
 *  memory, and whoever builds writes it out (the Hub, into the fresh folder its gate reads before the one move into
 *  `out`). A builder whose own part is on disk (the Hub's skins) hands in a folder over its disk instead. */
export interface Folder {
  /** A file's bytes, or undefined where there is none. */
  read(path: string): Uint8Array | undefined
  write(path: string, data: string | Uint8Array): void
  /** Takes a file away. */
  remove(path: string): void
  /** Takes an empty folder away (on disk; in memory a folder is only its files' paths). */
  removeDir(path: string): void
  /** Every file's path, from the build's `out`. */
  list(): string[]
}

const utf8 = new TextEncoder(), text = new TextDecoder()
export const asText = (bytes: Uint8Array): string => text.decode(bytes)

/** A folder in memory: its files are the map, in the order they were first written. */
export function memoryFolder(): Folder & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>()
  return {
    files,
    read: path => files.get(path),
    write: (path, data) => { files.set(path, typeof data === 'string' ? utf8.encode(data) : data) },
    remove: path => { files.delete(path) },
    removeDir: () => {},
    list: () => [...files.keys()],
  }
}

/** A file the build must hold, as text: one it does not hold is a fault of the build, said with its path. */
export function readText(folder: Folder, path: string): string {
  const bytes = folder.read(path)
  if (bytes === undefined) throw new Error(`the build holds no ${path}`)
  return asText(bytes)
}
