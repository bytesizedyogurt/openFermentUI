// The arithmetic of a chain, and nothing else: which rows a group holds, what a figure comes to, what it was worked out from,
// and which sentences rest on it. Pure, so the page, the file a person takes away and the checks all read one answer.
import type { ReferenceSite, SiteSource } from '../sites/types';
import { latest } from './asof';
import type { Areas, Chain, Column, FigureDef, Good, Group, Line, Mark, Paper, Part, Place, Ref, Row, Show, Statement, Table, Unknown, View } from './types';

/** Kilometres between two points over a round Earth. */
export function kmBetween([lon0, lat0]: [number, number], [lon1, lat1]: [number, number]): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat1 - lat0) * rad) / 2) ** 2 + Math.cos(lat0 * rad) * Math.cos(lat1 * rad) * Math.sin(((lon1 - lon0) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Where a figure was read. */
export type Read =
  | { from: 'table'; table: Table; id: string; row: Row; column: Column; cell: number | null }
  | { from: 'words'; says: string; of: string; quote: string; translated?: string; asWritten: string; source: SiteSource | null; locator: string; date: string | null; opened: boolean }
  | { from: 'given'; says: string };
export interface Figure {
  id: string;
  mark: Mark;
  /** In its own shown unit, before rounding. Null where a publisher left a hole. */
  value: number | null;
  unit: string;
  /** The number as shown, and the number with its unit. */
  number: string;
  words: string;
  says: string;
  /** The time it speaks of. */
  when: string | null;
  read?: Read;
  /** What it was worked out from, and the one line that did it. */
  inputs: Figure[];
  sum?: string;
  /** Rows of its group that its publisher left empty, by name. */
  holes: string[];
  supposes?: string;
  /** The last date on which something it rests on was published, and whether something it rests on carries none. */
  since: string | null;
  undated: boolean;
  /** The same in SI, where the good's own unit has a fixed one. */
  si?: string;
}
export type Said = { text: string } | { figure: Figure; bare: boolean };
export interface Spoken {
  mark: Mark;
  parts: Said[];
  text: string;
  /** The statements a sentence without a figure rests on. */
  rests: { says: string; read: Extract<Read, { from: 'words' }> }[];
  since: string | null;
  undated: boolean;
}
/** What a chain is told of: a plant of the directory, a good or a country. */
export type Subject = Pick<ReferenceSite, 'id' | 'name' | 'facts' | 'sources'> & { position: { latitude: number; longitude: number } };
export interface Shelf {
  tables: Record<string, Table>;
  areas: Record<string, Areas>;
  goods: Good[];
}

const PREFIX: Record<string, number> = { 'thousand ': 1e3, 'million ': 1e6, 'billion ': 1e9 };
const bareUnit = (unit: string): [number, string] => {
  const p = Object.keys(PREFIX).find((x) => unit.startsWith(x));
  return [p ? PREFIX[p] : 1, unit.slice(p?.length ?? 0).replace(/ a year$/, '').replace(/^US /, '')];
};
/** The factor from one unit to another of the same thing: a million to a thousand. Null where they count different things. */
const between = (from: string, to: string): number | null => {
  const [[a, u], [b, v]] = [bareUnit(from), bareUnit(to)];
  return u === v ? a / b : null;
};
export const numberOf = (v: number, digits?: number): string => {
  const d = digits ?? (Math.abs(v) >= 100 || Number.isInteger(v) ? 0 : Math.abs(v) >= 10 ? 1 : 2);
  return v.toLocaleString('en-US', { minimumFractionDigits: digits === undefined ? 0 : d, maximumFractionDigits: d });
};
/** A percentage and a multiple stand close to their numbers. */
const wordsOf = (n: string, unit: string) => (unit === '' ? n : unit === 'times' ? `${n} times` : `${n} ${unit}`);
/** Who speaks decides how a sentence is marked: the plant's owner, or anyone else on the public record. */
const markOf = (source: SiteSource | null): 'said' | 'record' => (source?.kind === 'operator' ? 'said' : 'record');
const HEAVY: Mark[] = ['said', 'record', 'worked', 'if', 'unknown'];
export const heavier = (marks: Mark[]): Mark => marks.reduce<Mark>((a, b) => (HEAVY.indexOf(b) > HEAVY.indexOf(a) ? b : a), 'said');

export class Book {
  private held = new Map<string, Figure>();
  private going = new Set<string>();
  constructor(
    readonly chain: Chain,
    readonly site: Subject,
    readonly shelf: Shelf,
  ) {}

  table(id: string): Table {
    const t = this.shelf.tables[id];
    if (!t) throw new Error(`no table ${id}`);
    return t;
  }
  column(t: Table, key: string): { column: Column; at: number } {
    const at = t.columns.findIndex((c) => c.key === key);
    if (at < 0) throw new Error(`${t.says}: no column ${key}`);
    return { column: t.columns[at], at };
  }
  placeOf(p: Place): [number, number] {
    if (p === 'plant') return [this.site.position.longitude, this.site.position.latitude];
    if (Array.isArray(p)) return p;
    const row = this.table(p.table).rows.find((r) => r.id === p.row);
    if (!row?.at) throw new Error(`${p.table}/${p.row} has no place`);
    return row.at;
  }
  /** Where a row's area stands: its own place, or its country's. */
  at(row: Row): [number, number] | undefined {
    return row.at ?? this.countries().get(row.id)?.at;
  }
  private lands?: Map<string, Row>;
  countries(): Map<string, Row> {
    return (this.lands ??= new Map((this.shelf.tables['world-countries']?.rows ?? []).map((r) => [r.id, r])));
  }
  apart = (row: Row): number => (row.at ? kmBetween(this.placeOf('plant'), row.at) : Infinity);
  /** The rows a group holds, as its table orders them or the largest first. */
  rows(g: Group): Row[] {
    const t = this.table(g.table);
    let rows = g.rows ? g.rows.map((id) => t.rows.find((r) => r.id === id) ?? fail(`${g.table}: no row ${id}`)) : t.rows.filter((r) => !r.apart);
    if (g.within !== undefined) rows = rows.filter((r) => this.apart(r) <= g.within!);
    if (g.in !== undefined) rows = rows.filter((r) => r.in === g.in);
    if (g.but) rows = rows.filter((r) => !g.but!.includes(r.id));
    if (g.top !== undefined && g.column) {
      const { at } = this.column(t, g.column);
      rows = [...rows].sort((a, b) => (b.values[at] ?? -Infinity) - (a.values[at] ?? -Infinity)).slice(0, g.top);
    }
    return rows;
  }

  // ── figures ────────────────────────────────────────────────────────
  figure(id: string): Figure {
    const was = this.held.get(id);
    if (was) return was;
    const def = this.chain.figures[id] ?? fail(`no figure ${id}`);
    if (this.going.has(id)) fail(`${id} rests on itself`);
    this.going.add(id);
    try {
      const f = this.make(id, def);
      this.held.set(id, f);
      return f;
    } finally {
      this.going.delete(id);
    }
  }
  /** The cells shown so far, as they were shown. */
  private cells = new Map<string, Figure>();
  /** What a key opens: a figure of the chain by its name, or a cell by its table, row and column. */
  open(key: string): Figure | null {
    if (key in this.chain.figures) return this.figure(key);
    const [table, row, column] = key.split('/');
    if (!column || !this.shelf.tables[table]?.rows.some((r) => r.id === row) || !this.table(table).columns.some((c) => c.key === column)) return null;
    return this.cells.get(key) ?? this.cell(table, row, column);
  }
  /** One cell as a figure of its own, named by its table, its row and its column. */
  cell(table: string, rowId: string, column: string, show?: Show, says?: string): Figure {
    const t = this.table(table);
    const row = t.rows.find((r) => r.id === rowId) ?? fail(`${table}: no row ${rowId}`);
    const { column: c, at } = this.column(t, column);
    const raw = row.values[at];
    const read: Read = { from: 'table', table: t, id: table, row, column: c, cell: raw };
    const f = this.shown({ id: `${table}/${rowId}/${column}`, mark: 'record', says: says ?? `${row.of ? `${row.of}, ` : ''}${row.name}: ${c.says}`, when: c.when ?? t.when, read, inputs: [], holes: [], since: t.paper.released, undated: t.paper.released === null }, raw, c.unit, show, t.good);
    if (show || !this.cells.has(f.id)) this.cells.set(f.id, f);
    return f;
  }
  private make(id: string, def: FigureDef): Figure {
    const base = { id, says: def.says, inputs: [] as Figure[], holes: [] as string[] };
    if ('cell' in def) {
      const cell = this.cell(...def.cell, def.show, def.says);
      const f = { ...cell, id, when: def.when ?? cell.when };
      this.rawOf.set(f, this.raw(cell));
      return f;
    }
    if ('fact' in def) {
      const f = this.site.facts.find((x) => x.key === def.fact) ?? fail(`the directory has no fact ${def.fact}`);
      const q = [f.quantity, ...(f.more ?? [])][def.n ?? 0] ?? fail(`${def.fact} has no quantity ${def.n ?? 0}`);
      const source = this.site.sources.find((s) => s.id === f.source) ?? null;
      const read: Read = { from: 'words', says: f.says, of: q.measures, quote: f.quote, translated: f.translated, asWritten: q.asWritten, source, locator: f.locator, date: f.date, opened: f.review === 'read in the document' };
      return this.shown({ ...base, mark: markOf(source), when: def.when ?? null, read, since: f.date, undated: f.date === null }, q.value, q.unit, def.show);
    }
    if ('statement' in def) {
      const s = this.statement(def.statement);
      const q = s.figures?.[def.n ?? 0] ?? fail(`${def.statement} has no figure ${def.n ?? 0}`);
      const read = this.words(s);
      return this.shown({ ...base, mark: markOf(read.source), when: def.when ?? null, read: { ...read, of: q.measures, asWritten: q.asWritten }, since: s.date, undated: s.date === null }, q.value, q.unit, def.show);
    }
    return this.work(base, def);
  }
  private work(base: Pick<Figure, 'id' | 'says' | 'inputs' | 'holes'>, def: Extract<FigureDef, { work: unknown }>): Figure {
    const w = def.work;
    const done = (inputs: Figure[], value: number | null, unit: string, sum: string, holes: string[] = []): Figure => {
      const since = inputs.reduce<string | null>((a, f) => latest(a, f.since), null);
      const whens = [...new Set(inputs.flatMap((f) => f.when ?? []))];
      const mark: Mark = def.if || inputs.some((f) => f.mark === 'if') ? 'if' : 'worked';
      return this.shown({ ...base, mark, when: def.when ?? (whens.length === 1 ? whens[0] : null), inputs, holes, sum, since, undated: inputs.some((f) => f.undated), supposes: def.if ?? inputs.find((f) => f.supposes)?.supposes }, value, unit, def.show);
    };
    if ('count' in w) {
      const t = this.table(w.count.table);
      const rows = this.rows(w.count);
      const inputs = rows.map((r) => this.cell(w.count.table, r.id, w.count.column ?? t.columns[0].key));
      const f = done(inputs, rows.length, '', `${rows.length} of the table’s ${t.rows.filter((r) => !r.apart).length} rows${this.rule(w.count)}`);
      f.since = t.paper.released;
      f.undated = t.paper.released === null;
      return f;
    }
    if ('apart' in w) {
      const [a, b] = w.apart.map((p) => this.placeOf(p));
      return done([], kmBetween(a, b), 'km', 'The distance between the two points over a round Earth');
    }
    if ('sum' in w) {
      const inputs = w.sum.flatMap((r) => this.refs(r));
      const full = inputs.filter((f) => f.value !== null);
      const holes = inputs.filter((f) => f.value === null).map((f) => (f.read?.from === 'table' ? f.read.row.name : f.says));
      const unit = this.raw(inputs[0]).unit;
      for (const f of full) if (between(this.raw(f).unit, unit) === null) fail(`${base.id} adds ${f.unit} to ${unit}`);
      const total = full.reduce((a, f) => a + this.raw(f).value! * between(this.raw(f).unit, unit)!, 0);
      const group = w.sum.length === 1 && typeof w.sum[0] === 'object' && 'table' in w.sum[0] ? this.rule(w.sum[0]) : '';
      return done(inputs, full.length ? total : null, unit, `The sum of ${holes.length ? `${full.length} of ${inputs.length} figures` : full.length === 1 ? '1 figure' : `${full.length} figures`}${group}`, holes);
    }
    const [kind, pair] = Object.entries(w)[0] as ['share' | 'ratio' | 'product' | 'less', [Ref, Ref]];
    const inputs = pair.flatMap((r) => this.refs(r));
    if (inputs.length !== 2) fail(`${base.id} takes two figures`);
    const [a, b] = inputs.map((f) => this.raw(f));
    if (a.value === null || b.value === null) return done(inputs, null, '', 'One of the two values is missing from its table');
    const alike = between(b.unit, a.unit);
    const [x, y] = inputs.map((f) => f.words);
    if (kind === 'share' || (kind === 'ratio' && alike !== null)) {
      if (alike === null) fail(`${base.id} divides ${a.unit} by ${b.unit}`);
      const r = a.value / (b.value * alike!);
      return kind === 'share' ? done(inputs, r * 100, '%', `${x} over ${y}`) : done(inputs, r, 'times', `${x} over ${y}`);
    }
    if (kind === 'less') {
      if (alike === null) fail(`${base.id} takes ${b.unit} from ${a.unit}`);
      return done(inputs, a.value - b.value * alike!, a.unit, `${x} less ${y}`);
    }
    if (kind === 'ratio') return done(inputs, a.value / b.value, `${a.unit} per ${b.unit}`, `${x} over ${y}`);
    return done(inputs, a.value * b.value, def.show?.unit ?? `${a.unit} × ${b.unit}`, `${x} times ${y}`);
  }
  /** How a group was chosen, in words. */
  private rule(g: Group): string {
    const t = this.table(g.table);
    return [g.within !== undefined && `, each ${t.row} within ${g.within} km of the plant${t.measured ? `, measured to ${t.measured}` : ''}`, g.but && ', this plant left out'].filter(Boolean).join('');
  }
  private refs(r: Ref): Figure[] {
    if (typeof r === 'string') return [this.figure(r)];
    if ('is' in r) return [this.shown({ id: `=${r.is}`, mark: 'worked', says: r.says, when: null, read: { from: 'given', says: r.says }, inputs: [], holes: [], since: null, undated: false }, r.is, '')];
    const t = this.table(r.table);
    return this.rows(r).map((row) => this.cell(r.table, row.id, r.column ?? t.columns[0].key));
  }
  /** A figure's value before it was shown, in the unit it was read or worked in. */
  private rawOf = new WeakMap<Figure, { value: number | null; unit: string }>();
  raw(f: Figure): { value: number | null; unit: string } {
    return this.rawOf.get(f) ?? fail(`${f.id} has no raw value`);
  }
  private shown(f: Omit<Figure, 'value' | 'unit' | 'number' | 'words'>, value: number | null, unit: string, show?: Show, good?: string): Figure {
    const by = show ? (show.by ?? between(unit, show.unit) ?? 1) : 1;
    const u = show?.unit ?? unit;
    const v = value === null ? null : value * by;
    const number = v === null ? 'unpublished' : numberOf(v, show?.digits);
    const out: Figure = { ...f, value: v, unit: u, number, words: v === null ? 'an unpublished amount' : `${f.holes.length ? 'at least ' : ''}${wordsOf(number, u)}`, si: this.si(value, unit, good) };
    this.rawOf.set(out, { value, unit });
    return out;
  }
  private si(value: number | null, unit: string, good?: string): string | undefined {
    const [by, u] = bareUnit(unit);
    const one = (this.shelf.goods.find((g) => g.id === good)?.si ?? {})[u] ?? COMMON[u];
    if (value === null || !one) return undefined;
    const v = value * by * one.value;
    const [div, word] = v >= 1e6 ? [1e6, 'million '] : v >= 1e4 ? [1e3, 'thousand '] : [1, ''];
    return `${Number((v / div).toPrecision(3)).toLocaleString('en-US')} ${word}${one.unit}`;
  }

  // ── sentences ──────────────────────────────────────────────────────
  statement(key: string): Statement {
    return this.chain.statements.find((s) => s.key === key) ?? fail(`no statement ${key}`);
  }
  words(s: Statement): Extract<Read, { from: 'words' }> {
    const source = this.chain.sources.find((x) => x.id === s.source) ?? this.site.sources.find((x) => x.id === s.source) ?? fail(`${s.key} has no source: ${s.source}`);
    return { from: 'words', says: s.says, of: s.of, quote: s.quote, translated: s.translated, asWritten: '', source, locator: s.locator, date: s.date, opened: !!source.readOn };
  }
  /** What a key names: a statement of the chain, or a fact of the directory. */
  rest(key: string): { mark: 'said' | 'record'; says: string; read: Extract<Read, { from: 'words' }> } {
    if (!key.startsWith('fact:')) {
      const s = this.statement(key);
      const read = this.words(s);
      return { mark: markOf(read.source), says: s.says, read };
    }
    const f = this.site.facts.find((x) => x.key === key.slice(5)) ?? fail(`the directory has no fact ${key.slice(5)}`);
    const source = this.site.sources.find((x) => x.id === f.source) ?? null;
    return { mark: markOf(source), says: f.says, read: { from: 'words', says: f.says, of: f.about, quote: f.quote, translated: f.translated, asWritten: '', source, locator: f.locator, date: f.date, opened: f.review === 'read in the document' } };
  }
  line(l: Line): Spoken {
    const parts: Said[] = [];
    let at = 0;
    for (const m of l.says.matchAll(/\{([\w-]+)(:n)?\}/g)) {
      if (m.index > at) parts.push({ text: l.says.slice(at, m.index) });
      parts.push({ figure: this.figure(m[1]), bare: !!m[2] });
      at = m.index + m[0].length;
    }
    if (at < l.says.length) parts.push({ text: l.says.slice(at) });
    const figures = parts.flatMap((p) => ('figure' in p ? [p.figure] : []));
    const rests = (l.rests ?? []).map((k) => this.rest(k));
    const mark = l.mark ?? heavier([...figures.map((f) => f.mark), ...rests.map((r) => r.mark)]);
    const since = [...figures.map((f) => f.since), ...rests.map((r) => r.read.date)].reduce(latest, null);
    return { mark, parts, rests, since, undated: figures.some((f) => f.undated) || rests.some((r) => r.read.date === null), text: parts.map((p) => ('text' in p ? p.text : p.bare ? p.figure.number : p.figure.words)).join('') };
  }

  // ── who rests on what ──────────────────────────────────────────────
  /** Every sentence of the chain, with where it stands. */
  sentences(): { line: Line; where: string; view: View['id'] | 'card' }[] {
    const out: { line: Line; where: string; view: View['id'] | 'card' }[] = [];
    for (const [side, lines] of Object.entries(this.chain.card)) lines.forEach((line) => out.push({ line, view: 'card', where: { in: 'The card, where it comes from', made: 'The card, what is made here', out: 'The card, where it goes' }[side]! }));
    for (const v of this.chain.views) {
      if (v.tour) out.push({ line: v.tour, view: v.id, where: `The tour: ${v.title}` });
      for (const [title, parts] of [[v.title, v.parts], ...(v.tabs ?? []).map((t) => [t.title, t.parts])] as [string, Part[]][])
        for (const p of parts) for (const line of linesOf(p)) out.push({ line, view: v.id, where: `${title}: ${p.head}` });
    }
    return out;
  }
  private uses(f: Figure, id: string): boolean {
    return f.id === id || f.inputs.some((x) => this.uses(x, id));
  }
  /** What depends on a figure: the sentences that say it or something worked out from it, and the figures between. */
  usedBy(id: string): { sentences: { text: string; where: string; view: View['id'] | 'card'; since: string | null; undated: boolean }[]; figures: Figure[] } {
    const figures = Object.keys(this.chain.figures).map((k) => this.figure(k)).filter((f) => f.id !== id && f.inputs.some((x) => this.uses(x, id)));
    const sentences = this.sentences().flatMap(({ line, where, view }) => {
      const said = this.line(line);
      return said.parts.some((p) => 'figure' in p && this.uses(p.figure, id)) ? [{ text: said.text, where, view, since: said.since, undated: said.undated }] : [];
    });
    return { sentences, figures };
  }
  unknowns(view?: View['id']): Unknown[] {
    return this.chain.unknown.filter((u) => !view || u.views.includes(view));
  }
  /** Every table and document the chain rests on. */
  papers(): { id: string; paper: Paper }[] {
    return Object.entries(this.shelf.tables).map(([id, t]) => ({ id, paper: t.paper }));
  }
}
/** The sentences inside one part of a view. */
export function linesOf(p: Part): Line[] {
  if (p.as === 'lines') return p.lines;
  if (p.as === 'steps') return p.steps.flatMap((s) => s.lines);
  if (p.as === 'stats') return p.stats.map((s) => ({ says: `{${s.figure}} ${s.under}` }));
  if (p.as === 'said') return p.bars.map((b) => ({ says: `${b.label}: {${b.figure}}` }));
  if (p.as === 'split') return [{ says: `{${p.whole}}` }, ...p.slices.map((s) => ({ says: `${s.label}: {${s.figure}}` }))];
  return [];
}
/** Whose word the parts of a view are, for the key that says what each mark means. */
export function marksIn(book: Book, parts: Part[]): Mark[] {
  const out = new Set<Mark>();
  for (const p of parts) {
    if (p.as === 'bars' || p.as === 'series' || p.as === 'months' || p.as === 'ledger') out.add('record');
    for (const l of linesOf(p)) {
      const said = book.line(l);
      out.add(said.mark);
      for (const x of said.parts) if ('figure' in x) out.add(x.figure.mark);
    }
  }
  return [...out];
}
/** The tables and the outlines a chain names. */
export function needsOf(chain: Chain): { tables: string[]; areas: string[] } {
  const [tables, areas] = [new Set<string>(), new Set<string>()];
  const group = (r: unknown) => void (r && typeof r === 'object' && 'table' in r && tables.add((r as Group).table));
  for (const def of Object.values(chain.figures)) {
    if ('cell' in def) tables.add(def.cell[0]);
    if ('work' in def) for (const v of Object.values(def.work)) [v].flat().forEach(group);
  }
  for (const v of chain.views)
    for (const of of [v, ...(v.tabs ?? [])]) {
      for (const p of of.parts) {
        if ('rows' in p) group(p.rows);
        if (p.as === 'ledger') p.columns.forEach((c) => tables.add(c.table));
        if (p.as === 'codes' || p.as === 'months') tables.add(p.table);
      }
      for (const l of of.layers) {
        if ('table' in l) tables.add(l.table);
        // A way runs between two countries, which this list places.
        if (l.as === 'ways') tables.add('world-countries');
        if ('areas' in l) areas.add(l.areas);
      }
    }
  return { tables: [...tables], areas: [...areas] };
}
/** Units with one fixed size, whatever they count. */
const COMMON: Record<string, { value: number; unit: string }> = {
  gallons: { value: 0.003785411784, unit: 'm³' },
  barrels: { value: 0.158987294928, unit: 'm³' },
  acres: { value: 0.40468564224, unit: 'ha' },
  'short tons': { value: 0.90718474, unit: 'tonnes' },
  pounds: { value: 0.00045359237, unit: 'tonnes' },
};
function fail(words: string): never {
  throw new Error(words);
}
