// How one drawing gives way to another that holds it, or lies in it. A thing on the sheet has a place there, its seat. A
// view inside it opens out of that seat and goes back into it, and the plant's own box on the fence is the seat of the
// whole sheet, so a person sees where they went and where they came from.
//
// The drawing that leaves is a still picture over the live one, which takes the hand from the first frame.
import { useStore } from '@/store';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a thing stands on the sheet now, in the window's own pixels; null asks for the whole drawing. */
type Seats = (ref: string | null) => Box | null;
let seats: Seats | null = null;
export const seatsAre = (f: Seats | null) => {
  seats = f;
};
export const seatOf = (ref: string | null): Box | null => {
  const b = seats?.(ref) ?? null;
  return b && b.w > 1 && b.h > 1 ? b : null;
};

export const calm = () => typeof window === 'undefined' || !window.matchMedia || useStore.getState().ui.reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const boxOf = (r: DOMRect): Box => ({ x: r.x, y: r.y, w: r.width, h: r.height });
export const shared = (a: Box, b: Box): Box => {
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
};

/** What is drawn on the glass and in sight there: the plant's box on a fence, the shell of a vessel, else all of it. */
export function drawnOn(glass: Element): Box | null {
  const own = glass.querySelector('[data-seat]');
  const g = own ?? glass.querySelector('svg > g');
  if (!g) return null;
  const b = shared(boxOf(g.getBoundingClientRect()), boxOf(glass.getBoundingClientRect()));
  return b.w > 1 && b.h > 1 ? b : null;
}

const LASTS = 280;
/** The view on the glass goes to where `to` says, once that is known, and fades on the way. */
export function leaves(glass: Element | null, to: () => Box | null) {
  const from = glass && drawnOn(glass);
  const svg = glass?.querySelector('svg');
  if (!from || !svg || calm()) return;
  const r = glass!.getBoundingClientRect();
  const over = document.createElement('div');
  over.className = 'sc-leaves sc-glass';
  over.setAttribute('aria-hidden', 'true');
  Object.assign(over.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, transformOrigin: `${from.x + from.w / 2 - r.left}px ${from.y + from.h / 2 - r.top}px` });
  const still = svg.cloneNode(true) as Element;
  still.querySelectorAll('[data-testid],[role],[tabindex]').forEach((e) => ['data-testid', 'role', 'tabindex'].forEach((a) => e.removeAttribute(a)));
  still.removeAttribute('data-testid');
  over.append(still);
  document.querySelectorAll('.sc-leaves').forEach((e) => e.remove());
  document.body.append(over);
  // The page that takes its place is laid out first, so the seat is read where it now stands.
  requestAnimationFrame(() => {
    const at = to();
    const s = at ? Math.max(0.02, Math.min(12, Math.min(at.w / from.w, at.h / from.h))) : 0.7;
    const [dx, dy] = at ? [at.x + at.w / 2 - from.x - from.w / 2, at.y + at.h / 2 - from.y - from.h / 2] : [0, 0];
    const run = over.animate([{ transform: 'none', opacity: 1 }, { opacity: 0.75, offset: 0.45 }, { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0 }], { duration: LASTS, easing: 'cubic-bezier(.3,0,.2,1)' });
    run.onfinish = run.oncancel = () => over.remove();
  });
}
/** The stage leaves for the sheet, back into the thing it was opened on. */
export const leavingFor = (ref: string | null, outward: boolean) => {
  if (typeof document === 'undefined') return;
  leaves(document.querySelector('[data-testid=scale-glass]'), () => seatOf(outward ? null : ref));
};
