// The ends of the sheet's own zoom. An area lies inside the plant, the plant inside its fence, and a unit holds an inside
// of its own. At each end the drawing gives way slowly, the foot of the glass names the view that comes next, and going on
// opens it, once in each gesture. With the detail held, the ends are ends.
import { create } from 'zustand';
import { begins, inHand, opened, Pressure, type Turn } from '@/lib/gesture';
import { traced } from '@/lib/gestureTrace';
import type { ScaleLadder } from '@/lib/scales';
import { parseRef } from '@/lib/sheet';
import { realRef } from '../graph';
import { useSheet } from '../state';
import { peek, useScale } from './store';

/** One way on from an end. */
export interface Way {
  label: string;
  go: () => void;
}
interface Edge {
  way: -1 | 1;
  /** The view that comes next, once it is known; null while the service is asked, '' when there is none. */
  next: string | null;
  /** How far on, from 0 to 1. */
  near: number;
  go: () => void;
  /** Other ways on from here, each a press. */
  others: Way[];
}
export const useEdge = create<{ edge: Edge | null }>(() => ({ edge: null }));

/** A drawing at this part of its fitted size is at its outward end. */
const SMALL = 0.62;
/** An area's card at this scale is at its inward end: it holds no more until it is opened. */
const CARD = 1.9;
/** How much of a turn the drawing still follows at an end. */
const GIVE = 0.14;
/** How long an end is shown after the hand has gone on elsewhere, and how soon an answer still belongs to the hand. */
const RESTS = 3000;
const SOON = 400;

/** The view past an end: its key, its name where that is known already, and the way there. */
interface Past {
  way: -1 | 1;
  key: string;
  label: string | null;
  /** The scale at which the drawing begins to give way. */
  end: number;
  /** Reads the name and the other ways from the service. */
  read?: () => Promise<{ label: string; others?: Way[] }> | null;
  go: () => void;
}

export interface At {
  k: number;
  /** The scale that shows the whole drawing, worked out only when it is asked for. */
  whole: () => number;
  most: number;
  /** The thing under the pointer, or in hand. */
  under: string | null;
}

function past(by: number, at: At): Past | null {
  const s = useSheet.getState();
  const open = useScale.getState().open;
  if (by < 1) {
    const end = at.whole() * SMALL;
    if (at.k >= 1.3 || at.k * by >= end) return null;
    if (s.scope.area || s.scope.loop) return { way: -1, key: 'plant', label: 'The whole plant', end, go: () => s.goScope({ area: null, grouped: s.scope.grouped }, { frame: 'fit' }) };
    const from = s.value ?? realRef(s.sel);
    return { way: -1, key: 'out', label: null, end, read: () => peek(from)?.then((l) => ({ label: l.stops.find((x) => x.direction === 'out')?.label ?? '' })) ?? null, go: () => void open({ way: 'out' }) };
  }
  const p = at.under ? parseRef(at.under) : null;
  if (p?.kind === 'area') {
    if (at.k * by < CARD) return null;
    const area = s.sheet?.areas.find((a) => a.id === p.id);
    return area ? { way: 1, key: at.under!, label: area.label, end: CARD, go: () => s.goScope({ area: area.id, grouped: s.scope.grouped }, { sel: null, frame: 'fit' }) } : null;
  }
  if ((p?.kind !== 'unit' && p?.kind !== 'stream') || at.k * by < at.most) return null;
  const ref = `${p.kind}:${p.id}`;
  const inside = (l: ScaleLadder) => {
    const paths = l.paths.filter((x) => x.key !== 'site' && x.key !== 'calculation' && l.stops.some((q) => q.path === x.key && q.direction === 'in'));
    const name = l.focus?.label ?? p.id;
    // A unit whose design the record leaves out is entered by its largest stream, which the words name.
    const first = p.kind === 'unit' && paths[0]?.key === 'contents' ? l.stops.find((q) => q.path === 'contents' && q.direction === 'in') : null;
    return { label: first ? `${first.label}, a stream at ${name}` : paths.length ? `Inside ${name}` : '', others: paths.slice(1).map((x) => ({ label: x.label, go: () => void open({ ref, path: x.key }) })) };
  };
  return { way: 1, key: ref, label: null, end: at.most, read: () => peek(ref)?.then(inside) ?? null, go: () => void open({ ref, way: 'in' }) };
}

const pressure = new Pressure();
let last = -Infinity;
let timer: ReturnType<typeof setTimeout> | undefined;
const letGo = () => {
  clearTimeout(timer);
  pressure.clear();
  if (useEdge.getState().edge) useEdge.setState({ edge: null });
};
/** A pointer or the keyboard on the words keeps them there. */
export const holdEdge = (on: boolean) => {
  clearTimeout(timer);
  if (!on && useEdge.getState().edge) timer = setTimeout(letGo, RESTS);
};
/** Through the end, by a hand or by a press. */
const through = (next: Pick<Past, 'key' | 'go'>) => {
  letGo();
  opened();
  traced({ at: performance.now(), by: 'sheet', crosses: next.key });
  next.go();
};

/** A press on a button or a key, as a turn of a gesture of its own. */
export const onePress = (by: number): Turn => ({ id: begins(), way: 'zoom', ln: Math.log(by), dx: 0, dy: 0, coasting: false, at: performance.now() });
/** What two fingers did between two events, as a turn of the gesture in hand. */
export const oneTurn = (by: number): Turn => ({ id: inHand(), way: 'zoom', ln: Math.log(by), dx: 0, dy: 0, coasting: false, at: performance.now() });

/** What the drawing may zoom by, given what a hand asks for. */
export function pastTheEnd(by: number, at: At, turn: Turn): number {
  const next = useScale.getState().auto && by !== 1 ? past(by, at) : null;
  if (!next) {
    if (by !== 1) letGo();
    return by;
  }
  if (pressure.key !== next.key) {
    letGo();
    pressure.key = next.key;
    useEdge.setState({ edge: { way: next.way, next: next.label, near: 0, go: () => through(next), others: [] } });
    next.read?.()?.then(
      ({ label, others = [] }) => {
        const e = useEdge.getState().edge;
        if (!e || pressure.key !== next.key) return;
        useEdge.setState({ edge: { ...e, next: label, others } });
        // The hand has pushed through while the answer was on its way, and is still at it.
        if (label && pressure.near >= 1 && performance.now() - last < SOON) through(next);
      },
      () => {},
    );
  }
  last = performance.now();
  holdEdge(false);
  const edge = useEdge.getState().edge!;
  // As far as the end the drawing follows the hand, and past it only a little.
  const to = by < 1 ? Math.min(1, next.end / at.k) : Math.max(1, next.end / at.k);
  // Nothing lies past it: the end holds.
  if (edge.next === '') return to;
  const over = by / to;
  const done = pressure.add(next.key, Math.log(over), turn);
  useEdge.setState({ edge: { ...edge, near: pressure.near } });
  // Outward the give has a floor, so one trip after another finds the drawing where the first one did.
  if (!done || edge.next === null) return by < 1 ? Math.max(to * Math.pow(over, GIVE), Math.min(1, (next.end * 0.9) / at.k)) : to * Math.pow(over, GIVE);
  through(next);
  return 1;
}
