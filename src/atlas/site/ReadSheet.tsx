// A library plant's sheet, read only: the workspace's plan, pipes, equipment and lenses, under its own camera. A
// closer view opens from a closed area or a unit once it is large on the glass and a hand pushes on.
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { FlowsheetSheet } from '@/lib/sheet';
import { detailAt, fitTo, textHeld, textScale, tooFar, type Detail } from '@/workspace/camera';
import { AreaNode, Brackets, EndNode, Pipe, UnitNode } from '@/workspace/Drawing';
import { lensView, type LensView } from '@/workspace/lens';
import type { Marks } from '@/workspace/marks';
import { crowded, heldBoxes, namesShow, placeLabels } from '@/workspace/place';
import { FRAME_PAD, opensGrouped, planOf, type PlanNode } from '@/workspace/plan';
import { useShape } from '@/workspace/shape';
import { carries, Flow, heads, useFlow } from './draw/Flow';
import { useFingers } from './fingers';
import { jobOfArea, placeAt, to, type Way } from './ladder';
import type { Give } from './ModelStage';
import { JOB_SHORT } from './models';
import type { Preview } from './previews';
import { plural } from '@/workspace/format';

export const READS = [
  { id: 'process', label: 'Process' },
  { id: 'temperature', label: 'Temperature' },
  { id: 'flow', label: 'Flow' },
  { id: 'duty', label: 'Heat' },
  { id: 'cost', label: 'Cost' },
] as const;
const PLAIN: Marks = { draft: new Set(), diff: new Map(), inside: new Map(), side: null, set: new Map(), finding: new Set(), never: new Set(), pinned: new Set(), pathShown: 0 };
const ROOM = { top: 60, right: 18, bottom: 62, left: 18 };
/** The part of the glass a thing takes before a push on it goes inside. */
const LARGE = 0.3;
const MOST = 3.2;

export function ReadSheet({ site, preview, sheet, area, lens, lit, sel, onSel, give, onArea, onUnit }: { site: string; preview: Preview; sheet: FlowsheetSheet; area: string | null; lens: (typeof READS)[number]['id']; lit: Set<string>; sel: string | null; onSel: (unit: string | null) => void; give: Give; onArea: (id: string) => void; onUnit: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<SVGGElement>(null);
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [seen, setSeen] = useState<{ s: number; detail: Detail }>({ s: 1, detail: 'full' });
  const shape = useShape(size, 0, 0, size.w > 0);
  const plan = useMemo(() => planOf(sheet, { area, grouped: !area && opensGrouped(sheet) }, shape), [sheet, area, shape]);
  const view = useMemo((): LensView => {
    const own = lensView(sheet, lens, 'massFlow', 'plant', null);
    // The record numbers its areas. What most of an area's units do is under its number.
    return lens === 'process' ? { ...own, area: (a: FlowsheetSheet['areas'][number]) => ({ text: `${plural(a.unitIds.length, 'unit')}, ${JOB_SHORT[jobOfArea(preview, a)]}`, tone: 'quiet' }) } : own;
  }, [preview, sheet, lens]);

  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setSize((was) => (was.w === el.clientWidth && was.h === el.clientHeight ? was : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const eyes = new ResizeObserver(read);
    eyes.observe(el);
    return () => eyes.disconnect();
  }, []);

  const apply = useCallback((c: { x: number; y: number; k: number }) => {
    cam.current = c;
    world.current?.setAttribute('transform', `translate(${c.x} ${c.y}) scale(${c.k})`);
    if (box.current) box.current.dataset.cam = `${c.x},${c.y},${c.k}`;
    setSeen((was) => {
      const [s, detail] = [textHeld(c.k, was.s), detailAt(c.k, was.detail)];
      return s === was.s && detail === was.detail ? was : { s, detail };
    });
  }, []);
  const whole = useMemo(() => {
    const c = fitTo({ x: 0, y: 0, w: plan.w, h: plan.h }, size, size.w < 520 ? { ...ROOM, left: 6, right: 6 } : ROOM, 10, 1.5);
    // Where a plant is longer than the glass at a size that reads, it starts at its first area.
    return plan.h * c.k > size.h - ROOM.top ? { ...c, y: ROOM.top + 6 } : c;
  }, [plan, size]);
  useLayoutEffect(() => {
    if (!size.w) return;
    // On a phone the whole plant is too small to read, so it opens at the width of the glass, from its first area.
    const wide = (size.w - 20) / plan.w;
    const opens = size.w < 520 && wide > whole.k * 1.4 ? { k: Math.min(wide, 0.62), x: (size.w - plan.w * Math.min(wide, 0.62)) / 2, y: whole.y } : whole;
    setSeen({ s: textScale(opens.k), detail: detailAt(opens.k) });
    apply(opens);
  }, [whole, plan, size.w, apply]);

  const s = Math.min(seen.s, plan.words);
  const far = tooFar(plan, s);
  const full = seen.detail === 'full';
  const laid = useMemo(() => {
    const seats = crowded(plan, view, s, far, PLAIN, full);
    return { seats, labels: placeLabels(plan, view, s, far, heldBoxes(plan, view, s, full, far, PLAIN, null, seats), new Set()) };
  }, [plan, view, s, far, full]);

  const onGlass = (n: PlanNode) => {
    const c = cam.current;
    return { x: n.box.x * c.k + c.x, y: n.box.y * c.k + c.y, w: n.box.w * c.k, h: n.box.h * c.k };
  };
  /** The unit or closed area under a place on the box, or the one a person has selected. */
  const under = (p: { x: number; y: number } | null): PlanNode | null => {
    const can = plan.nodes.filter((n) => n.kind === 'unit' || n.kind === 'area');
    const on = p && can.find((n) => ((b) => p.x > b.x - 6 && p.x < b.x + b.w + 6 && p.y > b.y - 6 && p.y < b.y + b.h + 6)(onGlass(n)));
    if (on) return on;
    const own = sel ? can.find((n) => n.unit?.id === sel) : undefined;
    if (own || !p) return own ?? null;
    const far = (n: PlanNode) => ((b) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h)))(onGlass(n));
    const near = can.length ? can.reduce((a, b) => (far(b) < far(a) ? b : a)) : null;
    return near && far(near) < Math.max(size.w, size.h) / 2 ? near : null;
  };
  const way = (n: PlanNode | null): Way | null => (!n ? null : n.unit ? { key: n.ref, label: `${n.unit.id}, ${n.unit.type.toLowerCase()}`, go: () => onUnit(n.unit!.id), to: placeAt(to.unit(site, n.unit.id)) } : { key: n.ref, label: n.area!.label, go: () => onArea(n.area!.id), to: placeAt(to.model(site, { area: n.area!.id })) });
  /** From the frame's glass to this box. */
  const mine = (p: { x: number; y: number }) => {
    const [a, b] = [box.current!.closest('.st-root')!.getBoundingClientRect(), box.current!.getBoundingClientRect()];
    return { x: p.x - (b.x - a.x), y: p.y - (b.y - a.y) };
  };
  const held = (c: { x: number; y: number; k: number }) => {
    const [w, h] = [plan.w * c.k, plan.h * c.k];
    const edge = 90;
    return { k: c.k, x: Math.min(size.w - edge, Math.max(edge - w, c.x)), y: Math.min(size.h - edge, Math.max(edge - h, c.y)) };
  };
  const zoom = (p: { x: number; y: number }, by: number): { left: number; on?: Way | null } => {
    const c = cam.current;
    const n = by > 1 ? under(p) : null;
    const b = n && onGlass(n);
    const large = !!b && Math.max(b.w / size.w, b.h / size.h) >= LARGE;
    const k = Math.max(whole.k, Math.min(Math.max(MOST, whole.k), c.k * by));
    const short = Math.log(by) - Math.log(k / c.k);
    if (k !== c.k) {
      apply(k === whole.k ? whole : held({ k, x: p.x - ((p.x - c.x) / c.k) * k, y: p.y - ((p.y - c.y) / c.k) * k }));
    }
    if (by > 1 && large) return { left: Math.log(by), on: way(n) };
    if (by < 1 && c.k > whole.k * 1.0001) return { left: 0 };
    return { left: Math.abs(short) > 1e-9 ? short : 0, on: by > 1 ? way(n) : undefined };
  };
  give.current = {
    closer: (p) => way(under(p && mine(p))),
    zoom: (p, by) => zoom(mine(p), by),
    pan: (dx, dy) => {
      apply(held({ ...cam.current, x: cam.current.x + dx, y: cam.current.y + dy }));
    },
    step: (by) => {
      const n = sel ? under(null) : null;
      const b = n && onGlass(n);
      const at = b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x: size.w / 2, y: size.h / 2 };
      if (by < 1 && cam.current.k <= whole.k * 1.0001) return false;
      if (by > 1 && cam.current.k >= MOST * 0.999) return false;
      if (by > 1 && b && Math.max(b.w / size.w, b.h / size.h) >= LARGE) return false;
      zoom(at, by);
      return true;
    },
  };

  const hands = useFingers(
    box,
    (dx, dy) => give.current?.pan?.(dx, dy),
    (el) => {
      const on = el.closest('[data-testid=sheet-area]')?.getAttribute('data-area');
      if (on) return onArea(on);
      onSel(el.closest('[data-testid=sheet-unit]')?.getAttribute('data-unit') ?? null);
    },
  );
  const keys = (e: KeyboardEvent) => {
    const list = plan.nodes.filter((n) => n.kind === 'unit' || n.kind === 'area').sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y);
    const i = list.findIndex((n) => (n.unit?.id ?? n.area?.id) === (sel ?? on.current));
    if (e.key === 'Enter' && i >= 0) {
      e.preventDefault();
      return way(list[i])!.go();
    }
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const n = list[(i + by + list.length) % list.length];
    on.current = n.area?.id ?? null;
    if (n.unit) onSel(n.unit.id);
    else {
      onSel(null);
      setCard(n.area!.id);
    }
  };
  const on = useRef<string | null>(null);
  const [card, setCard] = useState<string | null>(null);

  const chosen = plan.nodes.find((n) => (sel ? n.unit?.id === sel : card !== null && n.area?.id === card));
  const pipes = useMemo(() => [...plan.pipes].sort((a, b) => Number(a.main) - Number(b.main)), [plan]);
  const [flow, slows] = useFlow();
  const [runs, setRuns] = useState(0);
  const marked = useMemo(() => (lens === 'flow' || lens === 'process' ? carries(plan.pipes, lens === 'flow') : []), [plan, lens]);
  return (
    <div
      ref={box}
      className="of-sheet st-glass"
      tabIndex={0}
      role="application"
      data-heading
      aria-label={`${sheet.title}, an example model. Arrow keys move between items, Enter opens an item, plus and minus zoom.`}
      data-testid="model-sheet"
      data-scope={area ?? 'whole'}
      {...hands}
      onDoubleClick={(e) => ((u) => u && onUnit(u))((e.target as Element).closest('[data-testid=sheet-unit]')?.getAttribute('data-unit'))}
      onKeyDown={keys}
    >
      <svg width="100%" height="100%" className="block select-none">
        <g ref={world}>
          {plan.frames.map((f) => (
            <g key={f.area.id} className="of-frame">
              <rect x={f.box.x} y={f.box.y} width={f.box.w} height={f.box.h} rx={12} />
              <text x={f.box.x + 18} y={f.box.y + 14 + 13 * Math.min(s, 5)} fontSize={Math.min(16 * Math.min(s, 5), FRAME_PAD.top - 18)}>
                {f.area.label}
              </text>
            </g>
          ))}
          {pipes.map((p) => (
            <Pipe key={p.id} pipe={p} view={view} label={laid.labels.get(p.id)} s={s} far={far} />
          ))}
          {flow !== 'runs' && !far && marked.flatMap(({ p }) => heads(p, 70 * s).map((h, i) => <path key={`${p.id}:${i}`} className="st-head" data-testid="flow-head" d="M-4 -4L3 0L-4 4" transform={`translate(${h.x} ${h.y}) rotate(${h.turn}) scale(${s})`} />))}
          {plan.nodes.map((n) => {
            const own = laid.seats.size.get(n.id) ?? s;
            const quiet = laid.seats.quiet;
            if (n.kind === 'unit')
              return (
                <g key={n.id} data-seat={to.unit(site, n.unit!.id)} data-lit={lit.has(n.unit!.id) || undefined}>
                  <UnitNode node={n} view={view} s={own} detail={seen.detail} names={namesShow(s, full)} dim={lit.size > 0 && !lit.has(n.unit!.id)} violet={false} mark={PLAIN} far={far || quiet.has(n.id)} mute={quiet.has(`over:${n.id}`)} short={quiet.has(`short:${n.id}`)} named={sel === n.unit!.id} lead={null} />
                </g>
              );
            if (n.kind === 'area')
              return (
                <g key={n.id} data-seat={to.model(site, { area: n.area!.id })}>
                  <AreaNode node={n} view={view} s={s} head={own} dim={false} violet={false} mark={PLAIN} onOpen />
                </g>
              );
            return <EndNode key={n.id} node={n} s={own} dim={lit.size > 0} far={far || quiet.has(n.id)} reading={n.kind === 'end' && lens !== 'process' ? view.pipe(n.streams!, { returns: false, main: false }).label : null} diff={null} />;
          })}
          {chosen && <Brackets box={chosen.box} s={s} violet />}
        </g>
      </svg>
      {flow === 'runs' && marked.length > 0 && size.w > 0 && <Flow pipes={marked} view={view} s={s} cam={cam} size={size} onSlow={slows} onRuns={setRuns} />}
      {(flow === 'runs' ? runs > 0 : marked.length > 0) && (
        <p className="of-float st-flow-key" data-testid="flow-key" data-state={flow}>
          {flow === 'runs' ? 'Marks' : 'Arrowheads'} {lens === 'flow' ? 'show the flow direction of each stream' : 'follow the main route'}{flow === 'runs' && runs < marked.length && ', where there is room'}
          {flow === 'runs' && ', at three speeds by mass'}
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {chosen?.unit ? `${chosen.unit.id}, ${chosen.unit.type}` : (chosen?.area?.label ?? '')}
      </p>
    </div>
  );
}
