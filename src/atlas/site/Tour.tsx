// The way down, played: from the markets of a plant to the inside of one unit and out again, along the same views and the same passages a
// hand goes through. The script is made from what the directory and the model hold of the plant. It plays when asked, and a
// person takes over at any stop by touching anything but its own bar.
import { ChevronRight, Pause, Play, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { create } from 'zustand';
import { begins } from '@/lib/gesture';
import { still } from '@/lib/motion';
import { plural } from '@/workspace/format';
import { lengthWords } from '@/workspace/scale/ladder';
import { hasChain, useChain, type Book } from '../chain';
import { stands } from '../chain/asof';
import { placesIn } from '../chain/layers';
import type { Opens } from '../chain/types';
import type { AtlasMapHandle } from '../contract';
import { LAND, landOf, LAND_SAYS } from '../land';
import { useDay } from '../pages/day';
import { placesOf, sideSaid } from '../pages/reach';
import { useShows } from '../pages/ShowMenu';
import { at } from '../pages/words';
import { dateWord, howExact, siteOf, type ReferenceSite } from '../sites';
import { drawingOf } from './draw/alone';
import { into, opensFrom, out, placeAt, to } from './ladder';
import { chiefStep, chiefUnit, KM, useInside } from './level';
import { modelOf } from './models';
import { passage, usePair } from './passage';
import { ask, usePreview, type Preview } from './previews';
import { figureOf, regionOf } from './says';

/** The plant whose way down is played, or nothing. */
export const useTour = create<{ site: string | null; n: number }>(() => ({ site: null, n: 0 }));
export const playsTour = (site: string) => useTour.setState(({ n }) => ({ site, n: n + 1 }));
export const tourAt = (site: string) => `#/site/${encodeURIComponent(site)}/tour`;

interface Stop {
  id: 'markets' | 'industry' | 'supply' | 'board' | 'step' | 'model' | 'unit' | 'inside' | 'back';
  /** The ground the map shows, or the address of a closer view. */
  opens?: Opens;
  hash?: string;
  /** How far inside a unit: its whole, or its last stop. */
  inside?: 'whole' | 'last';
  says: string;
}
/** The crop whose land the map colours round a plant. */
const cropOf = ({ family, position: p }: ReferenceSite) => landOf(LAND, family, ([w, s, e, n]) => p.longitude > w && p.longitude < e && p.latitude > s && p.latitude < n)?.crop;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The stops of one plant. A stop whose view has nothing to show is left out. */
export function scriptOf(site: ReferenceSite, preview: Preview | null, green = true, book: Book | null = null): Stop[] {
  // The line speaks of the green ground only while the map has it.
  const crop = green ? cropOf(site) : undefined;
  const step = chiefStep(site);
  const figure = figureOf(site, step);
  const model = modelOf(site.id);
  const unit = preview && chiefUnit(preview);
  const u = preview?.sheet?.units.find((x) => x.id === unit);
  const size = preview?.sizes.find((s) => s.unitId === unit);
  const drawn = preview && unit ? drawingOf(preview, unit, false) : null;
  const job = preview ? Object.values(preview.jobs).filter((j) => j === step.does).length : 0;
  const board: Stop = {
    id: 'board',
    hash: to.board(site.id),
    says: `The process as published: ${plural(site.pathway.filter((s) => s.role !== 'aside').length, 'step')}, from ${plural(site.sources.length, 'document')} read or listed.`,
  };
  const chain = (['markets', 'industry', 'supply'] as const).flatMap((id): Stop[] => {
    const v = book?.chain.views.find((x) => x.id === id);
    const said = v?.tour && book!.line(v.tour);
    const { day } = useDay.getState();
    return said ? [{ id, opens: v!.opens, says: stands(said, day) === 'out' ? said.text : `What this map says of ${v!.title.toLowerCase()} came out after ${dateWord(day)}.` }] : [];
  });
  return [
    ...(chain.length
      ? chain
      : ([
          { id: 'markets', opens: { km: 16_000 }, says: `${site.name}. ${sideSaid(site, 'out') ?? 'Its documents name no destination.'}` },
          { id: 'industry', opens: { km: KM[1] }, says: `${regionOf(site)}. ${crop ? `Green is land that grew ${crop.toLowerCase()} in ${LAND_SAYS.year}, from ${LAND_SAYS.name}.` : `${howExact(site)}.`}` },
          { id: 'supply', opens: { km: KM[2] }, says: sideSaid(site, 'in') ?? `${cap(site.feedstockShort)}. Its documents name no supply area.` },
        ] satisfies Stop[])),
    board,
    { id: 'step', hash: to.step(site.id, step.id), says: `${step.label}. ${figure ? `${figure.label}: ${figure.words}.` : step.words}` },
    ...(model && u && size
      ? [
          { id: 'model', hash: to.model(site.id, { job: step.does }), says: `${cap(model.name)}: a general model that describes no facility. ${job ? `${plural(job, 'unit')} ${job === 1 ? 'does' : 'do'} this job.` : ''}`.trim() } as Stop,
          { id: 'unit', hash: to.unit(site.id, u.id), inside: 'whole', says: `${u.id}, ${u.type.toLowerCase()}. ${size.diameter ? [size.length && `${lengthWords(size.length.metres)} ${size.lying === false ? 'high' : 'long'}`, `${lengthWords(size.diameter.metres)} across`].filter(Boolean).join(', ') + ', as its record states.' : (drawn?.words ?? '')}` } as Stop,
          { id: 'inside', hash: to.unit(site.id, u.id), inside: 'last', says: `Inside ${u.id}, as close as its record and cited references go.` } as Stop,
        ]
      : []),
    { ...board, id: 'back', says: `Back at ${site.name}. Each step opens on what its documents say.` },
  ];
}
/** How long a line stands: as long as it takes to read, between 2.5 and 4 s. */
const holdOf = (s: Stop) => Math.max(2500, Math.min(4000, 1400 + s.says.length * 24));

const here = () => placeAt(window.location.hash);
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export function Tour({ map }: { map: RefObject<AtlasMapHandle> }) {
  const { site: id, n } = useTour();
  const site = siteOf(id ?? undefined);
  return site ? <Playing key={`${site.id}.${n}`} site={site} map={map} /> : null;
}

function Playing({ site, map }: { site: ReferenceSite; map: RefObject<AtlasMapHandle> }) {
  const plant = modelOf(site.id)?.plant ?? null;
  const preview = usePreview(plant)?.preview ?? null;
  const green = useShows((s) => s.grows);
  const read = useChain(site);
  const book = read || null;
  const script = useMemo(() => scriptOf(site, preview, green, book), [site, preview, green, book]);
  // The stop is known by its name: the model's own stops come in between while the tour plays.
  const [on, setOn] = useState<Stop['id']>('markets');
  const i = script.findIndex((s) => s.id === on);
  const [stills] = useState(still);
  const [plays, setPlays] = useState(!stills);
  /** The view of the stop stands, and its line is being read. */
  const [stands, setStands] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const trip = useRef(0);
  const last = i >= script.length - 1;
  const stop = script[i];
  const live = useRef(script);
  live.current = script;
  /** The address the tour is at, or on its way to. */
  const expects = useRef<string>(at.map);

  useEffect(() => {
    if (plant) void ask(plant);
    opensFrom('map');
    bar.current?.focus({ preventScroll: true });
  }, [plant]);

  /** Goes to a stop from wherever the view stands. */
  const go = useCallback(
    async (n: number) => {
      const mine = ++trip.current;
      const s = live.current[n];
      const over = () => mine !== trip.current;
      const until = async (done: () => boolean, ms: number) => {
        const from = performance.now();
        while (!done() && !over() && performance.now() - from < ms) await frame();
      };
      const settled = async () => {
        await frame();
        await frame();
        await until(() => !usePair.getState().pair, 4000);
      };
      setOn(s.id);
      expects.current = s.hash ?? at.map;
      setStands(false);
      begins();
      passage.pace = 'drift';
      const target = s.hash ? placeAt(s.hash) : null;
      const now = here();
      if (!target) {
        if (now.depth) {
          out(at.map);
          await settled();
        }
        if (over()) return;
        // A page just opened has its map a frame later.
        await until(() => !!map.current, 2000);
        // Started from the plant's panel, the map has its whole width once the panel has gone.
        await until(() => (window.location.hash || at.map) === at.map, 1000);
        for (let k = 0; k < 4; k++) await frame();
        if (over()) return;
        // With motion reduced the map is there at once, and still with the plant in the middle of it.
        const ms = stills ? 1 : 1900;
        // The first stop holds every place the documents name for what leaves the plant, where they name one.
        const ends = placesOf(site, 'out');
        const opens = s.opens!;
        if ('box' in opens) map.current?.around(placesIn(opens.box), { glide: !stills });
        else if (s.id === 'markets' && ends.length > 1) map.current?.around(ends);
        else map.current?.near(site.id, opens.km, ms);
        await new Promise((r) => setTimeout(r, ms));
      } else {
        if (now.key !== target.key) {
          if (target.depth > now.depth) into(s.hash!);
          else out(s.hash!);
          await until(() => here().key === target.key, 2000);
          await settled();
        }
        if (over()) return;
        if (s.inside) {
          await until(() => useInside.getState().n > 0, 3000);
          const { n: stops, i: at_, open } = useInside.getState();
          const to_ = s.inside === 'last' ? stops - 1 : 0;
          if (!over() && at_ !== to_) open?.(to_);
        }
      }
      if (over()) return;
      setStands(true);
    },
    [map, site, stills],
  );
  // The first line is the chain's own, so the tour starts once the chain is in hand or known to have none.
  const ready = !hasChain(site.id) || read !== null;
  useEffect(() => {
    if (!ready) return;
    void go(0);
    const t = trip;
    return () => {
      t.current++;
      passage.pace = 'settle';
    };
  }, [go, ready]);

  const ends = useCallback(() => {
    const had = !!bar.current?.contains(document.activeElement);
    useTour.setState({ site: null });
    if (!had) return;
    // The keyboard goes on from the view the tour ended on, wherever a press has put it nowhere else.
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      (document.querySelector<HTMLElement>('.st-root[data-live] [data-heading]') ?? document.querySelector<HTMLElement>('[data-testid=play-tour], [data-testid=atlas-map][tabindex]'))?.focus({ preventScroll: true });
    });
  }, []);
  // The browser's own Back, or an address of the person's own, takes over like a touch does.
  useEffect(() => {
    const moved = () => (window.location.hash || at.map) !== expects.current && ends();
    window.addEventListener('hashchange', moved);
    return () => window.removeEventListener('hashchange', moved);
  }, [ends]);
  const step = useCallback(
    (by: 1 | -1) => {
      const n = i + by;
      if (n >= live.current.length) return ends();
      if (n >= 0) void go(n);
    },
    [i, go, ends],
  );
  useEffect(() => {
    if (!plays || !stands) return;
    const t = setTimeout(() => (last ? ends() : step(1)), holdOf(stop));
    return () => clearTimeout(t);
  }, [plays, stands, last, stop, step, ends]);

  // Space and the arrows are the tour's. Any other touch takes over where the view stands.
  useEffect(() => {
    const mine = (e: Event) => !!bar.current?.contains(e.target as Node);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Tab' || e.key === 'Shift') return;
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key] as 1 | -1 | undefined;
      const onButton = mine(e) && (e.target as Element).tagName === 'BUTTON';
      if (e.key === 'Enter' && onButton) return;
      if (e.key === ' ' && onButton) return;
      if (by || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (by) {
          setPlays(false);
          step(by);
        } else if (e.key === ' ') {
          if (stills) step(1);
          else setPlays((p) => !p);
        } else ends();
        return;
      }
      ends();
    };
    const touch = (e: Event) => !mine(e) && ends();
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('wheel', touch, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', touch, true);
      window.removeEventListener('wheel', touch, true);
    };
  }, [step, ends, stills]);

  return (
    <div ref={bar} className="of-float st-tour" data-tour="" tabIndex={-1} role="group" aria-label={`The way down at ${site.name}`} data-testid="tour" data-stop={stop.id} data-stands={stands || undefined} data-plays={plays || undefined}>
      {!stills && (
        <button type="button" className="of-tool" onClick={() => setPlays(!plays)} aria-label={plays ? 'Pause' : 'Play'} data-testid="tour-pause">
          {plays ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
        </button>
      )}
      <p aria-live="polite" data-testid="tour-line">
        {stop.says}
      </p>
      <span className="font-num" data-testid="tour-count">
        {i + 1}/{script.length}
      </span>
      {!plays && (
        <button type="button" className="of-tool" onClick={() => step(1)} data-testid="tour-next">
          {last ? 'Done' : 'Next'} {!last && <ChevronRight size={15} aria-hidden />}
        </button>
      )}
      <button type="button" className="of-tool" onClick={ends} aria-label="Leave the tour here" data-testid="tour-close">
        <X size={17} aria-hidden />
      </button>
    </div>
  );
}
