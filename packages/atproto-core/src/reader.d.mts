// Types for reader.mjs, for the TypeScript callers (the Hub). The reader itself is plain JavaScript.
export interface ReadInit { method: 'GET'; headers: Record<string, string>; redirect: 'error'; signal: AbortSignal }
export interface ReadAnswer {
  ok: boolean
  status: number
  type?: string
  headers?: { get(name: string): string | null } | null
  text?: () => Promise<string>
  body?: unknown
}
export type ReadFetch = (url: string, init: ReadInit) => Promise<ReadAnswer>
export type ReadReason = 'refused' | 'cancelled' | 'not-found' | 'not-public' | 'timeout' | 'unreachable' | 'redirect'
  | 'status' | 'too-big' | 'unreadable' | 'not-json'
export type Read = { json: unknown } | { text: string } | { problem: string; reason: ReadReason; status?: number }
export interface ReadOptions {
  fetchImpl?: ReadFetch
  lookup?: (host: string) => Promise<string[]>
  maxBytes: number
  timeoutMs?: number
  signal?: AbortSignal
  accept?: string
  as?: 'json' | 'text'
}
export const TIMEOUT_MS: number
export function hostRefusal(host: string): string | null
export function isPublicAddress(address: string): boolean
export function networkLookup(host: string): Promise<string[]>
export function guardedRead(url: string, options: ReadOptions): Promise<Read>
