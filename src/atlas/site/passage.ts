// How one view takes another's place: a closer one grows from the thing it is of, over the one it came from, and a wider
// one is found again underneath as the closer one goes back into it. The new view is live from its first frame.
import { useLayoutEffect, type RefObject } from 'react';

const MS = 240;
export const reduced = () => document.documentElement.dataset.reducedMotion === 'true' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Left {
  copy: HTMLElement;
  box: DOMRect;
  view: string;
  depth: number;
  /** Where each thing a closer view may grow from stood. */
  seats: Map<string, DOMRect>;
  at: number;
}
let left: Left | null = null;

/** The transform that lays `box` over `seat`, about its own middle, no smaller than keeps ink on the glass. */
function onto(box: DOMRect, seat: DOMRect): string {
  const k = Math.max(0.34, Math.min(1, Math.max(seat.width / box.width, seat.height / box.height)));
  const [x, y] = [seat.x + seat.width / 2 - (box.x + box.width / 2), seat.y + seat.height / 2 - (box.y + box.height / 2)];
  return `translate(${x * (1 - k * 0.4)}px, ${y * (1 - k * 0.4)}px) scale(${k})`;
}
const seatOf = (within: ParentNode, view: string) => [...within.querySelectorAll<HTMLElement>('[data-seat]')].find((e) => e.dataset.seat === view)?.getBoundingClientRect() ?? null;
const EASE = 'cubic-bezier(.2,.7,.2,1)';

/** The picture of a view that has gone, where it stood: something to look at, and nothing to press, hear or find. */
function lay(host: HTMLElement, { copy, box }: Left, over: boolean) {
  const h = host.getBoundingClientRect();
  Object.assign(copy.style, { position: 'absolute', left: `${box.x - h.x}px`, top: `${box.y - h.y}px`, width: `${box.width}px`, height: `${box.height}px`, zIndex: over ? '30' : '18', pointerEvents: 'none', margin: '0' });
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  copy.removeAttribute('data-testid');
  copy.querySelectorAll('[data-testid]').forEach((e) => e.removeAttribute('data-testid'));
  copy.dataset.leaves = '';
  host.append(copy);
}
function shrink(host: HTMLElement, l: Left, seat: DOMRect | null) {
  const { copy, box } = l;
  lay(host, l, true);
  const a = copy.animate([{ transform: 'none', opacity: 1 }, { transform: seat ? onto(box, seat) : 'scale(.92)', opacity: 0 }], { duration: MS, easing: EASE });
  a.onfinish = a.oncancel = () => copy.remove();
}

/** `view` names what stands in `el`, and `depth` how close it is. `map` gives the place on the map a board opens from. */
export function usePassage(el: RefObject<HTMLElement>, host: () => HTMLElement | null, view: string, depth: number, map: () => DOMRect | null) {
  useLayoutEffect(() => {
    const now = el.current;
    const stage = host();
    if (!now || !stage) return;
    const was = left && performance.now() - left.at < 400 ? left : null;
    left = null;
    if (!reduced()) {
      const box = now.getBoundingClientRect();
      if (was && was.depth > depth) shrink(stage, was, seatOf(now, was.view));
      else {
        const seat = was ? (was.seats.get(view) ?? null) : map();
        if (was && was.depth < depth) {
          // The view it came from lies beneath until this one covers it.
          lay(stage, was, false);
          setTimeout(() => was.copy.remove(), MS);
        }
        if (!was || was.depth !== depth) now.animate([{ transform: seat ? onto(box, seat) : 'scale(.94)', opacity: 0.3 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }], { duration: MS, easing: EASE });
      }
    }
    return () => {
      if (reduced()) return;
      const seats = new Map<string, DOMRect>();
      now.querySelectorAll<HTMLElement>('[data-seat]').forEach((e) => seats.set(e.dataset.seat!, e.getBoundingClientRect()));
      const mine: Left = { copy: now.cloneNode(true) as HTMLElement, box: now.getBoundingClientRect(), view, depth, seats, at: performance.now() };
      left = mine;
      // With no view after it the map is what it goes back to.
      queueMicrotask(() => {
        if (left !== mine) return;
        left = null;
        const at = map();
        if (stage.isConnected) shrink(stage, mine, at);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
}
