// What the directory says of where things come from and go to, as the map draws it and as a person reads it.
import type { MapReach } from '../contract';
import { SITES, siteOf, type Reach, type ReferenceSite } from '../sites';
import { Evidence } from './Evidence';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const BY = { road: 'by road', rail: 'by rail', sea: 'by sea', pipe: 'by pipe', belt: 'by belt' };
const saysOf = (r: Reach) => [cap(r.what), r.by?.map((b) => BY[b]).join(' and '), r.past].filter(Boolean).join(', ');

export const reachOf = (site: ReferenceSite): MapReach[] =>
  site.reach.flatMap((r) => {
    if (r.draw.as === 'words') return [];
    const { places } = r.draw;
    const via = r.draw.as === 'places' && r.draw.via ? [r.draw.via] : [];
    return places.map((p, i) => ({
      id: `${site.id}/${r.id}${i || ''}`,
      point: site.id,
      way: r.way,
      name: `${r.way === 'in' ? 'From' : 'To'} ${p.name.replace(/^The /, 'the ')}`,
      says: saysOf(r),
      path: r.way === 'in' ? [p, ...via, site.position] : [site.position, ...via, p],
      at: p,
      band: r.draw.as === 'between',
      past: !!r.past,
    }));
  });
export const REACH: MapReach[] = SITES.flatMap(reachOf);
/** The plant and every place its statements name on one side. */
export const placesOf = (site: ReferenceSite, way: Reach['way']) => [site.position, ...reachOf(site).filter((r) => r.way === way).map((r) => r.at)];

/** What stands beside a far end: the statement, its words, its source, and where the dot stands. */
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
      <p className="text-[13.5px] leading-[19px] text-ink-soft">{r.draw.as === 'between' ? 'The stretch joins two places. The roads between them are unpublished.' : 'The line joins two places. The way taken between them is unpublished.'}</p>
    </div>
  );
}
