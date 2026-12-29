// What the directory says about where things come from and go to, as the map draws it and as a person reads it.
import type { MapReach } from '../contract';
import { SITES, siteOf, type Reach, type ReferenceSite } from '../sites';
import { Evidence } from './Evidence';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const BY = { road: 'by road', rail: 'by rail', sea: 'by sea', pipe: 'by pipeline', belt: 'by conveyor' };
/** What travels, whose it is where the statement speaks of the whole company, and how and when. */
const whatOf = (site: ReferenceSite, r: Reach) => cap(site.facts.find((f) => f.key === r.fact)?.about === 'company' ? `the company’s ${r.what}` : r.what);
const howOf = (r: Reach) => [r.by?.map((b) => BY[b]).join(' and '), r.past].filter(Boolean).join(', ');
const saysOf = (site: ReferenceSite, r: Reach) => [whatOf(site, r), howOf(r)].filter(Boolean).join(', ');
const nameOf = (name: string) => name.replace(/^The /, 'the ');
const andOf = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0]);

export const reachOf = (site: ReferenceSite): MapReach[] =>
  site.reach.flatMap((r) => {
    if (r.draw.as === 'words') return [];
    const { places } = r.draw;
    const via = r.draw.as === 'places' && r.draw.via ? [r.draw.via] : [];
    return places.map((p, i) => ({
      id: `${site.id}/${r.id}${i || ''}`,
      point: site.id,
      way: r.way,
      name: `${r.way === 'in' ? 'From' : 'To'} ${nameOf(p.name)}`,
      says: saysOf(site, r),
      path: r.way === 'in' ? [p, ...via, site.position] : [site.position, ...via, p],
      at: p,
      band: r.draw.as === 'between',
      past: !!r.past,
    }));
  });
export const REACH: MapReach[] = SITES.flatMap(reachOf);
/** The day the statement behind a shape came out. */
export const reachDate = (id: string): string | null => {
  const [siteId, reachId] = id.split('/');
  const site = siteOf(siteId);
  const r = site?.reach.find((x) => reachId.replace(/\d+$/, '') === x.id);
  return site?.facts.find((f) => f.key === r?.fact)?.date ?? null;
};
/** The plant and every place its statements name on one side. */
export const placesOf = (site: ReferenceSite, way: Reach['way']) => [site.position, ...reachOf(site).filter((r) => r.way === way).map((r) => r.at)];

/** One side of a plant in a sentence: every place its documents name, each with how and when. Where they name none, what they
 *  say of it, and that the place is an open question. */
export function sideSaid(site: ReferenceSite, way: Reach['way']): string | null {
  const mine = site.reach.filter((r) => r.way === way);
  const alike = new Map<string, { what: string; how: string; names: string[] }>();
  for (const r of mine) {
    if (r.draw.as === 'words') continue;
    const [what, how] = [whatOf(site, r), howOf(r)];
    const one = alike.get(`${what}|${how}`) ?? { what, how, names: [] };
    one.names.push(...r.draw.places.map((p) => nameOf(p.name)));
    alike.set(`${what}|${how}`, one);
  }
  const all = [...alike.values()].map((g, i) => `${i ? g.what[0].toLowerCase() + g.what.slice(1) : g.what} ${way === 'in' ? 'from' : 'to'} ${andOf(g.names)}${g.how ? `, ${g.how}` : ''}`);
  if (all.length) return `${all.join(all.length > 1 && all.some((x) => x.includes(',')) ? ', and ' : ' and ')}.`;
  const none = way === 'out' ? /name no destination/ : /no place of origin/;
  const open = site.open.some((o) => none.test(o));
  if (!mine.length && !open) return null;
  return [mine[0] && `${mine[0].short}.`, open && (way === 'out' ? 'The documents do not give a destination.' : 'The documents do not give an origin.')].filter(Boolean).join(' ');
}

/** What is alongside a far end: the statement, its words, its source, and where the dot stands. */
export function ReachWords({ id }: { id: string }) {
  const [siteId, reachId] = id.split('/');
  const site = siteOf(siteId);
  const r = site?.reach.find((x) => reachId.replace(/\d+$/, '') === x.id);
  if (!site || !r || r.draw.as === 'words') return null;
  const notes = [...r.draw.places, ...(r.draw.as === 'places' && r.draw.via ? [r.draw.via] : [])].flatMap((p) => p.note ?? []);
  return (
    <div className="space-y-2">
      <Evidence site={site} fact={r.fact} />
      {notes.map((n) => (
        <p key={n} className="text-[13.5px] leading-[19px] text-ink-soft">
          {n}
        </p>
      ))}
      <p className="text-[13.5px] leading-[19px] text-ink-soft">{r.draw.as === 'between' ? 'This line joins two documented places. The route between them is not published.' : 'This line joins two documented places. The route between them is not published.'}</p>
    </div>
  );
}
