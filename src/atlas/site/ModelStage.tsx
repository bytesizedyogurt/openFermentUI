// The general model beside a site: the workspace's own drawing of it, read-only and outside any project; the same units laid
// out to their recorded sizes; and one unit down to its trays and its wall. It keeps no state of the workspace's, so a sheet
// that stands under the map keeps its own camera, lens and selection.
import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { plural, showValue, words } from '@/workspace/format';
import { lengthWords } from '@/workspace/scale/ladder';
import type { Deep } from '../pages/props';
import type { ReferenceSite } from '../sites';
import { Waiting } from './Waiting';
import { across, cameByStep, into, out, to, wayOut, type Place, type Way } from './ladder';
import { drawingOf, useAlone } from './draw/alone';
import { Layout } from './Layout';
import { JOB_WORDS, type BesideModel } from './models';
import type { Held, Preview } from './previews';
import { ReadSheet, READS } from './ReadSheet';
import { Frame, type Hands } from './SiteStage';
import { UnitView } from './UnitView';
import type { Job } from '../sites';

export type Model = Extract<Deep, { at: 'model' }>;
interface Props {
  site: ReferenceSite;
  model: BesideModel;
  held: Held | null;
  deep: Model;
  place: Place;
  live: boolean;
  busy: boolean;
  crumbs: { label: string; go?: () => void }[];
  lenses: ReactNode;
  onOwn: (model: { plant: string; name: string; unit?: string }) => void;
}
/** A view hands its hands up as it draws. */
export type Give = RefObject<Hands | null> & { current: Hands | null };

const NOTHING: Hands = { closer: () => null };

export default function ModelStage({ site, model, held, deep, place, live, busy, crumbs, lenses, onOwn }: Props) {
  const preview = held?.preview ?? null;
  const sheet = preview?.sheet ?? null;
  const given = useRef<Hands | null>(null);
  const [lens, setLens] = useState<(typeof READS)[number]['id']>('process');
  const [sel, setSel] = useState<string | null>(null);
  const alone = useAlone((s) => s.on);
  const board = to.board(site.id);
  const whole = to.model(site.id, { lens: deep.lens });

  const unit = deep.unit ? sheet?.units.find((u) => u.id === deep.unit) : undefined;
  // A job opens the area most of its units stand in, with all of them lit.
  const lit = useMemo(() => new Set(deep.job && preview ? Object.keys(preview.jobs).filter((u) => preview.jobs[u] === deep.job) : []), [deep.job, preview]);
  const area = useMemo(() => {
    if (!sheet || deep.lens === 'layout') return null;
    if (deep.area) return sheet.areas.find((a) => a.id === deep.area) ?? null;
    if (!lit.size) return null;
    const n = (a: (typeof sheet.areas)[number]) => a.unitIds.filter((u) => lit.has(u)).length;
    return sheet.areas.reduce((a, b) => (n(b) > n(a) ? b : a));
  }, [sheet, deep.area, deep.lens, lit]);

  const view = unit ? `unit:${site.id}:${unit.id}` : `model:${site.id}:${deep.lens}${area ? `:${area.id}` : ''}`;
  useEffect(() => setSel(null), [view]);

  // Opened from a step, the model closes back into it.
  const step = site.pathway.find((s) => s.id === cameByStep(site.id));
  /** A unit closes into the drawing of its own area. */
  const wider: Way = unit
    ? wayOut(unitCameFrom(site.id, unit.area), 'the example model')
    : area && !deep.job
      ? wayOut(whole, 'the whole model')
      : step
        ? wayOut(to.step(site.id, step.id), step.label)
        : wayOut(board, site.name);
  const trail = [...crumbs, ...(unit || area ? [{ label: 'Example model', go: () => out(whole) }] : [{ label: 'Example model' }]), ...(unit ? [{ label: unit.id }] : area ? [{ label: area.label }] : [])];

  const openUnit = (id: string) => {
    remembers(site.id, window.location.hash);
    into(to.unit(site.id, id));
  };
  const hands: Hands = {
    closer: (p) => given.current?.closer(p) ?? null,
    zoom: (p, by, t) => given.current?.zoom?.(p, by, t) ?? { left: Math.log(by) },
    wider: () => (unit ? (given.current?.wider?.() ?? null) : null),
    pan: (dx, dy) => given.current?.pan?.(dx, dy),
    step: (by) => given.current?.step?.(by) ?? false,
    escape: () => (sel ? (setSel(null), true) : false),
  };
  const picked = sheet && sel ? sheet.units.find((u) => u.id === sel) : undefined;

  return (
    <Frame view={view} {...{ place, live, busy }} label={unit ? `${unit.id}, ${unit.type}` : 'Example model'} crumbs={trail} wider={wider} hands={preview ? hands : NOTHING} tools={unit ? null : lenses}>
      <div className="st-modelled" data-testid="model-stage" data-lens={deep.lens} data-plant={model.plant}>
        <Band model={model} preview={preview} onOwn={() => onOwn({ plant: model.plant, name: model.name, unit: unit?.id })} />
        <div className="st-glass-box">
          {!sheet || !preview ? (
            <div className="st-wait">
              <h2 tabIndex={-1} data-heading className="outline-none">
                The example model is on its way
              </h2>
              <Waiting held={held} />
            </div>
          ) : unit ? (
            <UnitView plant={model.plant} unit={unit} give={given} rule={drawingOf(preview, unit.id, alone)} ruled={!!drawingOf(preview, unit.id, false)} />
          ) : deep.lens === 'layout' ? (
            <Layout site={site.id} preview={preview} give={given} sel={sel} onSel={setSel} onUnit={openUnit} />
          ) : (
            <ReadSheet key={area?.id ?? 'whole'} site={site.id} preview={preview} sheet={sheet} area={area?.id ?? null} lens={lens} lit={lit} sel={sel} onSel={setSel} give={given} onArea={(a) => into(to.model(site.id, { area: a }))} onUnit={openUnit} />
          )}
          {sheet && !unit && deep.lens === 'process' && (
            <div className="of-float st-reads" role="group" aria-label="What the drawing reads">
              {READS.map((r) => (
                <button key={r.id} type="button" className="of-tool" aria-pressed={lens === r.id} onClick={() => setLens(r.id)} data-testid="model-reads" data-reads={r.id}>
                  {r.label}
                </button>
              ))}
            </div>
          )}
          {deep.job && lit.size > 0 && !picked && (
            <p className="of-float st-lit" data-testid="model-lit">
              {plural(lit.size, 'unit')}: {JOB_WORDS[deep.job as Job]?.toLowerCase() ?? deep.job}
              <button type="button" className="of-tool" onClick={() => across(whole)}>
                The whole model
              </button>
            </p>
          )}
          {picked && preview && <UnitCard preview={preview} id={picked.id} onClose={() => setSel(null)} onOpen={() => openUnit(picked.id)} />}
        </div>
      </div>
    </Frame>
  );
}

let last: { site: string; hash: string } | null = null;
const remembers = (site: string, hash: string) => (last = { site, hash });
const unitCameFrom = (site: string, area: string) => (last?.site === site ? last.hash : to.model(site, { area }));

/** What the model is, always in sight, and the one way on from it: a study of a person's own. */
function Band({ model, preview, onOwn }: { model: BesideModel; preview: Preview | null; onOwn: () => void }) {
  return (
    <div className="st-band" data-testid="model-band">
      <p>
        <b>Example model: {model.name} from the BioSTEAM library, at the library’s own values.</b> A general model that describes no facility.
        <span className="st-badge" title={model.why} data-testid="model-fit">
          {model.fit}
        </span>
        <span className="st-why">
          {[model.why, ...(preview?.changes ?? []).map((c) => `Changed to build here: ${c}.`)].join(' ')}
        </span>
      </p>
      <button type="button" className="btn of-lime at-act" onClick={onOwn} data-testid="open-own">
        Open as my own study
      </button>
    </div>
  );
}

/** One unit of the model: what its record states of it, each as the record writes it. */
function UnitCard({ preview, id, onClose, onOpen }: { preview: Preview; id: string; onClose: () => void; onOpen: () => void }) {
  const u = preview.sheet!.units.find((x) => x.id === id)!;
  const size = preview.sizes.find((s) => s.unitId === id);
  const said = u.values.filter((v) => v.value !== null && typeof v.value !== 'object').slice(0, 14);
  const more = u.values.length - said.length;
  return (
    <section className="of-float st-card" aria-label={`${u.id}, ${u.type}`} data-testid="unit-card" data-unit={id}>
      <header>
        <div>
          <h3>{u.id}</h3>
          <p>{u.type}</p>
          <p className="text-ink-soft">{JOB_WORDS[preview.jobs[id]]}</p>
        </div>
        <button type="button" className="of-tool" onClick={onClose} aria-label={`Close ${u.id}`}>
          <X size={16} aria-hidden />
        </button>
      </header>
      <dl data-scrolls="">
        {size?.diameter && <Row label={`${size.label} diameter`} value={lengthSaid(size.diameter)} />}
        {size?.length && <Row label={`${size.label} ${size.lying === false ? 'height' : 'length'}`} value={lengthSaid(size.length)} />}
        {size?.drawing && <Row label="Drawn size" value={size.drawing.words} />}
        {!size && <Row label="Size" value="The record states none" />}
        {said.map((v) => (
          <Row key={v.ref} label={v.label} value={words(showValue(v))} />
        ))}
        {more > 0 && <Row label="And" value={plural(more, 'more value')} />}
      </dl>
      <button type="button" className="btn at-act" onClick={onOpen} data-testid="unit-open">
        Look inside {u.id}
      </button>
    </section>
  );
}
/** A recorded length, and how it got its unit where the file leaves that out. */
const lengthSaid = (l: { metres: number; words?: string | null }) => [lengthWords(l.metres), l.words].filter(Boolean).join('. ');
const Row = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt>{label}</dt>
    <dd className="font-num">{value}</dd>
  </div>
);
