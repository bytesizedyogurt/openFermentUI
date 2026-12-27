// What the map says of a site from the height of its region: what it takes and makes, how much, and the steps between.
import { ArrowRight } from 'lucide-react';
import { plural } from '@/workspace/format';
import { useEffect } from 'react';
import type { ReferenceSite } from '../sites';
import { Glyph } from './Glyph';
import { modelOf } from './models';
import { ask } from './previews';
import { capacityOf } from './says';

export function SiteCard({ site }: { site: ReferenceSite }) {
  const c = capacityOf(site);
  const plant = modelOf(site.id)?.plant;
  // A person who has come this close is likely to go in, so the model is asked for now.
  useEffect(() => {
    if (plant) void ask(plant);
  }, [plant]);
  return (
    <span className="st-site-card" data-seat={site.id} data-testid="site-card" data-site={site.id}>
      <span className="of-point-tag">
        {site.feedstockShort} <ArrowRight size={12} className="inline -mt-0.5" aria-hidden /> ethanol
      </span>
      {c && (
        <span className="st-site-figure" data-testid="card-figure" data-written={c.q.asWritten}>
          <b data-twin={`figure:${c.fact.key}`}>{c.words}</b> {c.label.toLowerCase()}
        </span>
      )}
      <span className="st-strip">
        {site.pathway
          .filter((s) => s.role !== 'aside')
          .map((s) => (
            <span key={s.id} data-twin={`sign:${s.id}`}>
              <Glyph job={s.does} size={20} />
            </span>
          ))}
      </span>
      <span className="st-site-open">See the process, {plural(site.sources.length, 'document')}</span>
    </span>
  );
}
