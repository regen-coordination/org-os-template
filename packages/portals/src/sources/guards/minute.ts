/** The board's minute (Portals 0.4.9; p7D, "FOUR RULINGS" (C), 23 Dec 2026): one module, used by every board that reads
 *  accounts (Writing, News, Photos, Books), so a cure lands once. One deadline over every read of a board (p7D's n3): past it
 *  nothing more is asked; a thing not reached in time (an account, a profile, a gallery) is said once by its place,
 *  never counted (p7D, "THE ROUND'S TWELVE CHOICES RULED", 5), and a board whose minute ended in the middle of a listing
 *  says the time ran out, never that the account holds more (N6). A hard stop (p7C's last pass, F3): each read runs within what is
 *  left of it, stopped by its signal when it runs out, so a board never runs past it by more than the moment a read takes
 *  to stop. A read the minute stopped gives LATE. */

/** The time one board's reads may take, all of them together. */
export const BOARD_READ_MS = 60_000
/** What a read gives when the board's minute ran out before it answered, or before it was asked. */
export const LATE: unique symbol = Symbol('late')
export type Late = typeof LATE
/** How a board says that its minute ran out (0.4.9: one wording, which the profile check's 'late' says too). */
export const LATE_SAID = 'the board\'s time to read ran out'

export interface Minute {
  /** Whether the board's time to read has run out. */
  late(): boolean
  /** A read within what is left of the board's time: its answer, or LATE where the time ran out first (the read is then
   *  stopped by its signal). Past the time it is not asked at all. */
  within<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T | Late>
}

/** A board's minute, from now: `budgetMs` (BOARD_READ_MS unless given), measured by `clock` (Date.now unless given); a
 *  build's own `signal`, where it hands one, stops every read too. */
export function boardMinute(o: { budgetMs?: number | undefined; clock?: (() => number) | undefined; signal?: AbortSignal | undefined } = {}): Minute {
  const clock = o.clock ?? Date.now, started = clock(), budget = o.budgetMs ?? BOARD_READ_MS
  return {
    late: () => clock() - started >= budget,
    async within<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T | Late> {
      const ms = budget - (clock() - started)
      if (ms <= 0) return LATE
      const stop = new AbortController(), signal = o.signal ? AbortSignal.any([o.signal, stop.signal]) : stop.signal
      let timer: ReturnType<typeof setTimeout> | undefined
      const over = new Promise<Late>(r => { timer = setTimeout(() => { stop.abort(); r(LATE) }, ms) })
      try { return await Promise.race([run(signal), over]) } finally { clearTimeout(timer) }
    },
  }
}
