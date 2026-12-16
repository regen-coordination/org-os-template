/** Datasets (line e, phase A, 16 Dec 2026): the data a group points to with Matadisco records (`cx.vmx.matadisco`).
 *  Lexicon read at source, github.com/ipfs-fdn/matadisco, `cx.vmx.matadisco.json` and `.mlf`, main 11fad3e2. Its
 *  repository has no licence file: nothing of its code is copied here. A page calls the board "Datasets".
 *
 *  A pure reader: it is handed the records (`readDatasets` is handed the way to list them) and reaches nothing itself;
 *  it fetches no preview. It reads no more records than the limit it is given, and says whether it stopped there, so
 *  "the newest first" is within what was read and a page never claims all. It returns what it read, not what a page may
 *  draw: every item still passes `admit` when it is wired in (phase B), and a preview is fetched at build then, through
 *  the guarded reader, and written into the build as the page's own file.
 *
 *  Read (p7D's ruling, 02:15Z 16 Dec):
 *  - `resource`, an https address only, as `metadata`: the address of the dataset's metadata, not a page for people;
 *  - `publishedAt`, a valid date and time, as `published`: the day the data was published, and the order;
 *  - `tags`, the first twenty, each a string of 1 to 200 characters once trimmed, each once;
 *  - `preview.url`, an https address only, with `preview.mimeType` one of `PREVIEW_TYPES` (never svg); either missing
 *    or wrong and the dataset stays, with no preview.
 *  Left: every other field, which the lexicon lets a producer add (`stac`, `iiif`, `$type` and the like).
 *  Only records that sit in the group's own account: one whose address names another account is not read. Two records
 *  that point to one resource are one dataset, the one published last. */

/** A record as an account's list of records gives it: its address, and the record. */
export type Held = { uri: string; value: Record<string, unknown> }
/** One dataset: its record's address, its metadata's https address, when it was published, its tags and its preview. */
export interface Dataset { uri: string; metadata: string; published: string; tags?: string[]; preview?: { url: string; mimeType: string } }
/** What one read gave: the datasets, the newest published first, and whether it stopped at its limit. */
export interface Datasets { datasets: Dataset[]; stopped: boolean }

export const DATASETS_COLLECTION = 'cx.vmx.matadisco'
/** The kinds of picture a preview may be. */
export const PREVIEW_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/svg+xml'] as const
const TAGS_MAX = 20, TAG_LENGTH_MAX = 200

const HTTPS = /^https:\/\/[^\s/]+(\/\S*)?$/
const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const word = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const https = (v: unknown): string | undefined => { const s = word(v); return s && HTTPS.test(s) ? s : undefined }
const when = (v: unknown): string | undefined => { const s = word(v); return s && ISO.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined }

const limited = (limit: number) => { if (!Number.isInteger(limit) || limit < 1) throw new RangeError(`a read's limit is a whole number above nought, not ${limit}`) }

function tagsOf(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const tags = [...new Set(v.slice(0, TAGS_MAX).map(word).filter((t): t is string => t !== undefined && t.length <= TAG_LENGTH_MAX))]
  return tags.length > 0 ? tags : undefined
}
function previewOf(v: unknown): Dataset['preview'] {
  if (!isObj(v)) return undefined
  const url = https(v.url), mimeType = word(v.mimeType)?.toLowerCase()
  return url && mimeType && (PREVIEW_TYPES as readonly string[]).includes(mimeType) ? { url, mimeType } : undefined
}

/** The datasets in at most `limit` of an account's Matadisco records, the newest published first. `more`: the host said
 *  it holds more than it gave. */
export function datasetsOf(did: string, records: Held[], limit: number, more = false): Datasets {
  limited(limit)
  const prefix = `at://${did}/${DATASETS_COLLECTION}/`, byResource = new Map<string, Dataset>()
  for (const r of records.slice(0, limit)) {
    if (!isObj(r) || typeof r.uri !== 'string' || !r.uri.startsWith(prefix) || r.uri.length === prefix.length || !isObj(r.value)) continue
    const metadata = https(r.value.resource), published = when(r.value.publishedAt)
    if (!metadata || !published) continue
    const tags = tagsOf(r.value.tags), preview = previewOf(r.value.preview)
    const had = byResource.get(metadata)
    if (!had || Date.parse(published) > Date.parse(had.published)) byResource.set(metadata, { uri: r.uri, metadata, published, ...(tags ? { tags } : {}), ...(preview ? { preview } : {}) })
  }
  // by the instant, not the text: two days written with different offsets still go in their order
  const datasets = [...byResource.values()].sort((a, b) => Date.parse(b.published) - Date.parse(a.published) || a.uri.localeCompare(b.uri))
  return { datasets, stopped: more || records.length > limit }
}

/** The datasets of an account, asking the reader it is handed for at most `limit` Matadisco records, once. */
export async function readDatasets(did: string, list: (collection: string, limit: number) => Promise<{ records: Held[]; more: boolean }>, limit: number): Promise<Datasets> {
  limited(limit)
  const page = await list(DATASETS_COLLECTION, limit)
  return datasetsOf(did, page.records, limit, page.more === true)
}
