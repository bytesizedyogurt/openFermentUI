// What a figure depends on, read off the tree of its inputs: the documents, the assumptions, and the arithmetic worked a
// second time. Pure, so the page and the checks read one answer.
import type { Book, Figure } from './work';

export interface Rest {
  title: string;
  publisher: string;
  /** A table names its edition. A document quoted in words has none. */
  edition: string | null;
  url: string;
  published: string | null;
}
/** The documents at the leaves of a figure's tree, each once by address and edition, with every title read under it. */
export function restsOn(f: Figure): Rest[] {
  const out = new Map<string, { rest: Rest; titles: Set<string> }>();
  const walk = (x: Figure) => {
    const paper = x.read?.from === 'table' ? x.read.table.paper : null;
    const source = x.read?.from === 'words' ? x.read.source : null;
    const rest: Rest | null = paper
      ? { title: paper.title, publisher: paper.publisher, edition: paper.edition, url: paper.url, published: paper.released }
      : source && { title: source.title, publisher: source.publisher, edition: null, url: source.url, published: source.date };
    if (rest) {
      const key = `${rest.url} ${rest.edition}`;
      const row = out.get(key) ?? { rest, titles: new Set<string>() };
      row.titles.add(rest.title);
      out.set(key, row);
    }
    x.inputs.forEach(walk);
  };
  walk(f);
  return [...out.values()].map(({ rest, titles }) => ({ ...rest, title: [...titles].join('; ') }));
}
/** Every assumption in a figure's tree, each once. */
export function assumptionsOf(f: Figure): string[] {
  const walk = (x: Figure): string[] => [...(x.supposes ? [x.supposes] : []), ...x.inputs.flatMap(walk)];
  return [...new Set(walk(f))];
}

/** The number a unit's first word stands for. */
const size = (unit: string) => (/^thousand /.test(unit) ? 1e3 : /^million /.test(unit) ? 1e6 : /^billion /.test(unit) ? 1e9 : 1);
/** Whether a figure's arithmetic, done again here on its inputs, gives its value. Null where there is none to do: the figure
 *  is read from a document, is a distance between two points, or has no value. */
export function reworked(book: Book, id: string): boolean | null {
  const def = book.chain.figures[id];
  if (!def || !('work' in def) || 'apart' in def.work) return null;
  const w = def.work;
  const f = book.figure(id);
  const got = book.raw(f);
  if (got.value === null) return null;
  // A product, and a ratio of two different units, has a unit of its own, so it is compared in the numbers as read.
  const asRead = 'product' in w || ('ratio' in w && got.unit !== 'times');
  const of = (r: { value: number | null; unit: string }) => r.value! * (asRead ? 1 : size(r.unit));
  const full = f.inputs.map((x) => book.raw(x)).filter((r) => r.value !== null).map(of);
  const [a, b] = full;
  const want = 'sum' in w ? full.reduce((n, x) => n + x, 0) : 'count' in w ? f.inputs.length : 'share' in w ? (a / b) * 100 : 'less' in w ? a - b : 'ratio' in w ? a / b : a * b;
  return Math.abs(want - of(got)) <= Math.abs(want) * 1e-9;
}
