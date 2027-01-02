// How one drawing gives way to another that holds it, or lies in it. A thing on the sheet has a place there, its seat. A
// view inside it opens out of that seat and goes back into it, and the plant's own box on the fence is the seat of the
// whole sheet, so a person sees where they went and where they came from.
//
// The drawing that leaves is a still picture over the live one, which takes the hand from the first frame.
import { useStore } from '@/store';
import { navigate, type Route } from '@/router';
import { placeOf } from '@/lib/studyPlaces';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a thing is on the sheet now, in the window's own pixels; null asks for the whole drawing. */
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
/** How many frames a drawing waits on the glass for the one that takes its place to say where it goes. */
const WAITS = 30;
/** The view on the glass goes to where `to` says, and fades on the way. It stays as it is while `to` has yet to know. */
export function leaves(glass: Element | null, to: () => Box | null | undefined) {
  const from = glass && drawnOn(glass);
  const svg = glass?.querySelector('svg');
  if (!from || !svg || calm()) return;
  const r = glass!.getBoundingClientRect();
  const over = document.createElement('div');
  over.className = 'sc-leaves sc-glass';
  over.setAttribute('aria-hidden', 'true');
  Object.assign(over.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, transformOrigin: `${from.x + from.w / 2 - r.left}px ${from.y + from.h / 2 - r.top}px` });
  // Until the page that takes its place is laid out, nothing half made shows through.
  over.style.background = getComputedStyle(glass!.closest('[data-testid=scale-stage]') ?? glass!).backgroundColor;
  const still = svg.cloneNode(true) as Element;
  still.querySelectorAll('[data-testid],[role],[tabindex]').forEach((e) => ['data-testid', 'role', 'tabindex'].forEach((a) => e.removeAttribute(a)));
  still.removeAttribute('data-testid');
  over.append(still);
  document.querySelectorAll('.sc-leaves').forEach((e) => e.remove());
  document.body.append(over);
  // The page that takes its place is laid out first, so the seat is read where it now stands.
  let waits = WAITS;
  const go = () => {
    const at = to();
    if (at === undefined && waits--) return void requestAnimationFrame(go);
    over.style.background = 'none';
    const s = at ? Math.max(0.02, Math.min(12, Math.min(at.w / from.w, at.h / from.h))) : 0.7;
    const [dx, dy] = at ? [at.x + at.w / 2 - from.x - from.w / 2, at.y + at.h / 2 - from.y - from.h / 2] : [0, 0];
    const run = over.animate([{ transform: 'none', opacity: 1 }, { opacity: 0.75, offset: 0.45 }, { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0 }], { duration: LASTS, easing: 'cubic-bezier(.3,0,.2,1)' });
    run.onfinish = run.oncancel = () => over.remove();
  };
  requestAnimationFrame(go);
}

// ── between the plant and its point on the map ───────────────────────
const MAP = '[data-testid=atlas-map]';
/** The mark of the place in hand, once the map is with its land drawn and has set it. */
const pointInHand = (): Box | undefined => {
  if (!document.querySelector(`${MAP}[data-ground]`)) return undefined;
  const mark = document.querySelector<HTMLElement>(`${MAP} [data-testid=map-point][data-held=selected] svg`);
  const b = mark && boxOf(mark.getBoundingClientRect());
  return b && b.w > 1 ? b : undefined;
};
/** The view on the glass goes to the project's point on the map. A project with no place there fades where it stands. */
export function leavesForMap() {
  if (typeof document === 'undefined') return;
  const placed = !!placeOf(useStore.getState().contexts);
  leaves(document.querySelector('[data-testid=scale-glass]'), () => (placed ? pointInHand() : document.querySelector(`${MAP}[data-ground]`) ? null : undefined));
}
/** The map opens at the point in hand and gives the glass to the plant that is there, drawn under it already. */
function leavesMap() {
  const map = document.querySelector<HTMLElement>(MAP);
  const ground = map?.querySelector('canvas');
  const at = pointInHand();
  if (!map || !ground || !at || calm()) return;
  const r = map.getBoundingClientRect();
  const over = document.createElement('div');
  over.className = 'sc-leaves';
  over.setAttribute('aria-hidden', 'true');
  Object.assign(over.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, transformOrigin: `${at.x + at.w / 2 - r.left}px ${at.y + at.h / 2 - r.top}px` });
  const still = document.createElement('canvas');
  still.width = ground.width;
  still.height = ground.height;
  still.style.cssText = 'width:100%;height:100%;display:block';
  still.getContext('2d')!.drawImage(ground, 0, 0);
  over.append(still);
  document.querySelectorAll('.sc-leaves').forEach((e) => e.remove());
  document.body.append(over);
  const run = over.animate([{ transform: 'none', opacity: 1 }, { opacity: 0.8, offset: 0.35 }, { transform: 'scale(6)', opacity: 0 }], { duration: LASTS, easing: 'cubic-bezier(.4,0,.6,1)' });
  run.onfinish = run.oncancel = () => over.remove();
}
/** From a project's map to its flowsheet. The flowsheet a person came from opens as they left it. */
export function backToSheet(project: string, from: Route | null) {
  const left = from?.project === project && (!from.segments.length || from.segments[0] === 'sheet') ? from.hash : null;
  leavesMap();
  navigate(left ? `#${left}` : `/p/${encodeURIComponent(project)}`);
}
/** The stage leaves for the sheet, back into the thing it was opened on. */
export const leavingFor = (ref: string | null, outward: boolean) => {
  if (typeof document === 'undefined') return;
  leaves(document.querySelector('[data-testid=scale-glass]'), () => seatOf(outward ? null : ref));
};
