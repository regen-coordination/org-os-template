// NEVER MERGE: loaded with `node --import` before the browser entry is imported. It records every module loaded after it:
// each import's resolved URL (browser-hooks.mjs, a resolve hook) and each require of CommonJS (React's own files are
// CommonJS: Module._load is wrapped), so a Node builtin reached by either way is written down. BROWSER_LOG names the file.
import Module, { isBuiltin, register } from 'node:module';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
register(pathToFileURL(new URL('./browser-hooks.mjs', import.meta.url).pathname).href);
const load = Module._load;
Module._load = function (request, parent, isMain) {
  appendFileSync(process.env.BROWSER_LOG, isBuiltin(request) ? `cjs-builtin ${request}\n` : `cjs ${request} from ${parent?.filename ?? '?'}\n`);
  return load.apply(this, arguments);
};
