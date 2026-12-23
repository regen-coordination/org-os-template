// packages/portals/src/css.ts — a sheet with its comments taken out (0.4.5). It imports nothing, so the package build
// (scripts/build-dist.mjs) takes it from the built package and writes the package's own sheets through it: a page and the
// published package ship the engine's sheets alike, with no comment; the source keeps its design notes.

/** A sheet with its comments taken out (0.4.5, item c): the engine's sheets keep their design notes for whoever works on
 *  them, and neither a page nor the published package ships them. A comment runs from slash-star to the next
 *  star-slash, or to the end; inside a quoted string neither is one. A line that held only a comment goes, and so does the space a comment leaves at a line's end. */
export function withoutComments(css: string): string {
  // a quoted string (kept whole, to its closing quote or the line's end) or a comment (taken out), whichever comes first
  return css.replace(/("(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?)|\/\*[\s\S]*?(?:\*\/|$)/g, (_m, quoted: string | undefined) => quoted ?? '')
    .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '')
}
