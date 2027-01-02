/**
 * The rules of ADR-024, held to every chain that ships and to one made-up industry. Each rule is a function that lists what
 * breaks it, so each is also shown a chain that breaks it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { endOf, partAsOf, stands } from '../src/atlas/chain/asof';
import { caseFile } from '../src/atlas/chain/casefile';
import { drawn, kmOf, monthOf, nearest, placesIn, viewAt } from '../src/atlas/chain/layers';
import { assumptionsOf, restsOn, reworked } from '../src/atlas/chain/rests';
import type { Areas, Chain, Good, Paper, Table, Trade } from '../src/atlas/chain/types';
import { Book, kmBetween, needsOf, type Figure } from '../src/atlas/chain/work';
import { askKey, leadsOf, tablesFor, worldBook, type Ask } from '../src/atlas/chain/world';
import { FigurePage, PartOf, StatementPage } from '../src/atlas/pages/ChainParts';
import type { Ground } from '../src/atlas/map/ground';
import { SITES, type ReferenceSite } from '../src/atlas/sites';

const HOME = join(import.meta.dirname, '..', 'src', 'atlas', 'chain');
const read = <T,>(...at: string[]) => JSON.parse(readFileSync(join(HOME, ...at), 'utf8')) as T;
const names = (folder: string) => readdirSync(join(HOME, folder)).map((f) => f.replace(/\.json$/, ''));
/** A plant's chain with the shelf it needs, as the page would hold it. */
export function bookOf(id: string): Book {
  const chain = read<Chain>('sites', `${id}.json`);
  const needs = needsOf(chain);
  const all = <T,>(folder: string, ids: string[]) => Object.fromEntries(ids.map((n) => [n, read<T>(folder, `${n}.json`)]));
  return new Book(chain, SITES.find((s) => s.id === id)!, { tables: all<Table>('tables', needs.tables), areas: all<Areas>('areas', needs.areas), goods: read<Good[]>('goods.json') });
}
export const chained = () => names('sites');
const shelf: Record<string, Table> = {};
const lists = () => read<Good[]>('goods.json');
/** The page of a good or a country, as the first screen would hold it. */
function pageBook(ask: Ask): Book {
  const goods = lists();
  const tables = Object.fromEntries(tablesFor(ask, goods).map((t) => [t, (shelf[t] ??= read<Table>('tables', `${t}.json`))]));
  return worldBook(ask, { goods, areas: {}, tables }, SITES);
}

const DAY = /^\d{4}(-\d\d(-\d\d)?)?$/;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s\u00a0\u202f]+/g, ' ');

// ── the rules, each as what breaks it ────────────────────────────────
/** A paper says whose it is, which edition, on what terms, when it was read and what was changed. */
export function paperless(name: string, p: Paper): string[] {
  const lacks = (['title', 'publisher', 'edition', 'terms', 'credit', 'changes'] as const).filter((k) => !p[k]?.trim());
  return [...lacks.map((k) => `${name} lacks its ${k}`), ...(p.url.startsWith('https://') ? [] : [`${name} has no address`]), ...(/^[0-9a-f]{64}$/.test(p.sha256) ? [] : [`${name} has no hash`]), ...(DAY.test(p.readOn) && (p.released === null || DAY.test(p.released)) ? [] : [`${name} is undated`])];
}
/** Rows with an id each, a number or a hole in each cell, and a place on the earth where they have one. */
export function untidy(name: string, t: Table): string[] {
  const ids = new Set(t.rows.map((r) => r.id));
  return [
    ...(ids.size === t.rows.length ? [] : [`${name} has an id twice`]),
    ...t.columns.filter((c) => !c.unit && c.unit !== '').map((c) => `${name}: ${c.key} has no unit`),
    ...t.rows.filter((r) => r.values.length !== t.columns.length || r.values.some((v) => v !== null && !Number.isFinite(v))).map((r) => `${name}: ${r.id} is short`),
    ...t.rows.filter((r) => r.at && (Math.abs(r.at[0]) > 180 || Math.abs(r.at[1]) > 85)).map((r) => `${name}: ${r.id} is off the map`),
    ...(t.rows.some((r) => r.values.includes(null)) && !t.blank ? [`${name} leaves cells empty and says nothing of it`] : []),
  ];
}
const tree = (f: Figure): Figure[] => [f, ...f.inputs.flatMap(tree)];
/** Every figure ends in a cell, a quoted statement or a number its sentence gives, and says when. */
export function rootless(book: Book): string[] {
  return Object.keys(book.chain.figures).flatMap((id) => {
    let f: Figure;
    try {
      f = book.figure(id);
    } catch (e) {
      return [`${id}: ${(e as Error).message}`];
    }
    const apart = 'work' in book.chain.figures[id] && 'apart' in (book.chain.figures[id] as { work: object }).work;
    const leaves = tree(f).filter((x) => !x.inputs.length);
    return [
      ...(!apart && leaves.some((x) => !x.read) ? [`${id} rests on nothing`] : []),
      ...leaves.flatMap((x) => (x.read?.from === 'words' && x.read.asWritten && !plain(x.read.quote).includes(plain(x.read.asWritten.replace(/ \(column heading: .*\)$/, ''))) ? [`${id}: “${x.read.asWritten}” is absent from its quote`] : [])),
      ...leaves.flatMap((x) => (x.read?.from === 'words' && !x.read.source ? [`${id} names no source`] : [])),
      ...(f.says.trim() ? [] : [`${id} says nothing`]),
      ...(f.value === null || Number.isFinite(f.value) ? [] : [`${id} has no number`]),
    ];
  });
}
/** What was worked out comes out the same when another hand works it. */
export function miscounted(book: Book): string[] {
  return Object.entries(book.chain.figures).flatMap(([id, def]) => {
    if (!('work' in def)) return [];
    let f: Figure;
    try {
      f = book.figure(id);
    } catch (e) {
      return [`${id}: ${(e as Error).message}`];
    }
    const got = book.raw(f);
    if (got.value === null) return f.inputs.some((x) => book.raw(x).value === null) ? [] : [`${id} is empty with nothing missing`];
    return reworked(book, id) === false ? [`${id} is ${got.value} ${got.unit}, and its inputs give another value`] : [];
  });
}
/** An “if” names one assumption, and everything worked out from it stays an “if”. */
export function unsaid(book: Book): string[] {
  return Object.keys(book.chain.figures).flatMap((id) => {
    const f = book.figure(id);
    const all = new Set(tree(f).flatMap((x) => x.supposes ?? []));
    return [...(all.size > 1 ? [`${id} rests on ${all.size} assumptions`] : []), ...((f.mark === 'if') === all.size > 0 ? [] : [`${id} is marked ${f.mark} with ${all.size} assumptions`])];
  });
}
/** Every sentence has a figure or names what it depends on, and a number it spells itself is a date, a distance or a word of
 *  its source. */
export function bare(book: Book): string[] {
  return book.sentences().flatMap(({ line, where }) => {
    const said = book.line(line);
    const quotes = said.rests.map((r) => plain(`${r.read.quote} ${r.read.translated ?? ''}`)).join(' ');
    const own = said.parts.flatMap((p) => ('text' in p ? [p.text] : [])).join(' _ ').replace(/\b(19|20)\d\d(\/\d\d)?\b/g, '').replace(/\b(\d+ to )?\d+ km\b/g, '').replace(/\bvitamin B\d+\b/gi, '').replace(/\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b/g, '');
    const loose = (own.match(/\d[\d,.]*\d|\d/g) ?? []).filter((n) => !quotes.includes(n));
    return [...(said.parts.some((p) => 'figure' in p) || said.rests.length ? [] : [`${where}: “${said.text}” rests on nothing`]), ...loose.map((n) => `${where}: ${n} in “${said.text}” has no source`)];
  });
}
/** One mark stands for one voice: a sentence that is nobody's arithmetic holds the owner's figures or the public record's.
 *  The tour is spoken, and shows no mark. */
export const twoVoices = (book: Book): string[] =>
  book.sentences().flatMap(({ line, where }) => {
    const said = book.line(line);
    const voices = new Set([...said.parts.flatMap((p) => ('figure' in p ? [p.figure.mark] : [])), ...said.rests.map((_, i) => book.rest(line.rests![i]).mark)]);
    return !where.startsWith('The tour') && (said.mark === 'said' || said.mark === 'record') && voices.size > 1 ? [`${where}: “${said.text}” has two voices`] : [];
  });
/** A statistic starts at an area with a name, and stands clear of the plant's own point. A way between two countries has a row
 *  and both its ends. */
export function astray(book: Book): string[] {
  const plant = book.placeOf('plant');
  return book.chain.views.flatMap((v) =>
    [v, ...(v.tabs ?? [])].flatMap((of) =>
      of.layers.flatMap((l) => {
        if (l.as === 'bands') return kmBetween(plant, l.from.at) < 5 || !l.from.name ? [`${v.id}: a stretch starts at the plant`] : [];
        if (l.as === 'ways') {
          const [rows, lands] = [new Set(book.table(l.table).rows.map((r) => r.id)), book.countries()];
          return l.rows.filter((id) => !rows.has(id) || id.split('-').slice(-2).some((x) => !lands.get(x)?.at)).map((id) => `${v.id}: the way ${id} has no row, or a country nobody placed`);
        }
        if (l.as === 'places') {
          const s = book.words(book.statement(l.statement));
          return l.places.filter((p) => !plain(`${s.quote} ${s.translated ?? ''} ${p.note ?? ''}`).includes(plain(p.name))).map((p) => `${v.id}: ${p.name} is absent from what it rests on`);
        }
        if (l.as === 'areas') {
          const rows = new Set(book.table(l.table).rows.map((r) => r.id));
          const none = book.shelf.areas[l.areas].areas.filter((a) => !rows.has(a.id));
          return none.length ? [`${v.id}: ${none.length} areas have no row`] : [];
        }
        return [];
      }),
    ),
  );
}
/** An open question asks, says what would settle it, and is in a view there is. */
export const idle = (book: Book): string[] => {
  const views = new Set(book.chain.views.map((v) => v.id));
  return [...book.chain.unknown.filter((u) => !u.asks.endsWith('?') || !u.settles || !u.views.length || u.views.some((v) => !views.has(v))).map((u) => u.id), ...book.chain.differ.filter((d) => d.sides.length < 2 || !d.views.length).map((d) => d.id)];
};
/** Whoever is asked what a figure is used by names every sentence that says it. */
const unlisted = (book: Book): string[] =>
  book.sentences().flatMap(({ line }) => {
    const said = book.line(line);
    return said.parts.flatMap((p) => ('figure' in p && !book.usedBy(p.figure.id).sentences.some((s) => s.text === said.text) ? [p.figure.id] : []));
  });

// ── a case as of a day, and a case taken away ────────────────────────
const taken = (book: Book, day: string | null, grounds: Ground[] = []) => caseFile({ site: book.site as ReferenceSite, book, made: '2026-01-01', edition: '1', day, questions: [], preview: null, grounds });
const slugs = (page: string, kind: string) => new Set([...page.matchAll(new RegExp(` id="${kind}-([^"]+)"`, 'g'))].map((m) => m[1]));
const kept = (page: string) => JSON.parse(page.slice(page.indexOf('id="case">') + 10, page.lastIndexOf('</script><script>'))) as { tables: Record<string, Table>; chain?: Chain };
/** What a file as of a day holds that came out later or is based on a page without a date. */
export function early(book: Book, day: string): string[] {
  const page = taken(book, day);
  const figures = slugs(page, 'f');
  const words = slugs(page, 'w');
  return [
    ...Object.keys(book.chain.figures).filter((id) => figures.has(id) && stands(book.figure(id), day) !== 'out').map((id) => `${day}: ${id}`),
    ...book.chain.statements.filter((s) => words.has(s.key) && stands({ since: s.date, undated: s.date === null }, day) !== 'out').map((s) => `${day}: the words of ${s.key}`),
    ...Object.entries(kept(page).tables).filter(([, t]) => t.paper.released === null || endOf(t.paper.released) > day).map(([id]) => `${day}: the table ${id}`),
    ...(kept(page).chain ? [`${day}: the whole chain`] : []),
  ];
}
/** A link inside the file with nowhere to go, an id given twice, or a word of the machine's own. */
export function broken(page: string): string[] {
  const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const has = new Set(ids);
  const text = page.slice(0, page.indexOf('<script type="application/json"'));
  return [
    ...[...text.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]).filter((x) => !has.has(x)).map((x) => `#${x} leads nowhere`),
    ...ids.filter((x, i) => ids.indexOf(x) !== i).map((x) => `${x} stands twice`),
    ...(text.match(/\bNaN\b|undefined|\[object|Infinity/g) ?? []),
    ...[...page.matchAll(/<(?:img|link|iframe|script)[^>]*(?:src|href)=/g)].map(() => 'it calls out'),
  ];
}

// ── an industry nobody has drawn ─────────────────────────────────────
const PAPER: Paper = { title: 'Sand pits', publisher: 'The Bureau of Pits', url: 'https://example.org/pits', edition: 'The first', released: '2025-02', readOn: '2025-03-01', terms: 'Public domain', credit: 'Bureau of Pits', sha256: '0'.repeat(64), changes: 'None.' };
const source = { id: 'maker', kind: 'operator', title: 'A page', publisher: 'The glassworks', url: 'https://example.org/glass', date: '2024', readOn: '2025-03-01' };
export function madeUp(change?: (c: Chain, t: Record<string, Table>) => void): Book {
  const site = { ...SITES[0], id: 'made-up', name: 'The glassworks', position: { ...SITES[0].position, latitude: 10, longitude: 20 }, facts: [], sources: [source] } as unknown as ReferenceSite;
  const tables: Record<string, Table> = {
    pits: { paper: PAPER, says: 'Sand dug, by parish', row: 'parish', when: '2024', blank: 'withheld', columns: [{ key: 'dug', says: 'sand dug', unit: 'thousand tonnes' }], rows: [{ id: 'a', name: 'Ash parish', at: [20.2, 10.1], values: [40] }, { id: 'b', name: 'Birch parish', at: [20.1, 10.3], values: [60] }, { id: 'c', name: 'Cedar parish', at: [20.3, 10.2], values: [null] }, { id: 'far', name: 'Far parish', at: [40, 10], values: [900] }] },
    sent: { paper: PAPER, says: 'Bottles sent', row: 'country', when: '2024', columns: [{ key: 'n', says: 'bottles sent', unit: 'million bottles' }], rows: [{ id: 'x', name: 'Xland', at: [60, 20], values: [4] }, { id: 'y', name: 'Yland', at: [-10, 40], values: [1] }] },
    dust: { paper: PAPER, says: 'Dust in the air', row: 'parish', when: 'a usual year', blank: 'unmeasured', columns: Array.from({ length: 12 }, (_, i) => ({ key: `m${String(i + 1).padStart(2, '0')}`, says: 'of the limit', unit: '%' })), rows: [{ id: 'a', name: 'Ash parish', at: [20.2, 10.1], values: [5, 10, 20, 40, 80, 900, 80, 40, 20, 10, 5, 1] }, { id: 'c', name: 'Cedar parish', at: [20.3, 10.2], values: Array(12).fill(null) }] },
  };
  const square = 'AAUAAUTAAT';
  const chain: Chain = {
    site: 'made-up',
    edition: '1',
    sources: [source] as Chain['sources'],
    statements: [{ key: 'takes', says: 'It takes sand.', of: 'the glassworks', quote: 'We melt 30,000 tonnes of sand each year', source: 'maker', locator: 'Home', date: '2024', figures: [{ value: 30_000, unit: 'tonnes', asWritten: '30,000 tonnes', measures: 'sand melted a year' }] }],
    figures: {
      takes: { says: 'Sand it melts', statement: 'takes' },
      near: { says: 'Sand dug near by', work: { sum: [{ table: 'pits', column: 'dug', within: 50 }] } },
      part: { says: 'Its part of it', work: { share: ['takes', 'near'] } },
      twice: { says: 'Sand two such works would melt', work: { product: ['takes', { is: 2, says: 'two works' }] }, show: { unit: 'tonnes' }, if: 'A second works melts as much as this one.' },
    },
    card: { in: [{ says: 'Sand. It melts {takes} a year.' }], made: [{ says: 'Bottles.', rests: ['takes'] }], out: [{ says: 'Its buyers are unknown.', rests: ['takes'], mark: 'unknown' }] },
    views: [
      {
        id: 'supply', title: 'Where the sand comes from', opens: { km: 200 }, tour: { says: 'It melts {takes}.' },
        layers: [
          { as: 'areas', areas: 'parishes', table: 'pits', column: 'dug', show: { unit: 'thousand tonnes' }, steps: [10, 50], key: 'Sand dug' },
          { as: 'rings', km: [50], sums: { figures: ['near'] } },
          { as: 'dots', table: 'pits', column: 'dug', show: { unit: 'thousand tonnes' }, key: 'A pit' },
        ],
        parts: [
          { as: 'lines', head: 'Near by', lines: [{ says: 'The parishes within 50 km dug {near}. It takes {part} of that.' }, { says: 'Two such works would melt {twice}.' }] },
          { as: 'bars', head: 'By parish', rows: { table: 'pits', column: 'dug' }, show: { unit: 'thousand tonnes' } },
          { as: 'series', head: 'As columns', rows: { table: 'pits', column: 'dug' }, show: { unit: 'thousand tonnes' } },
          { as: 'stats', head: 'In short', stats: [{ figure: 'near', under: 'near by' }] },
          { as: 'split', head: 'In parts', whole: 'near', slices: [{ figure: 'takes', label: 'It' }] },
          { as: 'steps', head: 'How', steps: [{ trade: 'dug', name: 'Dug', lines: [{ says: 'It melts sand.', rests: ['takes'] }] }], year: [{ name: 'Dug', spans: [{ from: '11-01', to: '02-01' }], rests: ['takes'] }] },
        ],
      },
      { id: 'markets', title: 'Where the bottles go', opens: { box: [-20, -10, 70, 60] }, tour: { says: 'It melts {takes}.' }, parts: [], layers: [{ as: 'bands', table: 'sent', column: 'n', from: { name: 'The country', at: [22, 12] }, show: { unit: 'million bottles' }, key: 'Bottles sent' }] },
    ],
    unknown: [{ id: 'who', asks: 'Who buys the bottles?', settles: 'Its invoices.', views: ['markets'] }],
    differ: [],
  };
  change?.(chain, tables);
  return new Book(chain, site, { tables, areas: { parishes: { paper: PAPER, step: 0.1, areas: [{ id: 'a', name: 'Ash parish', at: [20.2, 10.1], rings: [square] }, { id: 'c', name: 'Cedar parish', at: [20.3, 10.2], rings: [square] }] } }, goods: [] });
}

export function chainChecks(check: (label: string, ok: boolean, extra?: string) => void) {
  const books = chained().map(bookOf);
  const every = (of: (b: Book) => string[]) => books.flatMap((b) => of(b).map((x) => `${b.site.id}: ${x}`));
  const holds = (label: string, of: (b: Book) => string[], breaks: Parameters<typeof madeUp>[0], calls: RegExp) => {
    const found = [...every(of), ...of(madeUp())];
    const caught = of(madeUp(breaks));
    check(`the chain: ${label}`, books.length > 0 && !found.length && caught.some((x) => calls.test(x)), found.slice(0, 6).join(' | ') || (caught.length ? `caught ${caught.join(' | ')}` : 'and a chain that breaks it goes unseen'));
  };
  holds('every figure ends in a cell of a public table or in the words of a document', rootless, (c) => void (c.statements[0].quote = 'We melt sand'), /absent from its quote/);
  holds('a figure worked out here comes out the same worked again', (b) => miscounted(b), (c) => void (c.figures.near = { says: 'x', work: { sum: ['takes', { table: 'sent', column: 'n' }] } }), /near: near adds/);
  holds('an “if” holds one assumption, and what rests on it stays an “if”', unsaid, (c) => void (c.figures.more = { says: 'x', work: { product: ['twice', { is: 3, says: 'three' }] }, if: 'Another thing.' }), /2 assumptions/);
  holds('a sentence has a figure that opens or names what it rests on, and spells no number of its own', bare, (c) => void c.card.in.push({ says: 'It has 12 furnaces.' }), /12/);
  holds('a sentence under one mark has one voice', twoVoices, (c) => void ((c.figures.ash = { says: 'x', cell: ['pits', 'a', 'dug'] }), c.card.in.push({ says: 'It melts {takes}. Ash dug {ash}.' })), /two voices/);
  holds('a statistic starts at its own area, a named place stands in its quote, and a coloured area has a row', astray, (c) => void ((c.views[1].layers[0] as { from: { at: [number, number] } }).from.at = [20, 10]), /starts at the plant/);
  holds('an open question asks, says what would settle it, and stands in a view', idle, (c) => void (c.unknown[0].asks = 'Who buys'), /who/);
  check('the chain: “used by” names every sentence that says a figure', !every(unlisted).length, every(unlisted).slice(0, 5).join());
  const tables = names('tables').map((n) => [n, read<Table>('tables', `${n}.json`)] as const);
  const areas = names('areas').map((n) => [n, read<Areas>('areas', `${n}.json`)] as const);
  const papers = [...tables, ...areas].flatMap(([n, t]) => paperless(n, t.paper));
  check('the chain: every table and outline arrives with its paper', !papers.length && paperless('x', { ...PAPER, terms: '' }).length === 1, papers.slice(0, 5).join(' | '));
  const loose = tables.flatMap(([n, t]) => untidy(n, t));
  check('the chain: a table has an id for each row, a number or a hole in each cell, and says what a hole is', !loose.length, loose.slice(0, 5).join(' | '));
  const goodsHeld = lists();
  const pages: Ask[] = [{ goods: true }, ...goodsHeld.map((g) => ({ good: g.id })), ...read<Table>('tables', 'world-countries.json').rows.filter((r) => [...read<Table>('tables', 'world-sent.json').rows, ...read<Table>('tables', 'world-brought.json').rows].some((x) => x.id === r.id)).map((r) => ({ country: r.id }))];
  const used = new Set([...books.flatMap((b) => [...Object.keys(b.shelf.tables), ...Object.keys(b.shelf.areas)]), ...pages.flatMap((a) => tablesFor(a, goodsHeld))]);
  const unused = [...tables, ...areas].map(([n]) => n).filter((n) => !used.has(n));
  check('the chain: every table and outline kept is read by a plant, a good or a country', !unused.length, unused.join());
  const unread = books.flatMap((b) => b.chain.sources.filter((s) => !s.url.startsWith('https://') || !s.readOn || !DAY.test(s.readOn)).map((s) => `${b.site.id}: ${s.id}`));
  check('the chain: every document quoted was read, on a day, at an address', !unread.length, unread.join());
  const trades = new Set(read<Trade[]>('trades.json').map((t) => t.id));
  const goods = read<Good[]>('goods.json');
  const odd = books.flatMap((b) => b.chain.views.flatMap((v) => v.parts.flatMap((p) => (p.as === 'steps' ? p.steps.filter((s) => !trades.has(s.trade)).map((s) => s.trade) : []))));
  check('the chain: each step names a trade of the list, and each good has its customs code', !odd.length && goods.every((g) => g.hs.length && g.hs.every((c) => /^\d{4}(\d\d)?$/.test(c))) && tables.every(([, t]) => !t.good || goods.some((g) => g.id === t.good)), odd.join());
  const weigh = (list: string[]) => list.reduce((n, f) => n + gzipSync(readFileSync(join(HOME, f))).length, 0);
  const heavy = books.map((b) => [b.site.id, weigh([`sites/${b.site.id}.json`, 'goods.json', ...Object.keys(b.shelf.tables).map((t) => `tables/${t}.json`), ...Object.keys(b.shelf.areas).map((t) => `areas/${t}.json`)])] as const);
  check('the chain: a plant’s chain comes in under 120 KB compressed, and the outlines of one region under 60', heavy.every(([, n]) => n < 120_000) && areas.every(([n]) => weigh([`areas/${n}.json`]) < 60_000), heavy.map(([id, n]) => `${id} ${n}`).join());

  // A case as it was on a day, and a case to take away.
  const DAYS = ['2014-06-30', '2020-01-01', '2024-12-31', '2025-11-15', '2026-08-01'];
  check('a date means its last day', endOf('2025') === '2025-12-31' && endOf('2024-02') === '2024-02-29' && endOf('2026-07-04') === '2026-07-04' && stands({ since: '2025', undated: false }, '2025-12-30') === 'later' && stands({ since: '2025', undated: false }, '2025-12-31') === 'out' && stands({ since: null, undated: true }, '2030-01-01') === 'undated' && stands({ since: '2025', undated: true }, null) === 'out');
  const soon = books.flatMap((b) => DAYS.flatMap((d) => early(b, d).map((x) => `${b.site.id} ${x}`)));
  const grows = books.flatMap((b) => {
    const n = [...DAYS, null].map((d) => slugs(taken(b, d), 'f').size);
    return n.every((x, i) => !i || x >= n[i - 1]) && n[5] > n[0] ? [] : [`${b.site.id} ${n.join()}`];
  });
  check('a case as of a day rests on nothing that came later or carries no date, and holds more as the days pass', !soon.length && !grows.length, [...soon, ...grows].slice(0, 5).join(' | '));
  const dayed = madeUp((c, t) => {
    t.sent.paper = { ...PAPER, title: 'Bottles', released: '2025-06' };
    c.views[0].parts[0] = { as: 'lines', head: 'Near by', lines: [{ says: 'It melts {takes}.' }, { says: 'The parishes within 50 km dug {near}.' }] };
  });
  const asOf = (day: string | null) => {
    const { shown, later, undated } = partAsOf(dayed, dayed.chain.views[0].parts[0], day);
    return `${shown?.as === 'lines' ? shown.lines.length : 0} ${later} ${undated} ${drawn(dayed, dayed.chain.views[1], undefined, day).layers.length}`;
  };
  check('a part keeps what had come out, counts what it holds back, and the map draws no later table', [asOf('2024-06-01'), asOf('2024-12-31'), asOf('2025-03-01'), asOf('2025-06-30'), asOf(null)].join('; ') === '0 2 0 0; 1 1 0 0; 2 0 0 0; 2 0 0 1; 2 0 0 1', [asOf('2024-06-01'), asOf('2024-12-31'), asOf('2025-03-01'), asOf('2025-06-30'), asOf(null)].join('; '));
  const files = books.map((b) => [b, taken(b, null)] as const);
  const amiss = files.flatMap(([b, page]) => [...broken(page), ...Object.keys(kept(page).tables).filter((id) => !b.shelf.tables[id]), ...(b.chain.views.every((v) => page.includes(`id="v-${v.id}"`)) ? [] : ['a view is missing'])].map((x) => `${b.site.id}: ${x}`));
  check('a case taken away holds every view, each figure’s own entry and its tables, and leads nowhere outside itself', files.length > 0 && !amiss.length, amiss.slice(0, 5).join(' | '));
  const sly = '</script><img src=x onerror=alert(1)>';
  const slyly = madeUp((c, t) => ((c.views[0].title = sly), void (t.pits.rows[0].name = sly)));
  const slyFile = caseFile({ site: { ...(slyly.site as ReferenceSite), name: sly }, book: slyly, made: '2026-01-01', edition: '1', day: null, questions: [{ id: 'q', subject: 'made-up', figure: 'near', address: '#/', about: sly, words: sly, at: '2026-01-01T00:00:00Z' }], preview: null, grounds: [] });
  check('a name is a word and never markup in a case taken away', !slyFile.includes('<img') && broken(slyFile).length === 0 && kept(slyFile).tables.pits.rows[0].name === sly, broken(slyFile).join(' | '));

  // Any good, any country, and a good made in each: every page is based on the tables only.
  const made_: Ask[] = ['bra', 'usa', 'ind', 'ken', 'isl', 'chn', 'fji'].flatMap((country) => goodsHeld.map((g) => ({ country, make: g.id })));
  const faults = [...pages, ...made_].flatMap((ask) => {
    try {
      const b = pageBook(ask);
      const v = b.chain.views[0];
      const at = drawn(b, v).layers.flatMap((l) => ('things' in l ? l.things : []));
      const dead = [...v.parts.flatMap((p) => (p.as === 'leads' ? p.leads : [])), ...Object.keys(b.chain.figures).slice(0, 3).flatMap((f) => leadsOf(b, b.figure(f)))].filter((l) => /^#\/(good|country)\//.test(l.to) && !(goodsHeld.some((g) => l.to.endsWith(`/${g.id}`)) || /country\/[a-z]{3}$/.test(l.to)));
      return [...rootless(b), ...miscounted(b), ...unsaid(b), ...bare(b), ...idle(b), ...at.filter((t) => !Number.isFinite(t.at.latitude) || t.share === null || !(t.share > 0 && t.share <= 1)).map((t) => `${t.id} has no place or size`), ...dead.map((l) => `${l.to} leads nowhere`), ...(v.parts.length ? [] : ['it says nothing'])].map((x) => `${askKey(ask)}: ${x}`);
    } catch (e) {
      return [`${askKey(ask)}: ${(e as Error).message}`];
    }
  });
  check(`any good and any country: ${pages.length + made_.length} pages stand on public tables, each figure to its row`, !faults.length, `${faults.length}: ${faults.slice(0, 5).join(' | ')}`);
  const share = (b: Book, f: string) => b.figure(f).value!;
  const listed = pageBook({ goods: true }).chain.views[0].parts.flatMap((p) => (p.as === 'leads' ? p.leads : []));
  const noteOf = (good: string) => listed.find((l) => l.to === `#/good/${good}`)?.note;
  const misnoted = goodsHeld.filter((g) => !!noteOf(g.id) !== !!g.seen?.length).map((g) => g.id);
  // Corn is seen in two views of one plant; sugarcane in one view of each of two.
  check('the goods list counts each plant of a good once', listed.length === goodsHeld.length && !misnoted.length && noteOf('corn') === '1 plant on this map' && noteOf('sugarcane') === '2 plants on this map', `${misnoted.join()} | corn: ${noteOf('corn')} | sugarcane: ${noteOf('sugarcane')}`);
  const corn = pageBook({ good: 'corn' });
  const citric = pageBook({ good: 'citric-acid' });
  check('a good that feeds no ethanol plant reads as corn does', ['price', 'sender', 'buyer', 'paid'].every((f) => citric.figure(f).value! > 0 && corn.figure(f).value! > 0) && share(citric, 'sender-part') > 0 && share(citric, 'sender-part') <= 100 && citric.sentences().length >= 4);
  const doubted = Object.values(shelf).flatMap((t) => t.rows.flatMap((r) => Object.entries(r.doubt ?? {}).map(([k, v]) => ({ t, r, k, v }))));
  const one = doubted.find((d) => d.t.row === 'way')!;
  const doubtPage = pageBook({ good: one.t.good! });
  check('a weight at odds with its price says so on its own page', doubted.every((d) => d.v > 0 && d.t.columns.some((c) => c.key === d.k)) && renderToStaticMarkup(h(FigurePage, { book: doubtPage, of: doubtPage.open(`ways-${one.t.good}/${one.r.id}/tonnes`)!, onOpen: () => undefined, onView: () => undefined })).includes('The reported weight is uncertain'));

  // The page draws what it is given: nothing here is ethanol, corn or a country anyone has heard of.
  const made = madeUp();
  const supply = drawn(made, made.chain.views[0]);
  const areasOf = supply.layers.find((l) => l.as === 'areas');
  const bands = drawn(made, made.chain.views[1]).layers.find((l) => l.as === 'bands');
  check('a made-up industry draws: its steps, a hatched hole, its ring, and stretches in shares of the largest',
    areasOf?.as === 'areas' && areasOf.things.map((t) => t.level).join() === '1,' && areasOf.things[0].name === 'Ash' &&
      supply.layers.some((l) => l.as === 'rings' && l.rings[0].short === 'at least 100 thousand tonnes') && bands?.as === 'bands' && bands.things.map((t) => t.share).join() === '1,0.25',
    JSON.stringify(supply.layers).slice(0, 300));
  const near = made.figure('near');
  check('a made-up industry works out: a sum leaves its hole out by name and says it is at least so much, a share crosses thousand and one, an “if” says so',
    near.words === 'at least 100 thousand tonnes' && near.sum!.startsWith('The sum of 2 of 3 figures') && near.holes.join() === 'Cedar parish' && made.figure('part').words === '30 %' && made.figure('twice').mark === 'if' && made.figure('twice').value === 60_000, `${near.words} ${near.holes} ${made.figure('part').words} ${made.figure('twice').value}`);
  const html = renderToStaticMarkup(h('div', null, ...made.chain.views[0].parts.map((part) => h(PartOf, { key: part.head, book: made, part, onOpen: () => undefined }))));
  const chartsRead = (html.match(/data-testid="(bar|column|stat|slice|year-row)"/g) ?? []).length;
  check('every chart is a list of numbers a keyboard reaches', chartsRead === 4 + 4 + 1 + 1 + 1 && html.includes('1 November to 1 February'), String(chartsRead));
  const page = renderToStaticMarkup(h(FigurePage, { book: made, of: made.open('pits/b/dug')!, onOpen: () => undefined, onView: () => undefined }));
  check('a cell opens to its table, its row, its publisher, its terms and the figures that use it', ['Sand pits', 'Birch parish', 'The Bureau of Pits', 'Public domain', '60 thousand tonnes', 'Used by', 'The parishes within 50 km'].every((w) => page.includes(w)), page.slice(0, 200));
  check('a sentence without a figure opens to the words it rests on', renderToStaticMarkup(h(StatementPage, { book: made, keys: ['takes'] })).includes('We melt 30,000 tonnes'));

  // What a figure's page says of its documents, its sum worked again, and the sources that disagree over it.
  const figurePage = (b: Book, id: string) => renderToStaticMarkup(h(FigurePage, { book: b, of: b.open(id)!, onOpen: () => undefined, onView: () => undefined }));
  const section = (html: string, testid: string) => html.match(new RegExp(`<section[^>]*data-testid="${testid}".*?</section>`))?.[0] ?? '';
  const [ofNear, ofPart] = ['near', 'part'].map((id) => section(figurePage(made, id), 'rests-on'));
  check('a calculated figure lists each document it rests on once', ofNear.includes('Rests on') && ofNear.includes('1 document, published Feb') && ofNear.split('<li').length === 2 && ofPart.includes('2 documents, the oldest published 2024.') && ofPart.split('<li').length === 3 && ofPart.includes('A page') && ofPart.includes('Sand pits'), `${ofNear} | ${ofPart}`);
  // Two of the made-up tables share the paper’s address and edition.
  const shared = madeUp((c, t) => {
    t.sent.paper = { ...PAPER, title: 'Bottles' };
    c.figures.bottles = { says: 'Bottles sent to Xland', cell: ['sent', 'x', 'n'] };
    c.figures.both = { says: 'Sand and bottles', work: { product: ['near', 'bottles'] } };
  });
  const ofBoth = section(figurePage(shared, 'both'), 'rests-on');
  check('two tables at one address and edition keep both titles', restsOn(shared.figure('both')).map((d) => d.title).join('|') === 'Sand pits; Bottles' && ofBoth.includes('1 document, published') && ofBoth.includes('Sand pits; Bottles'), ofBoth);
  // Three documents at three addresses, dated as given: the product takes the first two, and the sum on it the third.
  const dated = (...released: (string | null)[]) => {
    const of = madeUp((c, t) => {
      released.forEach((d, i) => void (t[(['pits', 'sent', 'dust'] as const)[i]].paper = { ...PAPER, url: `${PAPER.url}/${i}`, released: d }));
      c.figures.bottles = { says: 'Bottles sent to Xland', cell: ['sent', 'x', 'n'] };
      c.figures.limit = { says: 'Dust in Ash', cell: ['dust', 'a', 'm01'] };
      c.figures.two = { says: 'Sand and bottles', work: { product: ['near', 'bottles'] } };
      c.figures.three = { says: 'Sand, bottles and dust', work: { product: ['two', 'limit'] } };
    });
    return section(figurePage(of, 'three'), 'rests-on').match(/<p>(.*?)<\/p>/)![1];
  };
  const summaries = [dated(null, '2025-06', null), dated('2025-06', '2024', null), dated(null, null, null)];
  check('a summary with undated documents says what its date covers', summaries.join(' | ') === '3 documents. 1 published June 2025, 2 state no date. | 3 documents, the oldest dated one published 2024. 1 states no date. | 3 documents state no date.', summaries.join(' | '));
  const deeper = madeUp((c) => void (c.figures.more = { says: 'Sand six works would melt', work: { product: ['twice', { is: 3, says: 'three' }] } }));
  check('an assumption at two levels of a tree lists once', assumptionsOf(deeper.figure('more')).join() === 'A second works melts as much as this one.' && !assumptionsOf(made.figure('part')).length, assumptionsOf(deeper.figure('more')).join(' | '));
  const cellPage = figurePage(made, 'pits/b/dug');
  check('a cell with no disagreement has neither section', !cellPage.includes('Rests on') && !cellPage.includes('Sources disagree'));
  const apart = madeUp((c) => {
    c.figures.ash = { says: 'Sand dug in Ash', cell: ['pits', 'a', 'dug'] };
    c.differ.push({ id: 'sand', says: 'The works and the bureau differ.', views: ['supply'], sides: [{ figure: 'takes', who: 'by the works' }, { figure: 'near', who: 'by the bureau' }] });
    c.differ.push({ id: 'ash', says: 'The works names another weight for Ash.', views: ['supply'], sides: [{ figure: 'ash', who: 'by the bureau' }, { figure: 'takes', who: 'by the works' }] });
  });
  const linked = (id: string) => [...new Set([...section(figurePage(apart, id), 'differs').matchAll(/data-figure="([^"]+)"/g)].map((m) => m[1]))].sort().join();
  check('a disagreement shows on both pages, each linking the other', linked('near') === 'takes' && linked('takes') === 'ash,near' && section(figurePage(apart, 'near'), 'differs').includes('at least 100 thousand tonnes by the bureau'), `${linked('near')} | ${linked('takes')}`);
  check('a cell opened from the map shows its figure’s disagreement', linked('pits/a/dug') === 'takes', linked('pits/a/dug'));
  const wrong = madeUp();
  wrong.raw(wrong.figure('near')).value! *= 10;
  check('a sum ten times out reads as a different value', reworked(made, 'near') === true && figurePage(made, 'near').includes('Worked again from its inputs: same value.') && reworked(wrong, 'near') === false && figurePage(wrong, 'near').includes('a different value.') && reworked(made, 'takes') === null && reworked(made, 'pits/b/dug') === null);
  const sums = books.flatMap((b) => Object.entries(b.chain.figures).flatMap(([id, d]) => ('work' in d && !('apart' in d.work) && b.raw(b.figure(id)).value !== null ? [[`${b.site.id}: ${id}`, reworked(b, id)] as const] : [])));
  const unconfirmed = sums.filter(([, same]) => same !== true).map(([id]) => id);
  check('every shipped calculated figure gives its value again', sums.length > 0 && !unconfirmed.length, unconfirmed.join());

  // The places nearest to the plant. At latitude 10, Ash lies 0.2° east and 0.1° north: 24.56 km by Pythagoras.
  const nearTo = (b: Book, day: string | null = null) => nearest(b, b.chain.views[0], undefined, day).flatMap((t) => t.shown);
  const named = (b: Book) => nearTo(b).map((r) => r.name).join();
  check('a supply view lists its dots from nearest to farthest', named(made) === 'Ash parish,Birch parish,Cedar parish,Far parish' && Math.abs(nearTo(made)[0].km - 24.56) < 0.05 && nearTo(made)[0].key === 'pits/a/dug', `${named(made)} ${nearTo(made)[0].km}`);
  const own = madeUp((c) => void ((c.views[0].layers[2] as { own?: string }).own = 'a'));
  const unplaced = madeUp((_, t) => void ((t.pits.rows[1].apart = true), delete t.pits.rows[2].at));
  check('own, set-apart and unplaced rows are left out of nearest', named(own) === 'Birch parish,Cedar parish,Far parish' && named(unplaced) === 'Ash parish,Far parish', `${named(own)} | ${named(unplaced)}`);
  const heldBack = (day: string) => nearest(made, made.chain.views[0], undefined, day).map((t) => `${t.shown.length} ${t.later}`).join();
  check('a day before the table’s release counts the nearest places held', heldBack('2025-02-27') === '0 4' && heldBack('2025-02-28') === '4 0', `${heldBack('2025-02-27')}; ${heldBack('2025-02-28')}`);
  const views = made.chain.views;
  const byMonth = madeUp((c) =>
    void c.views.push({
      id: 'water', title: 'By month', opens: { km: 200 }, month: 'm06',
      layers: [{ as: 'areas', areas: 'parishes', table: 'dust', column: 'm01', each: true, ink: 'drawn', nameless: true, show: { unit: '%' }, steps: [10, 50], key: 'Dust in {month}' }],
      parts: [{ as: 'months', head: 'Month by month', table: 'dust', row: 'a', says: 'In {month} the air holds {drawn} the limit.' }],
    }),
  );
  const water = byMonth.chain.views[2];
  const levels = (tab?: string) => drawn(byMonth, water, tab).layers.flatMap((l) => (l.as === 'areas' ? l.things.map((x) => `${x.level} ${x.name}${x.short}`) : [])).join();
  const said = (month: string) => renderToStaticMarkup(h(PartOf, { book: byMonth, part: water.parts[0], month, onOpen: () => undefined })).replace(/<[^>]+>/g, '');
  check('a view that goes by the month opens on its own, takes the one its address names, and colours, keys and says that one',
    monthOf(water) === 'm06' && monthOf(water, 'm13') === 'm06' && monthOf(water, 'm03') === 'm03' && monthOf(views[0], 'm03') === undefined &&
      levels() === '2 900 %,null ' && levels('m02') === '1 10 %,null ' && drawn(byMonth, water, 'm02').keys[0].says === 'Dust in February' &&
      said('m06').includes('In June the air holds 9 times the limit') && said('m02').includes('In February the air holds 10 % of the limit'),
    `${levels()} | ${levels('m02')} | ${said('m06').slice(0, 90)}`);
  const middle = Math.sqrt(kmOf(views[0].opens) * kmOf(views[1].opens));
  check('a height belongs to the nearest view, and the view that stands gives way past the middle', viewAt(views, 100, null) === 'supply' && viewAt(views, 20_000, null) === 'markets' && viewAt(views, middle * 1.05, 'supply') === 'supply' && viewAt(views, middle * 1.05, 'markets') === 'markets' && viewAt(views, middle * 1.2, 'supply') === 'markets');
  const wide = placesIn([100, -10, 45, 60]).map((p) => p.longitude);
  check('a box across the edge of the world is asked for the way it runs', wide[0] === 100 && Math.abs(wide[wide.length - 1] - 45) < 1e-9 && wide.some((x) => x < -100) && !wide.some((x) => x > 46 && x < 99));
}
