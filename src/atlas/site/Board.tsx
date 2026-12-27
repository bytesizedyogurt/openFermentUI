// The published process of a site as a flow diagram, and under each step the units of a general model that do the same job.
// The two lanes share no number, bar or scale: what is published stands in ink with a solid edge, what is modelled in
// violet with a dashed one.
import { HelpCircle } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { plural } from '@/workspace/format';
import { Equipment, EQUIPMENT, EquipmentDefs } from '@/workspace/Equipment';
import { hasChain } from '../chain';
import { familyWord, type PathwayStep, type ReferenceSite } from '../sites';
import { Mark } from '../map/Mark';
import { Glyph } from './Glyph';
import { cellsOf, into, to, type Cell } from './ladder';
import { JOB_WORDS, type BesideModel } from './models';
import type { Held } from './previews';
import { figureOf, sourcesOf, wholeAsks } from './says';

export function Board({ site, model, held, children }: { site: ReferenceSite; model: BesideModel | null; held: Held | null; children: ReactNode }) {
  const main = site.pathway.filter((s) => s.role !== 'aside');
  const asides = site.pathway.filter((s) => s.role === 'aside');
  const [asked, setAsked] = useState(false);
  const whole = wholeAsks(site);
  const cells = model && held?.preview ? cellsOf(site, model, held.preview) : null;
  const rest = cells?.rest ?? [];
  const cols = { '--cols': main.length } as CSSProperties;
  return (
    <div className="st-board" data-scrolls="">
      <EquipmentDefsOnce />
      <div className="st-title">
        <div>
          <h2 tabIndex={-1} data-heading className="outline-none st-named">
            <span className="st-named-mark" data-twin="mark">
              <Mark family={site.family} size={26} />
            </span>
            <span data-twin="title">{site.name}</span>
          </h2>
          <p>
            {site.place}. {familyWord(site.family)} from {site.feedstockShort.toLowerCase()}.
          </p>
        </div>
        {whole.length > 0 && (
          <div className="st-whole">
            <button type="button" className="st-asks" aria-expanded={asked} onClick={() => setAsked(!asked)} data-testid="board-asks">
              <HelpCircle size={15} aria-hidden /> {plural(whole.length, 'open question')} about the plant
            </button>
            {asked && (
              <ul className="of-float" data-testid="board-questions">
                {whole.map((i) => (
                  <li key={i} data-ask={i}>
                    {site.open[i]}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <section className="st-lane" data-lane="published" aria-label="Published" data-testid="lane-published">
        <h3>
          Published <span>What the documents say</span>
        </h3>
        <ol className="st-row" style={cols}>
          {main.map((s, i) => (
            <li key={s.id} data-first={i === 0 || undefined} style={{ '--i': i } as CSSProperties}>
              <Block site={site} step={s} />
              <div className="st-under">
                {asides
                  .filter((a) => a.beside?.step === s.id)
                  .map((a) => (
                    <Aside key={a.id} site={site} step={a} />
                  ))}
                {(s.role === 'source' && i === 0) || (s.role === 'product' && i === main.length - 1) ? <Reaches site={site} step={s} way={i === 0 ? 'in' : 'out'} /> : null}
              </div>
            </li>
          ))}
        </ol>
        {asides.some((a) => !a.beside?.step) && (
          <div className="st-serves">
            {asides
              .filter((a) => !a.beside?.step)
              .map((a) => (
                <Aside key={a.id} site={site} step={a} />
              ))}
          </div>
        )}
      </section>

      {model && (
        <section className="st-lane" data-lane="model" aria-label="Example model" data-testid="lane-model">
          <h3>
            Example model <span>{model.name}, from the BioSTEAM library. A general model that describes no facility.</span>
          </h3>
          <p className="st-fit" data-testid="fit">
            <b>{model.fit}</b> {model.why}
          </p>
          {cells ? (
            <>
              <ol className="st-row" style={cols}>
                {main.map((s, i) => (
                  <li key={s.id} style={{ '--i': i } as CSSProperties}>
                    <Modelled site={site} step={s} cell={cells.under.get(s.id)!} />
                  </li>
                ))}
              </ol>
              {rest.length > 0 && (
                <div className="st-more" data-testid="model-rest">
                  <span>In the model, unpublished for this plant</span>
                  {rest.map((c) => (
                    <button key={c.job} type="button" className="st-chip" onClick={() => into(to.model(site.id, { job: c.job }))} data-into={to.model(site.id, { job: c.job })} data-label={JOB_WORDS[c.job].toLowerCase()} data-testid="model-extra" data-job={c.job}>
                      {JOB_WORDS[c.job]} · {plural(c.units.length, 'unit')}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <Waiting held={held} />
          )}
        </section>
      )}
      {children}
    </div>
  );
}

/** The equipment's shades, once in the page however many drawings stand on it. */
export const EquipmentDefsOnce = () => (
  <svg width={0} height={0} className="absolute" aria-hidden>
    <defs>
      <EquipmentDefs />
    </defs>
  </svg>
);

function Asks({ step }: { step: PathwayStep }) {
  const n = step.asks?.length ?? 0;
  return n ? (
    <span className="st-pin" title={plural(n, 'open question')} data-testid="block-asks" data-asks={step.asks!.join()}>
      <HelpCircle size={14} aria-hidden /> {n}
      <span className="sr-only"> {n === 1 ? 'open question' : 'open questions'}</span>
    </span>
  ) : null;
}

function Block({ site, step }: { site: ReferenceSite; step: PathwayStep }) {
  const f = figureOf(site, step);
  const hash = to.step(site.id, step.id);
  return (
    <button type="button" className="st-block" data-role={step.role} data-into={hash} data-label={step.label} onClick={() => into(hash)} data-testid="board-step" data-step={step.id}>
      <span className="st-block-top">
        <span data-twin={`sign:${step.id}`}>
          <Glyph job={step.does} />
        </span>
        <Asks step={step} />
      </span>
      <span className="st-block-name" data-twin={`label:${step.id}`}>{step.label}</span>
      <span className="st-block-words">{step.words}</span>
      {f && (
        <span className="st-figure" data-testid="figure" data-fact={f.fact.key} data-written={f.q.asWritten}>
          <b data-twin={`figure:${f.fact.key}`}>{f.words}</b>
          <span>{f.label}</span>
        </span>
      )}
      <span className="st-sources">{plural(sourcesOf(site, step), 'source')}</span>
    </button>
  );
}

/** Where the feedstock comes from, or where the product goes, each as its statement has it. It opens that side of the plant's
 *  chain on the map, or its statement where no chain is drawn. */
function Reaches({ site, step, way }: { site: ReferenceSite; step: PathwayStep; way: 'in' | 'out' }) {
  const mine = site.reach.filter((r) => r.way === way && step.facts.includes(r.fact));
  const drawn = hasChain(site.id);
  const sources = new Set(mine.map((r) => site.facts.find((f) => f.key === r.fact)?.source)).size;
  const hash = to.step(site.id, step.id);
  const label = way === 'in' ? 'From' : 'To';
  return (
    <button type="button" className="st-reach" data-way={way} onClick={() => into(drawn ? to.view(site.id, way === 'in' ? 'supply' : 'markets') : hash)} data-testid={`board-${way === 'in' ? 'from' : 'to'}`} data-drawn={drawn || undefined}>
      <b>
        <Glyph job={way === 'in' ? 'land' : 'destination'} size={16} /> {label}
      </b>
      {mine.length ? mine.map((r) => <span key={r.id}>{r.short}{r.past ? `, ${r.past}` : ''}</span>) : <span>Its documents name no place.</span>}
      <span className="st-sources">
        {[mine.length ? plural(sources, 'source') : 'An open question', drawn && 'Show on the map'].filter(Boolean).join(' · ')}
      </span>
    </button>
  );
}

function Aside({ site, step }: { site: ReferenceSite; step: PathwayStep }) {
  const hash = to.step(site.id, step.id);
  const way = step.beside?.step ? (step.beside.way === 'out' ? 'Leaves here' : 'Joins here') : 'Serves the whole plant';
  return (
    <button type="button" className="st-aside" data-way={step.beside?.way} data-into={hash} data-label={step.label} onClick={() => into(hash)} data-testid="board-step" data-step={step.id}>
      <span className="st-aside-way">
        {way} <Asks step={step} />
      </span>
      <span className="font-semibold">{step.label}</span>
    </button>
  );
}

function Modelled({ site, step, cell }: { site: ReferenceSite; step: PathwayStep; cell: Cell }) {
  if (!cell.units.length)
    return (
      <p className="st-none" data-testid="model-none">
        The model has no such step.
      </p>
    );
  const hash = to.model(site.id, { job: cell.jobs[cell.jobs.length - 1] });
  const first = cell.units[0];
  const e = EQUIPMENT[first.symbol];
  return (
    <button type="button" className="st-cell" data-into={hash} data-label={`${step.label.toLowerCase()} in the model`} onClick={() => into(hash)} data-testid="model-cell" data-step={step.id} data-units={cell.units.length}>
      <svg viewBox={`-4 -4 ${e.w + 8} ${e.h + 8}`} className="of-sheet st-art" aria-hidden>
        <Equipment symbol={first.symbol} detail="plain" />
      </svg>
      <span className="st-cell-words">
        <b>{plural(cell.units.length, 'unit')}</b>
        <span>{first.type}</span>
        <span className="st-tags">
          {cell.units.slice(0, 3).map((u) => (
            <i key={u.id}>{u.id}</i>
          ))}
        </span>
      </span>
    </button>
  );
}

/** What stands in the model's place until it is here: how long it has taken, or why it cannot come. */
export function Waiting({ held }: { held: Held | null }) {
  const [, tick] = useState(0);
  const going = held?.status === 'building';
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [going]);
  if (!held || held.status === 'asking') return <p className="st-waiting" role="status" data-testid="model-wait" data-status="asking">Asking for the model.</p>;
  if (held.status === 'silent' || held.status === 'unavailable')
    return (
      <p className="st-waiting" role="status" data-testid="model-wait" data-status={held.status}>
        {held.status === 'silent' ? 'The model waits for the openFerment service, which is out of reach. What is published stands here without it.' : held.words}
      </p>
    );
  const s = Math.max(0, Math.round((performance.now() - held.since) / 1000));
  return (
    <div className="st-waiting" role="status" data-testid="model-wait" data-status="building">
      <p>
        The simulator is building this model, <span className="font-num">{s}</span> s so far. The first build on a machine takes up to a minute, and later ones open at once.
      </p>
      <div ref={bar} className="st-bar" aria-hidden>
        <i style={{ transform: `scaleX(${Math.min(0.96, (s * 1000) / held.takes)})` }} />
      </div>
    </div>
  );
}
