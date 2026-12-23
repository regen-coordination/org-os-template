/** The self-label check (Portals 0.4.9; p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE", 23 Dec 2026): the fourth shared guard, one
 *  function used by every board that reads records people made (Writing, News, Photos, Books), so a cure lands once.
 *  A record carries a self-label where its `labels` are anything but none or an empty list of them: a board leaves such a
 *  record out, counted, and never reads what the labels say. */
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Whether a record's `labels` carry a self-label: any `labels` but none, or an empty list of them. */
export const labelled = (v: unknown): boolean => v !== undefined && v !== null && !(isObj(v) && Array.isArray(v.values) && v.values.length === 0)
