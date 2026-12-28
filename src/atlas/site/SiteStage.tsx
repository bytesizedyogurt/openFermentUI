// What stands closer than the map at a site: its published process with a general model alongside it, one step of it
// with everything it depends on, and the model itself. The map keeps its place underneath.
import { ArrowLeft, ArrowRight, ChevronRight, Map as MapIcon } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { begins, inHand, listen, type Turn } from '@/lib/gesture';
import { plural } from '@/workspace/format';
import type { Deep } from '../pages/props';
import { at } from '../pages/words';
import { EDITION, howExact, marks, siteOf, type ReferenceSite } from '../sites';
import { Board } from './Board';
import { LOOK, PINCH, type Pinched } from './fingers';
import { across, into, MAP, mapUnder, out, placeOf, to, wayIn, wayOut, type Place, type Way } from './ladder';
import { modelOf } from './models';
import { passage, usePair } from './passage';
import { ahead, usePreview } from './previews';
import { Push } from './push';
import { Dots } from './Rail';
import { regionOf } from './says';
import { StepView } from './StepView';
import './site.css';

/** The model's own part of the page. It is fetched ahead, while a person still reads the board, and stands from its first frame. */
let Stage: typeof import('./ModelStage').default | null = null;
export const readyModel = () => import('./ModelStage').then((m) => (Stage = m.default));
/** Whether a person last used the keyboard, which is when the ring round a whole drawing helps. */
let keyed = false;

/** What a view tells the frame round it. */
export interface Hands {
  /** The closer view under a place on the glass, or under nothing in particular. */
  closer: (at: { x: number; y: number } | null) => Way | null;
  /** The wider view, where this one holds more than one of its own. */
  wider?: () => Way | null;
  /** A view with its own camera takes the zoom first, and answers what it had no use for, as a natural logarithm. */
  zoom?: (at: { x: number; y: number }, by: number, turn: Turn) => { left: number; on?: Way | null };
  pan?: (dx: number, dy: number) => void;
  /** Escape puts something away here first. */
  escape?: () => boolean;
  /** One step sideways, for the arrows and for two fingers across. */
  aside?: (way: -1 | 1) => void;
  /** One press of a magnifying key where the view has a camera. */
  step?: (by: number) => boolean;
}

export interface FrameProps {
  /** What stands here, and its place on the ladder. */
  view: string;
  place: Place;
  /** Whether it is the view of the address. Alongside it may stand the one a hand is opening or leaving, to be looked at. */
  live: boolean;
  crumbs: { label: string; go?: () => void }[];
  wider: Way;
  hands: Hands;
  busy: boolean;
  tools?: ReactNode;
  label: string;
  children: ReactNode;
}

/** Whether something under the pointer still has room to scroll that way. */
export function scrolls(e: Event, dy: number, within: HTMLElement): boolean {
  for (let el = e.target as HTMLElement | null; el && el !== within; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
  }
  return false;
}

/** The frame every closer view is in: the way back, the two chips, and the one hand that goes in and out. */
export function Frame({ view, place, live: isLive, crumbs, wider, hands, busy, tools, label, children }: FrameProps) {
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [inn, outw] = [useRef<HTMLButtonElement>(null), useRef<HTMLButtonElement>(null)];
  const [closer, setCloser] = useState<Way | null>(null);
  const [own, setOwn] = useState<Way | null>(null);
  const back = own ?? wider;
  /** What a chip names, as the view gives it now: its glass may have been measured since the chip was drawn. */
  const press = (named: Way, now: Way | null | undefined) => (now?.key === named.key ? now : named).go();
  const live = useRef({ hands, wider: back, busy });
  live.current = { hands, wider: back, busy };
  const here = useRef(place);
  here.current = place;
  const push = useMemo(() => new Push((way) => (way === 1 ? inn.current : outw.current), () => here.current), []);
  useLayoutEffect(() => passage.stands(place.key, body.current!), [place.key]);
  useEffect(() => (isLive ? push.hears() : undefined), [isLive, push]);
  const scrolling = useRef(-Infinity);
  /** Where the pointer was last, on the view it is over. */
  const pointer = useRef<{ x: number; y: number } | null>(null);

  const look = useCallback((p: { x: number; y: number } | null) => {
    const next = live.current.hands.closer(p);
    const to = next?.to;
    const plant = to?.site && modelOf(to.site)?.plant;
    if (plant) ahead(plant, (to.deep?.at === 'model' && to.deep.unit) || null);
    setCloser((was) => (was?.key === next?.key && was?.label === next?.label ? was : next));
    const w = live.current.hands.wider?.() ?? null;
    setOwn((was) => (was?.key === w?.key ? was : w));
    return next;
  }, []);
  const turn = useCallback(
    (p: { x: number; y: number }, by: number, t: Turn) => {
      // A change the hand is making comes first, both ways. The view's own camera has what is left.
      const rest = push.takes(Math.log(by), t);
      if (Math.abs(rest) < 1e-9) return;
      const { hands: h, wider: w } = live.current;
      const own = h.zoom?.(p, Math.exp(rest), t);
      const left = own ? own.left : rest;
      if (!left) return by < 1 ? push.rest() : undefined;
      if (left > 0) push.add(1, own?.on !== undefined ? own.on : look(p), left, t);
      else push.add(-1, w, left, t);
    },
    [look, push],
  );

  useEffect(() => {
    push.rest();
  }, [view, push]);
  useEffect(() => {
    if (isLive) look(pointer.current);
  });
  useEffect(() => {
    const el = root.current!;
    const says = (e: Event | null) => {
      if (e) keyed = e.type === 'keydown';
      if (keyed) el.dataset.keyed = '';
      else delete el.dataset.keyed;
    };
    const kinds = ['keydown', 'pointerdown', 'wheel'] as const;
    says(null);
    kinds.forEach((k) => window.addEventListener(k, says, { capture: true, passive: true }));
    return () => kinds.forEach((k) => window.removeEventListener(k, says, { capture: true }));
  }, []);
  // A person who came by the keyboard goes on from the view itself, or from the thing they come back out of.
  useEffect(() => {
    const el = root.current;
    if (!isLive || !el || document.activeElement?.closest('[data-rail], [data-tour]') || (document.activeElement && document.activeElement !== document.body && el.contains(document.activeElement))) return;
    (el.querySelector<HTMLElement>('[data-heading]') ?? el).focus({ preventScroll: true });
  }, [view, isLive]);

  useEffect(() => {
    if (!isLive) return;
    const el = root.current!;
    let across = { id: -1, x: 0 };
    const off = listen(
      el,
      {
        zoom: turn,
        pan: (dx, dy, t) => {
          const h = live.current.hands;
          if (h.pan) return h.pan(dx, dy);
          // Two fingers across: one step aside for one push.
          if (t.id !== across.id) across = { id: t.id, x: 0 };
          across.x += dx;
          if (Math.abs(across.x) > 140) {
            h.aside?.(across.x > 0 ? -1 : 1);
            across = { id: t.id, x: -Infinity };
          }
        },
      },
      {
        name: `site.${view}`,
        takes: (e) => {
          if (live.current.busy) return false;
          const w = e as WheelEvent;
          // A hand that holds a change turns that change, whatever could scroll beneath it.
          if (passage.held || w.ctrlKey || e.type !== 'wheel') return true;
          // What scrolls keeps the push that moved it to its end, and a hand that goes on past that goes on through.
          const on = scrolls(e, w.deltaY, el);
          if (on) scrolling.current = performance.now();
          return !on && performance.now() - scrolling.current > 320;
        },
      },
    );
    // Fingers. One scrolls what scrolls, and goes aside; two magnify.
    let two: { apart: number; id: number } | null = null;
    let one: { x: number; y: number } | null = null;
    const apart = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      if (live.current.hands.zoom) return;
      two = e.touches.length === 2 ? { apart: apart(e.touches), id: begins() } : null;
      one = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    };
    const move = (e: TouchEvent) => {
      if (!two || e.touches.length !== 2) return;
      e.preventDefault();
      const now = apart(e.touches);
      const r = el.getBoundingClientRect();
      const p = { x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.x, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.y };
      const by = now / two.apart;
      two.apart = now;
      if (by !== 1) turn(p, by, { id: two.id, way: 'zoom', ln: Math.log(by), dx: 0, dy: 0, coasting: false, at: performance.now() });
    };
    const end = (e: TouchEvent) => {
      if (two) push.lift();
      two = null;
      if (!one || e.touches.length) return;
      const t = e.changedTouches[0];
      const [dx, dy] = [t.clientX - one.x, t.clientY - one.y];
      one = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) live.current.hands.aside?.(dx > 0 ? -1 : 1);
    };
    const pinched = (e: Event) => {
      const d = (e as CustomEvent<Pinched | null>).detail;
      if (!d) return push.lift();
      const r = el.getBoundingClientRect();
      turn({ x: d.x - r.x, y: d.y - r.y }, d.by, { id: inHand(), way: 'zoom', ln: Math.log(d.by), dx: 0, dy: 0, coasting: false, at: performance.now() });
    };
    const again = () => look(pointer.current);
    el.addEventListener(LOOK, again);
    el.addEventListener(PINCH, pinched);
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      off();
      el.removeEventListener(LOOK, again);
      el.removeEventListener(PINCH, pinched);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [view, isLive, turn, push, look]);

  useEffect(() => {
    if (!isLive) return;
    const key = (e: KeyboardEvent) => {
      if (live.current.busy || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const h = live.current.hands;
      const did = (go: () => void) => {
        e.preventDefault();
        begins();
        go();
      };
      if (e.key === 'Escape') return did(() => h.escape?.() || live.current.wider.go());
      if (e.key === '-' || e.key === '_') return did(() => h.step?.(0.5) || live.current.wider.go());
      if (e.key === '+' || e.key === '=') {
        return did(() => {
          if (h.step?.(2)) return;
          const on = t.closest<HTMLElement>('[data-into]');
          const r = root.current!.getBoundingClientRect();
          const b = on?.getBoundingClientRect();
          look(b ? { x: b.x + b.width / 2 - r.x, y: b.y + b.height / 2 - r.y } : null)?.go();
        });
      }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && h.aside) return did(() => h.aside!(e.key === 'ArrowLeft' ? -1 : 1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [look, isLive]);

  return (
    <div
      ref={root}
      className="st-root"
      data-testid={isLive ? 'site-stage' : undefined}
      data-view={view.split(':')[0]}
      {...(isLive ? { 'data-live': '' } : { inert: '', 'aria-hidden': true })}
      onPointerMove={(e) => {
        if (e.pointerType === 'touch') return;
        const r = e.currentTarget.getBoundingClientRect();
        pointer.current = { x: e.clientX - r.x, y: e.clientY - r.y };
        look(pointer.current);
      }}
      onPointerLeave={() => (pointer.current = null)}
    >
      <section ref={body} className="st-view" aria-label={label} style={{ zIndex: 20 + place.depth }}>
        {children}
      </section>
      {isLive && (<>
      <header className="st-head">
        <nav className="st-crumbs of-float" aria-label="Where you are" data-testid="site-crumbs">
          <ol>
            {crumbs.map((c, i) => (
              <li key={i}>
                {i > 0 && <ChevronRight size={13} className="shrink-0 text-ink-soft" aria-hidden />}
                {c.go ? (
                  <button type="button" onClick={c.go}>
                    {c.label}
                  </button>
                ) : (
                  <span aria-current="page">{c.label}</span>
                )}
              </li>
            ))}
          </ol>
          <Dots place={place} />
        </nav>
        {tools}
      </header>
      <footer className="st-ways">
        <button ref={outw} type="button" className="of-float of-atlas-closer" onClick={() => press(back, hands.wider?.())} data-testid="site-wider">
          <span>Wider: {back.label}</span>
        </button>
        {closer && (
          <button ref={inn} type="button" className="of-float of-atlas-closer" onClick={() => press(closer, hands.closer(pointer.current))} data-testid="site-closer">
            <span>Closer: {closer.label}</span>
          </button>
        )}
      </footer>
      </>)}
    </div>
  );
}

interface LayersProps extends Omit<SiteStageProps, 'site' | 'deep' | 'live'> {
  /** What the address names closer than the map, or nothing. */
  now: { site: ReferenceSite; deep: SiteStageProps['deep'] } | null;
  mark: (site: string) => HTMLElement | null;
}
/** The view of the address, and alongside it the one a hand is opening or that is on its way out. */
export function Layers({ now, mark, ...rest }: LayersProps) {
  const at = now ? placeOf(now.site.id, now.deep) : MAP;
  const pair = usePair((s) => s.pair);
  // The view that was stays for the frame in which the address changes, so the passage finds both.
  const [shown, setShown] = useState<{ at: Place; was: Place | null }>({ at, was: null });
  if (shown.at.key !== at.key) setShown({ at, was: shown.at });
  const last = useRef(at);
  useLayoutEffect(() => passage.on({ host: rest.host, mark }), [rest.host, mark]);
  useLayoutEffect(() => {
    if (last.current.key === at.key) return;
    const from = last.current;
    last.current = at;
    passage.addressed(from, at);
    setShown((s) => ({ ...s, was: null }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at.key]);
  const all = new Map([at, shown.was, pair?.from, pair?.to].flatMap((p) => (p?.depth ? [[p.key, p] as const] : [])));
  return (
    <>
      {[...all.values()]
        .sort((a, b) => a.depth - b.depth || (a.key < b.key ? -1 : 1))
        .map((p) => {
          const site = siteOf(p.site);
          return site && <SiteStage key={p.key} site={site} deep={p.deep as SiteStageProps['deep']} live={p.key === at.key} {...rest} />;
        })}
    </>
  );
}

/** The three ways to look at a site from closer than the map. */
function Lenses({ site, on }: { site: ReferenceSite; on: 'board' | 'process' | 'layout' }) {
  const all = [
    { id: 'board', label: 'Published', hash: to.board(site.id) },
    { id: 'process', label: 'Example model', hash: to.model(site.id) },
    { id: 'layout', label: 'Layout', hash: to.model(site.id, { lens: 'layout' }) },
  ] as const;
  return (
    <div className="of-float st-lenses" role="group" aria-label="What to look at">
      {all.map((l) => (
        <button key={l.id} type="button" className="of-tool" aria-pressed={on === l.id} onClick={() => on !== l.id && (l.id === 'board' ? out(l.hash) : on === 'board' ? into(l.hash) : across(l.hash))} data-testid="site-lens" data-lens={l.id}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

export interface SiteStageProps {
  site: ReferenceSite;
  deep: Exclude<Deep, { at: 'ground' | 'tour' }>;
  live: boolean;
  host: () => HTMLElement | null;
  busy: boolean;
  onWorld: () => void;
  /** A study of one's own of the model, from a unit where one is open. */
  onOwn: (model: { plant: string; name: string; unit?: string }) => void;
}

export function SiteStage({ site, deep, live, host, busy, onWorld, onOwn }: SiteStageProps) {
  const place = placeOf(site.id, deep);
  const model = modelOf(site.id);
  const held = usePreview(model?.plant ?? null);
  const board = to.board(site.id);
  const map: Way = { key: 'map', label: `the map of ${regionOf(site)}`, go: () => out(mapUnder(site.id)), to: MAP };
  const crumbs = [
    { label: 'World', go: onWorld },
    { label: regionOf(site), go: map.go },
    { label: site.name, go: () => out(board) },
  ];
  const [stage, setStage] = useState<{ words: string | null }>({ words: null });
  useEffect(() => {
    if (Stage) return;
    let here = true;
    readyModel().then(
      () => here && setStage({ words: null }),
      () => here && setStage({ words: 'This part of the page did not arrive. Load the page again once the service answers.' }),
    );
    return () => {
      here = false;
    };
  }, []);

  // An address of a model at a plant that has none, as a saved link may be, lands on the board.
  const lost = live && deep.at === 'model' && !model;
  useEffect(() => {
    if (lost) window.location.replace(board);
  }, [lost, board]);

  if (deep.at === 'model' && model) {
    if (Stage) return <Stage {...{ site, model, held, deep, place, live, busy, crumbs }} lenses={<Lenses site={site} on={deep.lens} />} onOwn={onOwn} />;
    return (
      <Frame view={`model:${site.id}`} {...{ place, live, busy }} crumbs={[...crumbs, { label: 'Example model' }]} wider={wayOut(board, site.name)} hands={{ closer: () => null }} label="Example model">
        <p className="st-wait" role="status">
          {stage.words ?? 'Opening the example model.'}
        </p>
      </Frame>
    );
  }

  const step = deep.at === 'step' ? site.pathway.find((s) => s.id === deep.step) : undefined;
  if (step) {
    const i = site.pathway.indexOf(step);
    const beside = (way: -1 | 1) => site.pathway[i + way];
    const aside = (way: -1 | 1) => {
      const next = beside(way);
      if (next) across(to.step(site.id, next.id));
    };
    const model4 = model && wayIn(to.model(site.id, { job: step.does }), 'the example model');
    const [last, next] = [beside(-1), beside(1)];
    return (
      <Frame
        view={`step:${site.id}:${step.id}`}
        {...{ place, live, busy }}
        label={step.label}
        crumbs={[...crumbs, { label: step.label }]}
        wider={wayOut(board, site.name)}
        hands={{ closer: () => model4, aside }}
      >
        <StepView site={site} step={step} model={model} held={held} openModel={model4?.go ?? null}>
          <div className="st-beside">
            <button type="button" className="btn at-act" disabled={!last} onClick={() => aside(-1)} data-testid="step-before">
              <ArrowLeft size={15} aria-hidden /> <span className="truncate">{last?.label ?? 'The first'}</span>
            </button>
            <button type="button" className="btn at-act" disabled={!next} onClick={() => aside(1)} data-testid="step-after">
              <span className="truncate">{next?.label ?? 'The last'}</span> <ArrowRight size={15} aria-hidden />
            </button>
          </div>
        </StepView>
      </Frame>
    );
  }

  /** What lies closer under a place: the block there, or the nearest one. */
  const closer = (p: { x: number; y: number } | null): Way | null => {
    const el = host()?.querySelector<HTMLElement>('.st-root[data-live]');
    if (!el) return null;
    const all = [...el.querySelectorAll<HTMLElement>('.st-view [data-into]')];
    if (!all.length) return null;
    const r = el.getBoundingClientRect();
    const far = (x: HTMLElement) => {
      const b = x.getBoundingClientRect();
      return p ? Math.hypot(Math.max(b.x - r.x - p.x, 0, p.x - (b.right - r.x)), Math.max(b.y - r.y - p.y, 0, p.y - (b.bottom - r.y))) : 0;
    };
    const on = p ? all.reduce((a, b) => (far(b) < far(a) ? b : a)) : (document.activeElement?.closest<HTMLElement>('.st-view [data-into]') ?? all[0]);
    return wayIn(on.dataset.into!, on.dataset.label ?? '');
  };
  return (
    <Frame
      view={`board:${site.id}`}
      {...{ place, live, busy }}
      label={`The process at ${site.name}`}
      crumbs={[crumbs[0], crumbs[1], { label: site.name }]}
      wider={map}
      hands={{ closer }}
      tools={
        <>
          {model && <Lenses site={site} on="board" />}
          <button type="button" className="of-float of-tool st-ground" onClick={() => out(to.ground(site.id))} title="The ground round the plant, with nothing over it" data-testid="site-ground">
            <MapIcon size={16} aria-hidden /> Ground
          </button>
        </>
      }
    >
      <Board site={site} model={model} held={held}>
        <p className="st-place" data-testid="board-place">
          <span className="font-medium text-ink">{howExact(site)}.</span> {marks(site)} {plural(site.sources.length, 'document')} read or listed, reference sites edition {EDITION}. <a href={at.case(site.id)}>All the evidence</a>
        </p>
      </Board>
    </Frame>
  );
}

