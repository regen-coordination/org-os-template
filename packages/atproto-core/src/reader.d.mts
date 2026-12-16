// Types for reader.mjs, for the TypeScript callers (the Hub). The reader itself is plain JavaScript.
export interface ReadInit { method: 'GET'; headers: Record<string, string>; redirect: 'error'; signal: AbortSignal }
export interface ReadAnswer {
  ok: boolean
  status: number
  type?: string
  headers?: { get(name: string): string | null } | null
  text?: () => Promise<string>
  arrayBuffer?: () => Promise<ArrayBuffer>
  body?: unknown
}
export type ReadFetch = (url: string, init: ReadInit) => Promise<ReadAnswer>
export type ReadReason = 'refused' | 'cancelled' | 'not-found' | 'not-public' | 'timeout' | 'unreachable' | 'redirect'
  | 'status' | 'too-big' | 'unreadable' | 'not-json'
export type Read = { json: unknown } | { text: string } | { bytes: Uint8Array; type: string | null } | { problem: string; reason: ReadReason; status?: number }
/** What node:https's `request` is asked with; a test gives its own. */
export type ReadRequest = (options: Record<string, unknown>, cb: (res: unknown) => void) => unknown
export interface ReadOptions {
  /** With none, the reader connects by itself, to the addresses it checked. */
  fetchImpl?: ReadFetch
  request?: ReadRequest
  lookup?: (host: string) => Promise<string[]>
  maxBytes: number
  timeoutMs?: number
  signal?: AbortSignal
  accept?: string
  as?: 'json' | 'text' | 'bytes'
}
export const TIMEOUT_MS: number
export function hostRefusal(host: string): string | null
export function isPublicAddress(address: string): boolean
export function networkLookup(host: string): Promise<string[]>
export function fetchAt(addresses: string[], options?: { request?: ReadRequest }): ReadFetch
export function guardedRead(url: string, options: ReadOptions): Promise<Read>
