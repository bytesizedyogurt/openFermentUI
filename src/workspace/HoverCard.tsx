// What stands under the pointer, or under a person's keys: its name, where it comes from and goes to, and one reading
// that fits the lens. The card takes no focus and moves nothing, and keeps clear of the ends of the pipe it speaks of.
import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { loopOf, parseRef, streamName, streamValue, type FlowsheetSheet, type SheetStream, type SheetValue } from '@/lib/sheet';
import { plural, showValue, words, type Units } from './format';
import type { Box, Pt } from './layout';
import { BASIS_WORDS, type LensView } from './lens';
import { heat } from './loopLens';
import { overlap, pickOf } from './place';
import type { Plan, PlanPipe } from './plan';
import type { FlowBasis } from './state';

export interface Pointed {
  /** Where the pointer is, or the middle of what the keys came to, on the glass. */
  x: number;
  y: number;
  ref: string;
  /** The pipe itself, when one ref is drawn as several. */
  pipe: string | null;
}

interface Said {
  tag: string | null;
  name: string;
  from?: string;
  to?: string;
  /** What the reading is, and what it reads; null when the record has none. */
  label?: string;
  reading?: string | null;
  missing?: string;
  note?: string;
}

const NONE = { temperature: 'The record states no temperature.', flow: 'The record states no flow.' };

/** One reading of some streams that run as one: their flows add up, their temperatures span. */
function readingOf(streams: SheetStream[], view: LensView, basis: FlowBasis, units: Units): Pick<Said, 'label' | 'reading' | 'missing'> {
  if (view.lens === 'temperature') return { label: 'Temperature', reading: view.pipe(streams, { returns: false, main: false }).label, missing: NONE.temperature };
  const field = view.lens === 'flow' ? basis : 'massFlow';
  const all = streams.map((s) => streamValue(s, field)).filter((v): v is SheetValue => typeof v?.value === 'number');
  const label = `${BASIS_WORDS[field]} flow`;
  if (all.length < streams.length) return { label, reading: null, missing: streams.length > 1 ? 'The record states no flow for some of them.' : NONE.flow };
  return { label, reading: words(showValue({ value: all.reduce((n, v) => n + (v.value as number), 0), unit: all[0].unit }, units)) };
}

/** The card in one sentence, for a line whose ref is a value drawn on both sides of a loop. */
export function sayLine(at: Pointed, sheet: FlowsheetSheet, plan: Plan, view: LensView, basis: FlowBasis, units: Units): string {
  const s = say(at, sheet, plan, view, basis, units);
  return s ? `${s.name}, from ${s.from} to ${s.to}. ${s.reading ? `${s.label}: ${s.reading}.` : (s.missing ?? '')}` : '';
}

function say(at: Pointed, sheet: FlowsheetSheet, plan: Plan, view: LensView, basis: FlowBasis, units: Units): Said | null {
  const pipe = plan.pipes.find((p) => p.id === at.pipe);
  if (pipe?.line && plan.loop) {
    const { loop } = plan.loop;
    const { side, users } = pipe.line;
    const who = users.length === 1 ? users[0] : plural(users.length, 'unit');
    const [from, to] = side === 'supply' ? [loop.supplier ?? 'its supplier', who] : [who, loop.supplier ?? 'its supplier'];
    const one = users.length === 1 ? loop.users.find((u) => u.unitId === users[0]) : undefined;
    const temp = loop[side];
    const name = `${loop.label.replace(/ loop$/, '')} ${side}`;
    if (view.lens === 'temperature' || !one) return { tag: null, name, from, to, label: 'Temperature', reading: temp ? words(showValue(temp, units)) : null, missing: 'The file states no temperature here.' };
    if (view.lens === 'duty' || !one.flow) return { tag: null, name, from, to, label: 'Duty', reading: heat(one.duty, loop, units), note: one.flow ? undefined : 'The file gives nothing to work a flow out from.' };
    return { tag: null, name, from, to, label: 'Flow', reading: words(showValue(one.flow, units)) };
  }
  const place = (id: string | null | undefined, s?: SheetStream) => id ?? (s?.unresolved ? 'an open end' : 'outside the plant');
  if (pipe || at.ref.startsWith('ends:')) {
    const streams = pipe?.streams ?? plan.nodes.find((n) => `ends:${n.id}` === at.ref)?.streams ?? [];
    if (streams.length === 1) {
      const [s] = streams;
      const named = !!s.name && s.name !== s.id;
      return { tag: s.id || s.key, name: named ? streamName(s).replace(/_/g, ' ') : '', from: place(s.from ?? s.suppliedBy, s), to: place(s.to, s), ...readingOf(streams, view, basis, units) };
    }
    if (!streams.length) return null;
    const area = (id: string | undefined) => (id?.startsWith('area:') ? sheet.areas.find((a) => a.id === id.slice(5))?.label : undefined) ?? 'outside the plant';
    const list = streams.slice(0, 3).map(streamName).join(', ');
    return { tag: null, name: `${plural(streams.length, 'stream')}: ${list}${streams.length > 3 ? ` and ${streams.length - 3} more` : ''}`, from: area(pipe?.from), to: area(pipe?.to), ...readingOf(streams, view, basis, units) };
  }
  const p = parseRef(at.ref);
  if (p?.kind === 'stream') {
    const s = sheet.streams.find((x) => x.key === p.id);
    return s ? { tag: s.id || s.key, name: s.name && s.name !== s.id ? streamName(s).replace(/_/g, ' ') : '', from: place(s.from ?? s.suppliedBy, s), to: place(s.to, s), ...readingOf([s], view, basis, units) } : null;
  }
  if (p?.kind === 'unit') {
    const u = sheet.units.find((x) => x.id === p.id);
    const b = u && view.unit(u);
    return u ? { tag: u.id, name: u.type, ...(b ? { label: view.reads ?? view.title, reading: `${b.mark ? `${b.mark} ` : ''}${b.text}` } : {}) } : null;
  }
  if (p?.kind === 'area') {
    const a = sheet.areas.find((x) => x.id === p.id);
    return a ? { tag: null, name: a.label, note: `${plural(a.unitIds.length, 'unit')}${a.leading.length ? `, ${a.leading.join(' and ')}` : ''}` } : null;
  }
  const loop = p?.kind === 'loop' ? loopOf(sheet, p.id) : undefined;
  if (loop) {
    const v = [loop.load, loop.flow, loop.supply, loop.return, ...loop.users.map((u) => u.flow)].find((x) => x?.ref === at.ref);
    return { tag: null, name: loop.label, ...(v ? { label: v.label, reading: words(showValue(v, units)) } : {}), note: 'Click to see where it comes from' };
  }
  return null;
}

const GAP = 18;

/** Of the places round the point, the one that stands on the glass and covers neither end of the pipe, nor what stands there. */
function placeFor(at: Pt, w: number, h: number, size: { w: number; h: number }, keep: Box[]): Pt {
  let best = { x: at.x + GAP, y: at.y + GAP };
  let least = Infinity;
  const tries = [GAP, GAP * 3, GAP * 6].flatMap((d) => [
    { x: at.x + GAP, y: at.y + d },
    { x: at.x + GAP, y: at.y - d - h },
    { x: at.x - GAP - w, y: at.y + d },
    { x: at.x - GAP - w, y: at.y - d - h },
    { x: at.x - w / 2, y: at.y + d },
    { x: at.x - w / 2, y: at.y - d - h },
  ]);
  tries.forEach((p, i) => {
    const out = Math.max(0, 8 - p.x) + Math.max(0, 8 - p.y) + Math.max(0, p.x + w + 8 - size.w) + Math.max(0, p.y + h + 8 - size.h);
    const covered = keep.reduce((n, k) => n + Math.min(1, overlap({ x: p.x - 6, y: p.y - 6, w: w + 12, h: h + 12 }, k) / Math.max(1, Math.min(k.w * k.h, 2500))), 0);
    const cost = out * 10 + covered * 100 + i;
    if (cost < least) [least, best] = [cost, p];
  });
  return best;
}

export function HoverCard({ at, sheet, plan, view, basis, units, size, toGlass }: { at: Pointed; sheet: FlowsheetSheet; plan: Plan; view: LensView; basis: FlowBasis; units: Units; size: { w: number; h: number }; toGlass: (p: Pt) => Pt }) {
  const box = useRef<HTMLDivElement>(null);
  const [put, setPut] = useState<Pt | null>(null);
  const said = say(at, sheet, plan, view, basis, units);
  const pipe: PlanPipe | undefined = plan.pipes.find((p) => p.id === at.pipe) ?? plan.pipes.find((p) => pickOf(p) === at.ref);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const onGlass = (b: Box): Box => {
      const [a, z] = [toGlass(b), toGlass({ x: b.x + b.w, y: b.y + b.h })];
      return { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y };
    };
    const ends = pipe ? [pipe.points[0], pipe.points[pipe.points.length - 1]].map(toGlass).map((p) => ({ x: p.x - 8, y: p.y - 8, w: 16, h: 16 })) : [];
    const there = pipe ? plan.nodes.filter((n) => n.id === pipe.from || n.id === pipe.to).map((n) => onGlass(n.kind === 'unit' ? n.box : n.body)) : [];
    setPut(placeFor(at, el.offsetWidth, el.offsetHeight, size, [...ends, ...there]));
  }, [at, pipe, plan, size, toGlass]);
  if (!said) return null;
  return (
    <div ref={box} className="of-tip" style={{ left: put?.x ?? at.x + GAP, top: put?.y ?? at.y + GAP, visibility: put ? 'visible' : 'hidden' }} data-testid="sheet-hover" aria-hidden>
      <p className="of-tip-name">
        {said.tag && <b>{said.tag}</b>}
        {said.name && <span>{said.name}</span>}
      </p>
      {said.from && said.to && (
        <p className="of-tip-way">
          <span>{said.from}</span>
          <ArrowRight size={13} aria-hidden />
          <span>{said.to}</span>
        </p>
      )}
      {said.label && (
        <p className="of-tip-reading">
          <span>{said.label}</span>
          {said.reading ? <b>{said.reading}</b> : <em>{said.missing}</em>}
        </p>
      )}
      {said.note && <p className="of-tip-note">{said.note}</p>}
    </div>
  );
}
