// NEVER MERGE: browser-loaded.mjs's resolve hook (it runs on the loader's own thread). Every module an import resolves to
// is written to BROWSER_LOG, one URL a line, the hook's own imports excepted (they are made before it is registered).
// With BROWSER_CONDITIONS=1 it resolves as a bundler for the browser does: the 'browser' condition, and NOT 'node', which
// Node itself always adds (react-dom lists 'node' before 'browser', so --conditions=browser alone still picks its Node
// build).
import { appendFileSync } from 'node:fs';
export async function resolve(specifier, context, next) {
  const conditions = process.env.BROWSER_CONDITIONS === '1'
    ? [...new Set([...context.conditions.filter((c) => c !== 'node' && c !== 'node-addons'), 'browser'])]
    : context.conditions;
  const r = await next(specifier, { ...context, conditions });
  appendFileSync(process.env.BROWSER_LOG, `esm ${r.url}\n`);
  return r;
}
