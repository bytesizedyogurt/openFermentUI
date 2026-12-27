// One unit of the model, to scale: its shell, the trays in it, its wall and what the wall is made of, each from the plant's
// own record or named as a general reference. The drawings are the workspace's; this holds a camera of its own.
import { createElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cx as names } from '@/components/ui';
import type { ScaleLadder, ScaleStop } from '@/lib/scales';
import type { FlowsheetSheet } from '@/lib/sheet';
import { showValue, words } from '@/workspace/format';
import { INWARD } from '@/workspace/scale/inward';
import { beside, crossed, lengthWords, metresOf, niceLength, SCHEMATIC_IN, whyNot } from '@/workspace/scale/ladder';
import '@/workspace/scale/scale.css';
import type { ScaleCam } from '@/workspace/scale/types';
import { isGeneral, standingOf } from '@/workspace/scale/words';
import { AloneSwitch } from './draw/AloneSwitch';
import type { Drawing } from './draw/alone';
import { Drawn, extent } from './draw/Drawn';
import { LOOK, useFingers } from './fingers';
import type { Way } from './ladder';
import { useInside } from './level';
import type { Give } from './ModelStage';
import { carry, still } from '@/lib/motion';
import { ladderHeld, ladderOf } from './previews';

type Unit = FlowsheetSheet['units'][number];
const specOf = (s: ScaleStop) => INWARD[s.view] ?? {};
const worldOf = (s: ScaleStop) => {
  const w = specOf(s).world;
  return (typeof w === 'function' ? w(s) : w) ?? null;
};

/** `rule` is the outline a drawing rule gives the unit, and `ruled` whether one exists that the person has put away. */
export function UnitView({ plant, unit, give, rule, ruled }: { plant: string; unit: Unit; give: Give; rule: Drawing | null; ruled: boolean }) {
  const [ladder, setLadder] = useState<ScaleLadder | null>(() => ladderHeld(plant, `unit:${unit.id}`));
  const [problem, setProblem] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    setProblem(null);
    ladderOf(plant, `unit:${unit.id}`).then(
      (l) => live && setLadder(l),
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [plant, unit.id, again]);
  const route = useMemo(() => {
    const own = ladder?.stops.filter((s) => s.path === 'construction' && s.direction === 'in') ?? [];
    // A unit whose record names no build, or its metal alone, still has its drawing to open on.
    return ladder && rule && !own.some((s) => s.view === 'vessel') ? [drawnAlone(unit, rule), ...own] : own;
  }, [ladder, rule, unit]);
  give.current = null;
  if (problem)
    return (
      <div className="st-wait">
        <h2 tabIndex={-1} data-heading className="outline-none">
          {unit.id}, {unit.type}
        </h2>
        <p role="alert">This unit could not be read. {problem}</p>
        <button type="button" className="btn at-act" onClick={() => setAgain((n) => n + 1)}>
          Try again
        </button>
      </div>
    );
  if (!ladder)
    return (
      // What the model's sheet already says of the unit stands from the first frame, while its scales are read.
      <div className="st-wait" data-scrolls="" data-testid="unit-first">
        <h2 tabIndex={-1} data-heading className="outline-none">
          {unit.id}, {unit.type}
        </h2>
        <p role="status">Its drawing is on its way.</p>
        <Values unit={unit} />
      </div>
    );
  if (!route.length)
    return (
      <div className="st-wait" data-scrolls="" data-testid="unit-view" data-stop="values">
        <h2 tabIndex={-1} data-heading className="outline-none">
          {unit.id}, {unit.type}
        </h2>
        <p>{whyNot(ladder, 'construction')}</p>
        {ruled && <AloneSwitch />}
        <Values unit={unit} />
      </div>
    );
  return <Scales key={route[0].id === ALONE ? ALONE : unit.id} unit={unit} ladder={ladder} route={route} give={give} rule={rule} ruled={ruled} />;
}
const ALONE = 'drawn';
/** The first stop of a unit whose build is known by a drawing rule alone. */
const drawnAlone = (unit: Unit, rule: Drawing): ScaleStop => ({
  id: ALONE, path: 'construction', label: unit.id, direction: 'in', view: 'vessel', standing: 'record', ref: `unit:${unit.id}`, span: null, features: [], resolution: null,
  facts: unit.values.flatMap((v) => (v.value === null || typeof v.value === 'object' ? [] : [{ label: v.label, value: words(showValue(v)), ref: v.ref }])),
  source: '', sourceUrl: null, date: null, scope: null, words: rule.words, parent: null, data: { view: 'vessel', shape: 'other', bodies: [] } as unknown as ScaleStop['data'],
});

const Values = ({ unit }: { unit: Unit }) => (
  <dl className="st-values">
    {unit.values
      .filter((v) => v.value !== null)
      .map((v) => (
        <div key={v.ref}>
          <dt>{v.label}</dt>
          <dd className="font-num">{words(showValue(v))}</dd>
        </div>
      ))}
  </dl>
);

function Scales({ unit, ladder, route, give, rule, ruled }: { unit: Unit; ladder: ScaleLadder; route: ScaleStop[]; give: Give; rule: Drawing | null; ruled: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [id, setId] = useState(route[0].id);
  const [cam, setCam] = useState<ScaleCam | null>(null);
  const [flat, setFlat] = useState({ x: 0, y: 0, zoom: 1 });
  const [picked, setPicked] = useState<string | null>(null);
  const stop = route.find((s) => s.id === id)!;
  /** Drawn by a rule from the record, where the record leaves the outline out. */
  const byRule = (s: ScaleStop) => !!rule && s.view === 'vessel';
  const drawn = (s: ScaleStop) => !byRule(s) && metresOf(s) !== null && !!specOf(s).metric;
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const eyes = new ResizeObserver(read);
    eyes.observe(el);
    return () => eyes.disconnect();
  }, []);
  const thin = size.w < 640;
  const clear = useMemo(() => ({ x: 14, y: 14, w: Math.max(120, size.w - 28), h: Math.max(120, size.h - 74) }), [size]);
  const short = Math.min(clear.w, clear.h);
  const home = useCallback((s: ScaleStop): ScaleCam => specOf(s).home?.(s, { w: clear.w, h: clear.h }) ?? { cx: 0, cy: 0, span: (metresOf(s) ?? 1) * 1.15 }, [clear]);
  const now = cam ?? home(stop);
  const flight = useRef<(() => void) | null>(null);
  const halt = () => {
    flight.current?.();
    flight.current = null;
  };
  useEffect(() => halt, []);
  const joins = (a: ScaleStop, b: ScaleStop) => drawn(a) && drawn(b) && worldOf(a) !== null && worldOf(a) === worldOf(b);
  /** Stops that share one drawing are places in it, and the camera flies from one to the next. */
  const open = (s: ScaleStop) => {
    halt();
    setId(s.id);
    setFlat({ x: 0, y: 0, zoom: 1 });
    setPicked(null);
    const to = drawn(s) ? home(s) : null;
    if (!to || !joins(stop, s) || still()) return setCam(to);
    const from = now;
    setCam(from);
    const far = Math.log(to.span / from.span);
    flight.current = carry('drift', { x: 0, v: 0 }, 1, ({ x }) => {
      if (x === 1) return setCam(to);
      const span = from.span * Math.exp(far * x);
      // The ground between the two moves so that the place it goes to stays in line with the eye.
      const share = Math.abs(far) < 1e-6 ? x : (span - from.span) / (to.span - from.span);
      setCam({ span, cx: from.cx + (to.cx - from.cx) * share, cy: from.cy + (to.cy - from.cy) * share });
    });
  };
  const mid = { x: clear.x + clear.w / 2, y: clear.y + clear.h / 2 };
  const k = short / now.span;

  const next = beside(route, id, 1);
  const way: Way | null = next && { key: next.id, label: next.label.toLowerCase(), go: () => open(next) };
  const zoom = (p: { x: number; y: number }, by: number): { left: number; on?: Way | null } => {
    halt();
    if (!drawn(stop)) {
      const z = Math.max(1, Math.min(SCHEMATIC_IN, flat.zoom * by));
      setFlat({ x: p.x - mid.x - ((p.x - mid.x - flat.x) / flat.zoom) * z, y: p.y - mid.y - ((p.y - mid.y - flat.y) / flat.zoom) * z, zoom: z });
      if (by < 1 && flat.zoom > 1.0001) return { left: 0 };
      return { left: Math.log(by) - Math.log(z / flat.zoom), on: by > 1 ? way : undefined };
    }
    const widest = home(route[0]);
    const joined = (s: ScaleStop | null) => !!s && joins(stop, s);
    const wider = beside(route, id, -1);
    // The shell, its trays and its wall are one drawing, so a hand goes through them without a stop.
    const most = joined(wider) || !wider ? widest.span : home(stop).span;
    const least = joined(next) ? 0 : Math.min(...[metresOf(stop)!, ...stop.features.filter((f) => f.metres > 0).map((f) => f.metres)]) * 1.2;
    const span = Math.max(Math.min(least, now.span), Math.min(most, now.span / by));
    const [x, y] = [now.cx + ((p.x - mid.x) * now.span) / short, now.cy + ((p.y - mid.y) * now.span) / short];
    const at = span === most && !wider ? widest : { span, cx: x + (now.cx - x) * (span / now.span), cy: y + (now.cy - y) * (span / now.span) };
    const left = Math.log(by) - Math.log(now.span / span);
    setCam(at);
    const over = crossed(route, id, { span });
    if (over && joined(beside(route, id, over))) setId(beside(route, id, over)!.id);
    if (by < 1 && now.span < most * 0.9999) return { left: 0 };
    return { left: Math.abs(left) > 1e-9 ? left : 0, on: by > 1 ? (joined(next) ? null : way) : undefined };
  };
  const mine = (p: { x: number; y: number }) => {
    const [a, b] = [box.current!.closest('.st-root')!.getBoundingClientRect(), box.current!.getBoundingClientRect()];
    return { x: p.x - (b.x - a.x), y: p.y - (b.y - a.y) };
  };
  const pan = (dx: number, dy: number) => {
    halt();
    if (!drawn(stop)) return setFlat((f) => ({ ...f, x: f.x + dx, y: f.y + dy }));
    const h = home(route[0]);
    const hold = (v: number, c: number) => Math.max(c - h.span, Math.min(c + h.span, v));
    setCam({ ...now, cx: hold(now.cx - dx / k, h.cx), cy: hold(now.cy - dy / k, h.cy) });
  };
  const last = beside(route, id, -1);
  give.current = {
    closer: () => way,
    wider: () => last && { key: last.id, label: last.view === 'vessel' ? `the whole of ${unit.id}` : last.label.toLowerCase(), go: () => open(last) },
    zoom: (p, by) => zoom(mine(p), by),
    pan,
    step: (by) => {
      if (by > 1) {
        if (!next) return true;
        open(next);
        return true;
      }
      return false;
    },
  };
  useEffect(() => {
    box.current?.dispatchEvent(new CustomEvent(LOOK, { bubbles: true }));
  }, [id]);
  // The rail reads how far in this is, and opens a stop by its number.
  const opens = useRef(open);
  opens.current = open;
  useEffect(() => useInside.setState({ n: route.length, i: route.findIndex((s) => s.id === id), open: (i) => route[i] && opens.current(route[i]) }), [route, id]);
  useEffect(() => () => useInside.setState({ n: 0, i: 0, open: null }), []);
  const hands = useFingers(box, pan);
  const at = (x: number, y: number): [number, number] => [mid.x + (x - now.cx) * k, mid.y + (y - now.cy) * k];
  const go = (to: string) => ((s) => s && open(s))(route.find((s) => s.id === to));
  const spec = specOf(stop);
  const plan = rule && byRule(stop) ? extent(rule) : null;
  const kr = plan ? Math.min(clear.w / plan.w, (clear.h - 60) / plan.h) * flat.zoom : 0;
  const per = plan ? kr : k;
  const bar = plan || drawn(stop) ? niceLength(130 / per) : 0;
  const share = plan ? unit.values.find((v) => v.ref.endsWith(':input.V_wf'))?.value : null;
  const general = isGeneral(stop.standing);
  return (
    <div className="st-unit" data-testid="unit-view" data-stop={id} data-unit={unit.id}>
      <div className="st-depth" role="group" aria-label={`How close to look at ${unit.id}`}>
        <h2 tabIndex={-1} data-heading className="outline-none">
          {unit.id}
          <span>{unit.type}</span>
        </h2>
        <ol>
          {route.map((s) => (
            <li key={s.id}>
              <button type="button" aria-current={s.id === id ? 'step' : undefined} onClick={() => open(s)} data-testid="unit-stop" data-stop={s.id}>
                {s.view === 'vessel' ? 'The whole unit' : s.label}
                {metresOf(s) !== null && <span className="font-num">{lengthWords(metresOf(s)!)}</span>}
              </button>
            </li>
          ))}
        </ol>
        <div className="st-facts" data-scrolls="">
          <p className={names('st-standing', general && 'is-general')} data-testid="unit-standing">
            {stop.standing === 'record' ? 'The model’s own record' : standingOf(stop)}
          </p>
          {plan && (
            <p className="st-rule" data-testid="drawn-says">
              {rule!.words}
            </p>
          )}
          {ruled && (stop.view === 'vessel' || !route.some((s) => s.view === 'vessel')) && <AloneSwitch />}
          {stop.span && !plan && <p>{stop.span.words}</p>}
          <dl className="st-values">
            {stop.facts.slice(0, thin ? 4 : 12).map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd className="font-num">{f.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-ink-soft">{stop.source}</p>
        </div>
      </div>
      <div ref={box} className={names('st-glass st-scale sc-glass', general && 'is-general')} {...hands} data-testid="unit-glass" data-cam={`${now.cx},${now.cy},${now.span}`}>
        {size.w > 0 && (
          <svg width={size.w} height={size.h} className="block" role="img" aria-label={`${unit.id}: ${stop.label}. ${stop.span?.words ?? ''}`}>
            <defs>
              <pattern id="sd-hatch" width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <path d="M0 0V5" stroke="rgb(var(--violet))" strokeWidth={1.3} />
              </pattern>
            </defs>
            {plan ? (
              <g transform={`translate(${mid.x + flat.x - (plan.x + plan.w / 2) * kr} ${mid.y - 30 + flat.y - (plan.y + plan.h / 2) * kr})`}>
                <Drawn d={rule!} k={kr} level={typeof share === 'number' && share > 0 && share < 1 ? share : null} />
              </g>
            ) : drawn(stop) ? (
              createElement(spec.metric!, { stop, ladder, cam: now, size, clear, px: (m: number) => m * k, at, picked, pick: setPicked, go })
            ) : spec.schematic ? (
              <g transform={`translate(${mid.x + flat.x} ${mid.y + flat.y}) scale(${flat.zoom}) translate(${-clear.w / 2} ${-clear.h / 2})`}>
                {createElement(spec.schematic, { stop, ladder, size: { w: clear.w, h: clear.h }, zoom: flat.zoom, seen: { x: 0, y: 0, w: clear.w, h: clear.h }, picked, pick: setPicked, go })}
              </g>
            ) : null}
            {bar > 0 && (
              <g transform={`translate(${size.w - 24 - bar * per} ${size.h - 66})`} data-testid="unit-bar">
                <path d={`M0 -5V0H${bar * per}V-5`} fill="none" stroke="rgb(var(--ink))" strokeWidth={1.5} />
                <text x={(bar * per) / 2} y={-6} textAnchor="middle" fontSize={12} fill="rgb(var(--ink))">
                  {lengthWords(bar)}
                </text>
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  );
}
