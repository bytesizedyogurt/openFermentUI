// The sentences a new edition of a table moves: every line of every plant's chain that says a changed cell, or a figure worked
// out from one. scripts/atlas-chain.py lists the cells it changed; run this after it, with the same cache folder:
// pnpm atlas:changed [cache folder]. The words round a number are a person's, so each line named here is read again by one.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Figure } from '../src/atlas/chain/work';
import { bookOf, chained } from './chain-checks';

const kept = join(process.argv[2] ?? join(import.meta.dirname, '..', '.cache', 'atlas-chain'), 'changed.json');
if (!existsSync(kept)) {
  console.error(`No list of changed cells at ${kept}. Run uv run scripts/atlas-chain.py first, with the same folder.`);
  process.exit(1);
}
/** "table/row/column: was → is", as the script writes it. */
const changed = new Map((JSON.parse(readFileSync(kept, 'utf8')) as string[]).map((c) => [c.slice(0, c.indexOf(': ')), c.slice(c.indexOf(': ') + 2)]));
const cells = (f: Figure): string[] => [...(f.read?.from === 'table' ? [`${f.read.id}/${f.read.row.id}/${f.read.column.key}`] : []), ...f.inputs.flatMap(cells)];

let lines = 0;
for (const id of chained()) {
  const book = bookOf(id);
  for (const { line, where } of book.sentences()) {
    const said = book.line(line);
    const moved = [...new Set(said.parts.flatMap((p) => ('figure' in p ? cells(p.figure) : [])))].filter((c) => changed.has(c));
    if (!moved.length) continue;
    lines += 1;
    console.log(`\n${book.site.name}, ${where}\n  ${said.text}`);
    for (const c of moved) console.log(`    ${c}: ${changed.get(c)}`);
  }
}
console.log(`${lines ? '\n' : ''}${changed.size} ${changed.size === 1 ? 'cell' : 'cells'} changed, ${lines} ${lines === 1 ? 'sentence rests' : 'sentences rest'} on them.`);
