// packages/toolkit-framework/scripts/gen-lexicons.mjs — regenerates a folder of lexicons.
// Usage: node scripts/gen-lexicons.mjs [authority]                              edition 1, into lexicons/
//        node scripts/gen-lexicons.mjs <authority> --edition 2 --out <folder>   edition 2, into a folder you name
// Edition 2 takes both from whoever runs it: it has no default name, and it is never written over edition 1.
import { mkdirSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { generateAll } from '../src/lexicon.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { edition: { type: 'string', default: '1' }, out: { type: 'string' } } });
const edition = Number(values.edition);
const home = join(dirname(fileURLToPath(import.meta.url)), '..', 'lexicons');
const dir = values.out ? resolve(values.out) : home;
if (edition === 2 && (!positionals[0] || dir === home)) { console.error('edition 2 needs an authority and --out <folder>, and lexicons/ holds edition 1'); process.exit(2); }
const authority = positionals[0] || 'xyz.regencoordination.kb';
const all = generateAll({ authority, edition });
mkdirSync(dir, { recursive: true });
// in a folder somebody named, only this authority's own files are taken away
for (const f of readdirSync(dir)) if (f.endsWith('.json') && (dir === home || f.startsWith(`${authority}.`))) unlinkSync(join(dir, f));
for (const [nsid, doc] of Object.entries(all)) writeFileSync(join(dir, `${nsid}.json`), JSON.stringify(doc, null, 2) + '\n');
console.log(`wrote ${Object.keys(all).length} lexicons to ${dir} (authority ${authority}, edition ${edition})`);
