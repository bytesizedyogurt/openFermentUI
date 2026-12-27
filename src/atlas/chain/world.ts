// Any good and any country, told the way a plant's chain is: a book with one view, made from public tables by what is asked.
// No good and no country is named here; what the lists hold is what there is a page for.
import type { SITES } from '../sites';
import type { Chain, FigureDef, Good, Lead, Line, Part, Row, Show, Table, View } from './types';
import { Book, type Figure, type Shelf } from './work';

/** What a page of the world is asked for: the list of goods, a good, a country, or a good made in a country. */
export type Ask = { goods: true } | { good: string } | { country: string; make?: string };
export const askKey = (a: Ask) => ('goods' in a ? 'goods' : 'good' in a ? `good/${a.good}` : `country/${a.country}${a.make ? `/make/${a.make}` : ''}`);
const id = encodeURIComponent;
export const page = {
  goods: '#/good',
  good: (good: string) => `#/good/${id(good)}`,
  country: (country: string) => `#/country/${id(country)}`,
  make: (country: string, good: string) => `#/country/${id(country)}/make/${id(good)}`,
};
export const pageOf = (a: Ask, figure?: string) => `${'goods' in a ? page.goods : 'good' in a ? page.good(a.good) : a.make ? page.make(a.country, a.make) : page.country(a.country)}${figure ? `?figure=${id(figure)}` : ''}`;

/** The tables a page needs, from the lists alone. */
export function tablesFor(ask: Ask, goods: Good[]): string[] {
  if ('goods' in ask) return [];
  const every = ['world-countries', 'world-sent', 'world-brought', 'world-grown', 'world-traded', 'world-paid'];
  const good = goods.find((g) => g.id === ('good' in ask ? ask.good : ask.make));
  return [...every, ...('good' in ask ? ['world-codes'] : []), ...('country' in ask && !ask.make ? ['world-ways'] : []), ...(good ? [`ways-${good.like ?? good.id}`] : [])];
}

const THE = /^(United |Netherlands|Philippines|Bahamas|Gambia|Maldives|Comoros|Seychelles|Dominican R|Central African R|(Cayman|Cook|Falkland|Faroe|Marshall|Solomon|Northern Mariana|Turks and Caicos|British Virgin|Virgin) I|British Indian|French Southern)/;
export const the = (name: string, first = false) => (THE.test(name) ? `${first ? 'The' : 'the'} ${name}` : name);
/** A name inside a sentence: vitamin B12 keeps its letter. */
export const low = (s: string) => s[0].toLowerCase() + s.slice(1);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** A weight in the size a person would say it in. */
const weight = (tonnes: number): Show => (tonnes >= 1e6 ? { unit: 'million tonnes', digits: tonnes >= 1e8 ? 0 : 1 } : { unit: 'tonnes', digits: tonnes < 10 ? 1 : 0 });
/** Money, counted by its table in thousands. */
const money = (thousand: number): Show => (thousand >= 1e6 ? { unit: 'billion US dollars', digits: 1 } : thousand >= 1e3 ? { unit: 'million US dollars', digits: thousand >= 1e5 ? 0 : 1 } : { unit: 'thousand US dollars', digits: 0 });
const PRICE: Show = { unit: 'US dollars a tonne', by: 1000, digits: 0, why: 'The money is counted in thousands of dollars.' };

export function worldBook(ask: Ask, shelf: Shelf, sites: Pick<(typeof SITES)[number], 'id' | 'name' | 'country' | 'feedstockShort'>[]): Book {
  const { goods, tables } = shelf;
  const goodOf = (g: string) => goods.find((x) => x.id === g) ?? lost(g);
  const figures: Record<string, FigureDef> = {};
  const unknown: Chain['unknown'] = [];
  const made = (name: string, key: string, at: [number, number], view: Pick<View, 'title' | 'layers' | 'parts' | 'opens'>) =>
    new Book({ site: key, edition: '1', sources: [], statements: [], figures, card: { in: [], made: [], out: [] }, views: [{ id: 'industry', ...view }], unknown, differ: [] }, { id: key, name, facts: [], sources: [], position: { longitude: at[0], latitude: at[1] } }, shelf);
  const WORLD = { box: [-125, -42, 158, 62] as [number, number, number, number] };

  if ('goods' in ask) {
    const group = (kind: Good['kind'], head: string): Part => ({ as: 'leads', head, leads: goods.filter((g) => g.kind === kind).map((g) => ({ to: page.good(g.id), label: g.name })).sort((a, b) => a.label.localeCompare(b.label)) });
    return made('Goods', 'goods', [0, 20], { title: 'Goods', opens: WORLD, layers: [], parts: [group('crop', 'Grown'), group('part', 'Taken from a crop, or left over'), group('made', 'Made')] });
  }

  // ── reading the tables ───────────────────────────────────────────────
  const table = (name: string): Table => tables[name] ?? lost(name);
  const at = (t: Table, column: string) => t.columns.findIndex((c) => c.key === column);
  const cell = (name: string, row: string, column: string): number => {
    const t = table(name);
    return t.rows.find((r) => r.id === row)?.values[at(t, column)] ?? 0;
  };
  const largest = (name: string, column: string, n: number): Row[] => {
    const t = table(name);
    const i = at(t, column);
    return i < 0 ? [] : [...t.rows].filter((r) => r.values[i]).sort((a, b) => b.values[i]! - a.values[i]!).slice(0, n);
  };
  const lands = new Map(table('world-countries').rows.map((r) => [r.id, r]));
  const years = table('world-traded').rows.map((r) => r.id);
  const [early, year] = [years[0], years[years.length - 1]];
  const grows = (g: string) => at(table('world-grown'), g) >= 0;
  /** What the world grew of a good, sent abroad, and paid for what crossed a border. */
  const whole = (g: string) => {
    const word = low(goodOf(g).name);
    figures[`${g}-traded`] = { says: `${cap(word)} that crossed a border`, cell: ['world-traded', year, g], show: weight(cell('world-traded', year, g)) };
    if (grows(g)) figures[`${g}-grown`] = { says: `${cap(word)} the world ${goodOf(g).kind === 'crop' ? 'grew' : 'made'}`, work: { sum: [{ table: 'world-grown', column: g }] }, show: weight(table('world-grown').rows.reduce((n, r) => n + (r.values[at(table('world-grown'), g)] ?? 0), 0)) };
  };
  /** One country's part of a sum over the world. */
  const part = (key: string, says: string, name: string, row: string, g: string, of: 'grown' | 'traded') => {
    figures[`${key}-part`] = { says, work: { share: [{ table: name, column: g, rows: [row] }, `${g}-${of}`] }, show: { unit: '%', digits: 0 } };
  };
  const bars = (head: string, name: string, column: string, rows: Row[], fold: number, of: (v: number) => Show = weight): Part[] => (rows.length ? [{ as: 'bars', head, note: table(name).when, rows: { table: name, column, rows: rows.map((r) => r.id) }, show: of(rows[Math.min(fold, rows.length) - 1].values[at(table(name), column)]!), fold }] : []);

  // ── a good ───────────────────────────────────────────────────────────
  if ('good' in ask) {
    const asked = goodOf(ask.good);
    const g = asked.like ?? asked.id;
    const good = goodOf(g);
    const word = low(good.name);
    whole(g);
    const [growers, senders, buyers] = (['world-grown', 'world-sent', 'world-brought'] as const).map((n) => largest(n, g, 12));
    const lines: Line[] = [];
    const verb = good.kind === 'crop' ? 'grew' : 'made';
    if (growers.length) {
      const a = growers[0];
      figures.grower = { says: `${cap(word)} ${verb === 'grew' ? 'grown' : 'made'} in ${the(a.name)}`, cell: ['world-grown', a.id, g], show: weight(cell('world-grown', a.id, g)) };
      part('grower', `Part of the world’s ${word} ${verb === 'grew' ? 'grown' : 'made'} in ${the(a.name)}`, 'world-grown', a.id, g, 'grown');
      lines.push({ says: `The world ${verb} {${g}-grown} of ${word} in ${year}. ${the(a.name, true)} ${verb} the most: {grower}, or {grower-part} of it.` });
    }
    if (growers.length && good.kind === 'crop' && !good.hsNote?.includes('chips')) {
      figures.crossed = { says: `Part of the ${word} grown that crossed a border`, work: { share: [`${g}-traded`, `${g}-grown`] }, show: { unit: '%', digits: cell('world-traded', year, g) / table('world-grown').rows.reduce((n, r) => n + (r.values[at(table('world-grown'), g)] ?? 0), 0) < 0.01 ? 2 : 0 } };
      lines.push({ says: `{${g}-traded} crossed a border as ${word}: {crossed} of what was grown.` });
    } else lines.push({ says: `{${g}-traded} of ${word} crossed a border in ${year}.` });
    for (const [key, rows, name, role] of [['sender', senders, 'world-sent', 'seller'], ['buyer', buyers, 'world-brought', 'buyer']] as const) {
      const a = rows[0];
      figures[key] = { says: `${cap(word)} ${role === 'seller' ? 'sent abroad by' : 'brought into'} ${the(a.name)}`, cell: [name, a.id, g], show: weight(cell(name, a.id, g)) };
      part(key, `Part of the ${word} traded that ${the(a.name)} ${role === 'seller' ? 'sent' : 'brought in'}`, name, a.id, g, 'traded');
      lines.push({ says: `The largest ${role} was ${the(a.name)}, with {${key}}, or {${key}-part} of the trade.` });
    }
    const paid = (y: string) => ({ says: `Paid for ${word} that crossed a border in ${y}`, cell: ['world-paid', y, g] as [string, string, string], show: money(cell('world-paid', y, g)), when: y });
    const price = (y: string) => ({ says: `What a tonne of ${word} was worth at the border in ${y}`, work: { ratio: [{ table: 'world-paid', column: g, rows: [y] }, { table: 'world-traded', column: g, rows: [y] }] as [never, never] }, show: PRICE, when: y });
    Object.assign(figures, { paid: paid(year), price: price(year), 'price-early': price(early) });
    lines.push({ says: `What crossed a border in ${year} was worth {paid}, about {price}. In ${early} a tonne was worth {price-early:n}.` });
    const ways = largest(`ways-${g}`, 'tonnes', 14);
    const views = (asked.seen ?? []).map((v): Lead => {
      const [s, view] = v.split('/');
      const site = sites.find((x) => x.id === s) ?? lost(v);
      return { to: `#/site/${v}`, label: site.name, note: cap(view) };
    });
    return made(asked.name, `good/${asked.id}`, [0, 20], {
      title: asked.name,
      opens: WORLD,
      layers: [
        ...(growers.length ? [{ as: 'rounds' as const, table: 'world-grown', column: g, show: weight(growers[0].values[at(table('world-grown'), g)]!), key: `${cap(word)} ${verb === 'grew' ? 'grown' : 'made'}, ${year}`, rows: largest('world-grown', g, 24).map((r) => r.id) }] : []),
        { as: 'ways', table: `ways-${g}`, column: 'tonnes', show: weight(ways[0].values[0]!), key: `The ${ways.length} heaviest ways between two countries, ${year}`, rows: ways.map((r) => r.id) },
      ],
      parts: [
        { as: 'lines', head: 'In short', note: asked.like ? `counted with ${word}` : undefined, lines },
        ...bars(good.kind === 'crop' ? 'Who grows it' : 'Who makes it', 'world-grown', g, growers, 5),
        ...bars('Who sends it abroad', 'world-sent', g, senders, 5),
        ...bars('Who brings it in', 'world-brought', g, buyers, 5),
        ...bars('The heaviest ways', `ways-${g}`, 'tonnes', ways, 5),
        ...(views.length ? [{ as: 'leads' as const, head: 'At the plants here', leads: views }] : []),
        { as: 'codes', head: 'What the customs codes hold', table: 'world-codes', good: g, note: asked.hsNote ?? good.hsNote },
      ],
    });
  }

  // ── a country, and a good made in it ─────────────────────────────────
  const land = lands.get(ask.country) ?? lost(ask.country);
  const c = land.id;
  const name = the(land.name);
  const counted = goods.filter((g) => !g.like);
  const SIDES = [['world-grown', 'grown'], ['world-sent', 'traded'], ['world-brought', 'traded']] as const;
  /** The largest part of the world's that a country grows, sends or brings in of a good. */
  const weighs = (g: Good) =>
    SIDES.map(([t, of]) => {
      if (at(table(t), g.id) < 0) return { t, of, part: 0 };
      const all = t === 'world-grown' ? table(t).rows.reduce((n, r) => n + (r.values[at(table(t), g.id)] ?? 0), 0) : cell('world-traded', year, g.id);
      return { t, of, part: cell(t, c, g.id) / all };
    }).reduce((a, b) => (b.part > a.part ? b : a));
  const sorted = (of: Good[], least: number) => of.map((g) => ({ g, w: weighs(g) })).filter(({ w }) => w.part > least).sort((a, b) => b.w.part - a.w.part);
  const COLUMNS = [{ table: 'world-grown', label: 'Grown or made' }, { table: 'world-sent', label: 'Sent abroad' }, { table: 'world-brought', label: 'Brought in' }];
  const point = land.at!;

  if (ask.make) {
    const asked = goodOf(ask.make);
    const g = asked.like ?? asked.id;
    const word = low(goodOf(g).name);
    whole(g);
    const ways = table(`ways-${g}`);
    const sellers = ways.rows.filter((r) => r.in === c).sort((a, b) => b.values[0]! - a.values[0]!);
    const [came, went] = [cell('world-brought', c, g), cell('world-sent', c, g)];
    const lines: Line[] = [];
    if (came) figures.came = { says: `${cap(word)} brought into ${name}`, cell: ['world-brought', c, g], show: weight(came) };
    if (went) figures.went = { says: `${cap(word)} sent abroad by ${name}`, cell: ['world-sent', c, g], show: weight(went) };
    if (came) lines.push({ says: `${cap(name)} brought in {came} of ${word} in ${year}${went ? ' and sent {went} abroad' : ''}.` });
    else if (went) lines.push({ says: `${cap(name)} sent {went} of ${word} abroad in ${year}. The trade record shows none coming in.` });
    if (sellers.length) {
      const s = sellers[0];
      const from = the(lands.get(s.id.split('-')[0])!.name);
      figures.seller = { says: `${cap(word)}, ${s.name}`, cell: [`ways-${g}`, s.id, 'tonnes'], show: weight(s.values[0]!) };
      figures['seller-price'] = { says: `What a tonne from ${from} was worth at the border`, work: { ratio: [{ table: `ways-${g}`, column: 'paid', rows: [s.id] }, { table: `ways-${g}`, column: 'tonnes', rows: [s.id] }] }, show: PRICE };
      lines.push({ says: `The largest seller was ${from}, with {seller} at about {seller-price}.` });
    }
    figures.price = { says: `What a tonne of ${word} was worth at any border`, work: { ratio: [{ table: 'world-paid', column: g, rows: [year] }, { table: 'world-traded', column: g, rows: [year] }] }, show: PRICE };
    lines.push({ says: `Over every border, {${g}-traded} changed country at about {price}.` });
    if (came) {
      figures.tenth = { says: `${cap(word)} a works would make to stand in for a tenth of what ${name} brings in`, work: { product: ['came', { is: 0.1, says: 'a tenth' }] }, show: { unit: 'tonnes', by: 1, digits: came < 100 ? 1 : 0 }, if: `One works makes a tenth of the ${word} ${name} brought in during ${year}.` };
      lines.push({ says: `If one works made a tenth of what came in, it would make {tenth} a year.` });
    }
    const starts = sorted(counted.filter((x) => x.kind !== 'made'), 0);
    const settles: [string, string, string][] = [
      ['who', `Who makes ${word} in ${name} today, and how much?`, 'A list of works from a ministry, a trade body or a firm’s own page. No open table counts it for every country.'],
      ['from', `Which crop or by-product here would it be made from, and at what yield?`, 'A paper on that feedstock, or a run of a model with that feedstock’s own composition.'],
      ['buys', 'Who would buy it, and in which quality?', 'A buyer’s own specification or a contract.'],
      ['runs', 'What do power, steam and water cost where the works would stand?', 'A published tariff, or an offer from a supplier.'],
    ];
    settles.forEach(([key, asks, how]) => unknown.push({ id: key, asks, settles: how, views: ['industry'] }));
    return made(`${asked.name} in ${name}`, askKey(ask), point, {
      title: `Making ${low(asked.name)} in ${name}`,
      opens: sellers.length ? { box: around([point, ...sellers.slice(0, 5).map((r) => lands.get(r.id.split('-')[0])!.at!)]) } : { km: 5000 },
      layers: sellers.length ? [{ as: 'ways', table: `ways-${g}`, column: 'tonnes', show: weight(sellers[0].values[0]!), key: `${cap(word)} brought in, ${year}`, rows: sellers.slice(0, 5).map((r) => r.id) }] : [],
      parts: [
        { as: 'lines', head: 'What it would stand in for', lines },
        ...bars(`Who sells it to ${name}`, `ways-${g}`, 'tonnes', sellers, 5),
        ...bars('Who sends it abroad', 'world-sent', g, largest('world-sent', g, 8), 5),
        { as: 'ledger', head: `What there is to start from in ${name}`, note: `${year}, tonnes`, columns: COLUMNS, row: c, goods: starts.map((x) => x.g.id), fold: 8 },
        { as: 'leads', head: 'More', leads: [{ to: page.good(asked.id), label: `${asked.name} across the world` }, { to: page.country(c), label: `What ${name} grows, sends and brings in` }] },
      ],
    });
  }

  const all = sorted(counted, 1 / 5000);
  const top = all.slice(0, 3);
  for (const { g, w } of top) {
    whole(g.id);
    const did = w.t === 'world-grown' ? (g.kind === 'crop' ? 'grown' : 'made') : w.t === 'world-sent' ? 'sent abroad' : 'brought in';
    figures[`top-${g.id}`] = { says: `Part of the world’s ${w.t === 'world-grown' ? '' : 'trade in '}${low(g.name)} ${did} by ${name}`, work: { share: [{ table: w.t, column: g.id, rows: [c] }, `${g.id}-${w.of}`] }, show: { unit: '%', digits: w.part < 0.01 ? 2 : w.part < 0.1 ? 1 : 0 } };
  }
  const under = ({ g, w }: (typeof top)[number]) => (w.t === 'world-grown' ? `of the world’s ${low(g.name)} was ${g.kind === 'crop' ? 'grown' : 'made'} here` : `of the ${low(g.name)} traded was ${w.t === 'world-sent' ? 'sent from' : 'brought in'} here`);
  const mine = table('world-ways').rows.filter((r) => r.id.split('-').slice(-2).includes(c)).sort((a, b) => b.values[1]! - a.values[1]!).slice(0, 10);
  const brings = counted.filter((g) => g.kind === 'made').map((g) => ({ g, v: cell('world-brought', c, g.id), part: cell('world-brought', c, g.id) / cell('world-traded', year, g.id) })).filter((x) => x.v > 0).sort((a, b) => b.part - a.part);
  const words = (v: number) => {
    const s = weight(v);
    return `${(v / (s.unit === 'million tonnes' ? 1e6 : 1)).toLocaleString('en-US', { maximumFractionDigits: s.digits })} ${s.unit}`;
  };
  const plants = sites.filter((s) => s.country === land.name);
  const ends = mine.flatMap((r) => r.id.split('-').slice(-2)).flatMap((x) => lands.get(x)?.at ?? []);
  return made(land.name, askKey(ask), point, {
    title: cap(name),
    opens: ends.length ? { box: around([point, ...pairs(ends)]) } : { km: 4000 },
    layers: mine.length ? [{ as: 'ways', table: 'world-ways', column: 'paid', show: money(mine[0].values[1]!), key: `The ways worth most, ${year}`, rows: mine.map((r) => r.id) }] : [],
    parts: [
      ...(top.length ? [{ as: 'stats' as const, head: 'Where it weighs most', note: year, stats: top.map((x) => ({ figure: `top-${x.g.id}`, under: under(x) })) }] : []),
      { as: 'ledger', head: 'What it grows, sends and brings in', note: `${year}, tonnes`, columns: COLUMNS, row: c, goods: all.map((x) => x.g.id), fold: 10 },
      ...bars('The ways worth most', 'world-ways', 'paid', mine, 5, money),
      ...(plants.length ? [{ as: 'leads' as const, head: 'Plants here', leads: plants.map((s) => ({ to: `#/site/${s.id}`, label: s.name, note: s.feedstockShort })) }] : []),
      ...(brings.length ? [{ as: 'leads' as const, head: 'What would it take to make this here?', note: 'goods it brings in', leads: brings.map(({ g, v }) => ({ to: page.make(c, g.id), label: g.name, note: `${words(v)} brought in` })), fold: 6 }] : []),
    ],
  });
}
const pairs = (flat: number[]): [number, number][] => Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i], flat[2 * i + 1]]);
/** The box that holds every place, going the shorter way round the Earth from the first. */
function around(at: [number, number][]): [number, number, number, number] {
  const from = at[0][0];
  const xs = at.map(([x]) => ((x - from + 540) % 360) - 180);
  const ys = at.map(([, y]) => y);
  const turn = (x: number) => ((x + from + 540) % 360) - 180;
  return [turn(Math.min(...xs) - 6), Math.max(-60, Math.min(...ys) - 6), turn(Math.max(...xs) + 6), Math.min(75, Math.max(...ys) + 6)];
}
const lost = (what: string): never => {
  throw new Error(`nothing goes by the name ${what}`);
};

/** Where a figure leads: its countries and its good, each on its own page. */
export function leadsOf(book: Book, f: Figure): Lead[] {
  if (f.read?.from !== 'table') return [];
  const { table: t, row, column, id: name } = f.read;
  const good = t.good ?? (name.startsWith('world-') ? column.key : undefined);
  const known = good && book.shelf.goods.find((g) => g.id === good);
  const lands = book.countries();
  const of = name.startsWith('ways-') || name === 'world-ways' ? row.id.split('-').slice(-2) : [row.id];
  return [...of.flatMap((x) => lands.get(x) ?? []).map((r) => ({ to: page.country(r.id), label: `What ${the(r.name)} grows, sends and brings in` })), ...(known ? [{ to: page.good(known.id), label: `${known.name} across the world` }] : [])];
}
