// What the map says about a site from the height of its region: what it takes and makes, how much, and the steps between.
// It unfolds on the way down: each step gains its name, and then the two ends their figures.
import { ArrowRight } from 'lucide-react';
import { still } from '@/lib/motion';
import { plural } from '@/workspace/format';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { madeWord, type ReferenceSite } from '../sites';
import { Glyph } from './Glyph';
import { modelOf } from './models';
import { ask } from './previews';
import { capacityOf, figureOf, type Quoted } from './says';

const Figure = ({ of, testid }: { of: Quoted; testid?: string }) => (
  <span className="st-site-figure" data-testid={testid} data-written={of.q.asWritten}>
    <b data-twin={`figure:${of.fact.key}`}>{of.words}</b> <span>{of.label.toLowerCase()}</span>
  </span>
);

export function SiteCard({ site, size }: { site: ReferenceSite; size: 0 | 1 | 2 }) {
  const c = capacityOf(site);
  const plant = modelOf(site.id)?.plant;
  // A person who has come this close is likely to go in, so the model is asked for now.
  useEffect(() => {
    if (plant) void ask(plant);
  }, [plant]);
  const card = useRef<HTMLSpanElement>(null);
  const was = useRef<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = card.current!;
    const now = { w: el.offsetWidth, h: el.offsetHeight };
    const from = was.current;
    was.current = now;
    if (!from || still()) return;
    // The map measures the card at its own size in this same turn, so it starts to grow just after.
    queueMicrotask(() =>
      el.animate([{ width: `${from.w}px`, height: `${from.h}px`, overflow: 'hidden' }, { width: `${now.w}px`, height: `${now.h}px`, overflow: 'hidden' }], { duration: 220, easing: 'cubic-bezier(0.2, 0.75, 0.2, 1)' }),
    );
  }, [size]);
  const main = site.pathway.filter((s) => s.role !== 'aside');
  const first = figureOf(site, main[0]);
  return (
    <span ref={card} className="st-site-card" data-seat={site.id} data-testid="site-card" data-site={site.id} data-size={size}>
      <span className="of-point-tag">
        {site.feedstockShort} <ArrowRight size={12} className="inline -mt-0.5" aria-hidden /> {madeWord(site.family)}
      </span>
      {c && size < 2 && <Figure of={c} testid="card-figure" />}
      <span className="st-strip">
        {main.map((s) => (
          <span key={s.id}>
            <span data-twin={`sign:${s.id}`}>
              <Glyph job={s.does} size={size ? 26 : 20} />
            </span>
            {size > 0 && <span data-twin={`label:${s.id}`}>{s.label}</span>}
          </span>
        ))}
      </span>
      {size === 2 && (first || c) && (
        <span className="st-site-ends" data-testid="card-ends">
          <span>{first && <Figure of={first} />}</span>
          <span>{c && <Figure of={c} testid="card-figure" />}</span>
        </span>
      )}
      <span className="st-site-open">See the process, {plural(site.sources.length, 'document')}</span>
    </span>
  );
}
