// The ends of the sheet's own zoom. An area lies inside the plant, the plant inside its fence, and a unit holds an inside
// of its own. At each end the drawing gives way slowly, the foot of the glass names the view that comes next, and going on
// opens it. With the detail held, the ends are ends.
import { create } from 'zustand';
import { parseRef } from '@/lib/sheet';
import { realRef } from '../graph';
import { useSheet } from '../state';
import { peek, turning, useScale } from './store';

interface Edge {
  way: -1 | 1;
  /** The view that comes next, once it is known; null while the service is asked, '' when there is none. */
  next: string | null;
  /** How far on, from 0 to 1. */
  near: number;
}
export const useEdge = create<{ edge: Edge | null }>(() => ({ edge: null }));

/** What it takes to go through, as a ratio of zoom: about four notches of a wheel. */
const THROUGH = Math.log(2.6);
/** A drawing at this part of its fitted size is at its outward end. */
const SMALL = 0.62;
/** An area's card at this scale is at its inward end: it holds no more until it is opened. */
const CARD = 1.9;
/** How much of a turn the drawing still follows at an end. */
const GIVE = 0.14;
const RESTS = 1600;

/** The view past an end: its key, its name where that is known already, and the way there. */
interface Past {
  way: -1 | 1;
  key: string;
  label: string | null;
  /** Reads the name from the service. */
  read?: () => Promise<string> | null;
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
    if (at.k >= 1.3 || at.k * by >= at.whole() * SMALL) return null;
    if (s.scope.area || s.scope.loop) return { way: -1, key: 'plant', label: 'The whole plant', go: () => s.goScope({ area: null, grouped: s.scope.grouped }, { frame: 'fit' }) };
    const from = s.value ?? realRef(s.sel);
    return { way: -1, key: 'out', label: null, read: () => peek(from)?.then((l) => l.stops.find((x) => x.direction === 'out')?.label ?? '') ?? null, go: () => void open({ way: 'out', byHand: true }) };
  }
  const p = at.under ? parseRef(at.under) : null;
  if (p?.kind === 'area') {
    if (at.k * by < CARD) return null;
    const area = s.sheet?.areas.find((a) => a.id === p.id);
    return area ? { way: 1, key: at.under!, label: area.label, go: () => s.goScope({ area: area.id, grouped: s.scope.grouped }, { sel: null, frame: 'fit' }) } : null;
  }
  if ((p?.kind !== 'unit' && p?.kind !== 'stream') || at.k * by < at.most) return null;
  const ref = `${p.kind}:${p.id}`;
  const inside = (l: Awaited<NonNullable<ReturnType<typeof peek>>>) => (l.stops.some((x) => x.direction === 'in' && x.path !== 'calculation') ? `Inside ${l.focus?.label ?? p.id}` : '');
  return { way: 1, key: ref, label: null, read: () => peek(ref)?.then(inside) ?? null, go: () => void open({ ref, way: 'in', byHand: true }) };
}

let push = 0;
let key: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const letGo = () => {
  push = 0;
  key = null;
  if (useEdge.getState().edge) useEdge.setState({ edge: null });
};

/** What the drawing may zoom by, given what a hand asks for. */
export function pastTheEnd(by: number, at: At): number {
  const next = useScale.getState().auto && by !== 1 ? past(by, at) : null;
  if (!next) {
    letGo();
    return by;
  }
  if (key !== next.key) {
    push = 0;
    key = next.key;
    useEdge.setState({ edge: { way: next.way, next: next.label, near: 0 } });
    next.read?.()?.then(
      (label) => {
        const e = useEdge.getState().edge;
        if (e && key === next.key) useEdge.setState({ edge: { ...e, next: label } });
      },
      () => {},
    );
  }
  clearTimeout(timer);
  timer = setTimeout(letGo, RESTS);
  const edge = useEdge.getState().edge!;
  // Nothing lies past it: the end holds.
  if (edge.next === '') return 1;
  push += Math.abs(Math.log(by));
  const near = Math.min(1, push / THROUGH);
  useEdge.setState({ edge: { ...edge, near } });
  if (near < 1 || edge.next === null) return Math.pow(by, GIVE);
  letGo();
  turning();
  next.go();
  return 1;
}
