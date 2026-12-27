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
import { LOOK, useFingers } from './fingers';
import type { Way } from './ladder';
import type { Give } from './ModelStage';
import { ladderOf } from './previews';

type Unit = FlowsheetSheet['units'][number];
const specOf = (s: ScaleStop) => INWARD[s.view] ?? {};
const drawn = (s: ScaleStop) => metresOf(s) !== null && !!specOf(s).metric;
const worldOf = (s: ScaleStop) => {
  const w = specOf(s).world;
  return (typeof w === 'function' ? w(s) : w) ?? null;
};

export function UnitView({ plant, unit, give }: { plant: string; unit: Unit; give: Give }) {
  const [ladder, setLadder] = useState<ScaleLadder | null>(null);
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
  const route = useMemo(() => ladder?.stops.filter((s) => s.path === 'construction' && s.direction === 'in') ?? [], [ladder]);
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
      <div className="st-wait" role="status">
        Reading {unit.id}.
      </div>
    );
  if (!route.length)
    return (
      <div className="st-wait" data-scrolls="" data-testid="unit-view" data-stop="values">
        <h2 tabIndex={-1} data-heading className="outline-none">
          {unit.id}, {unit.type}
        </h2>
        <p>{whyNot(ladder, 'construction')}</p>
        <Values unit={unit} />
      </div>
    );
  return <Scales unit={unit} ladder={ladder} route={route} give={give} />;
}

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

function Scales({ unit, ladder, route, give }: { unit: Unit; ladder: ScaleLadder; route: ScaleStop[]; give: Give }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [id, setId] = useState(route[0].id);
  const [cam, setCam] = useState<ScaleCam | null>(null);
  const [flat, setFlat] = useState({ x: 0, y: 0, zoom: 1 });
  const [picked, setPicked] = useState<string | null>(null);
  const stop = route.find((s) => s.id === id)!;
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
  const open = useCallback(
    (s: ScaleStop) => {
      setId(s.id);
      setCam(drawn(s) ? home(s) : null);
      setFlat({ x: 0, y: 0, zoom: 1 });
      setPicked(null);
    },
    [home],
  );
  const mid = { x: clear.x + clear.w / 2, y: clear.y + clear.h / 2 };
  const k = short / now.span;

  const next = beside(route, id, 1);
  const way: Way | null = next && { key: next.id, label: next.label.toLowerCase(), go: () => open(next) };
  const zoom = (p: { x: number; y: number }, by: number): { left: number; on?: Way | null } => {
    if (!drawn(stop)) {
      const z = Math.max(1, Math.min(SCHEMATIC_IN, flat.zoom * by));
      setFlat({ x: p.x - mid.x - ((p.x - mid.x - flat.x) / flat.zoom) * z, y: p.y - mid.y - ((p.y - mid.y - flat.y) / flat.zoom) * z, zoom: z });
      if (by < 1 && flat.zoom > 1.0001) return { left: 0 };
      return { left: Math.log(by) - Math.log(z / flat.zoom), on: by > 1 ? way : undefined };
    }
    const widest = home(route[0]);
    const joined = (s: ScaleStop | null) => !!s && drawn(s) && worldOf(s) !== null && worldOf(s) === worldOf(stop);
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
  const hands = useFingers(box, pan);
  const at = (x: number, y: number): [number, number] => [mid.x + (x - now.cx) * k, mid.y + (y - now.cy) * k];
  const go = (to: string) => ((s) => s && open(s))(route.find((s) => s.id === to));
  const spec = specOf(stop);
  const bar = drawn(stop) ? niceLength(130 / k) : 0;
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
          {stop.span && <p>{stop.span.words}</p>}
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
            {drawn(stop) ? (
              createElement(spec.metric!, { stop, ladder, cam: now, size, clear, px: (m: number) => m * k, at, picked, pick: setPicked, go })
            ) : spec.schematic ? (
              <g transform={`translate(${mid.x + flat.x} ${mid.y + flat.y}) scale(${flat.zoom}) translate(${-clear.w / 2} ${-clear.h / 2})`}>
                {createElement(spec.schematic, { stop, ladder, size: { w: clear.w, h: clear.h }, zoom: flat.zoom, seen: { x: 0, y: 0, w: clear.w, h: clear.h }, picked, pick: setPicked, go })}
              </g>
            ) : null}
            {bar > 0 && (
              <g transform={`translate(${size.w - 24 - bar * k} ${size.h - 66})`} data-testid="unit-bar">
                <path d={`M0 -5V0H${bar * k}V-5`} fill="none" stroke="rgb(var(--ink))" strokeWidth={1.5} />
                <text x={(bar * k) / 2} y={-6} textAnchor="middle" fontSize={12} fill="rgb(var(--ink))">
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
