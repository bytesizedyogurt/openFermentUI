// A pointer and fingers on a view with a camera of its own: a drag moves it, two fingers magnify it, a press presses. The
// frame round the view (SiteStage.tsx) hears the pinch, so an end is pushed through the same way as with a wheel.
import { useRef, type PointerEvent, type RefObject } from 'react';
import { begins, Fingers } from '@/lib/gesture';

export const PINCH = 'st-pinch';
/** A view whose way in has changed by itself says so. */
export const LOOK = 'st-look';
export interface Pinched {
  x: number;
  y: number;
  by: number;
}
type P = { x: number; y: number };

export function useFingers(box: RefObject<HTMLElement>, pan: (dx: number, dy: number) => void, press?: (on: Element, at: P) => void) {
  const fingers = useRef(new Fingers());
  const drag = useRef<{ x: number; y: number; far: boolean } | null>(null);
  const tell = (d: Pinched | null) => box.current?.dispatchEvent(new CustomEvent(PINCH, { bubbles: true, detail: d }));
  const up = (e: PointerEvent, whole: boolean) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.lift(e.pointerId);
    if (fingers.current.count) return;
    const d = drag.current;
    drag.current = null;
    tell(null);
    if (whole && d && !d.far) press?.(e.target as Element, { x: e.clientX, y: e.clientY });
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button) return;
      fingers.current.press(e.pointerId, { x: e.clientX, y: e.clientY });
      begins();
      if (fingers.current.count === 1) drag.current = { x: e.clientX, y: e.clientY, far: false };
      else if (drag.current) drag.current.far = true;
    },
    onPointerMove: (e: PointerEvent) => {
      const d = drag.current;
      if (!d || !fingers.current.has(e.pointerId)) return;
      const p = { x: e.clientX, y: e.clientY };
      if (!d.far && Math.hypot(p.x - d.x, p.y - d.y) < (e.pointerType === 'touch' ? 9 : 4)) return;
      if (!d.far) {
        d.far = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      const m = fingers.current.move(e.pointerId, p);
      if (!m) return;
      pan(m.to.x - m.from.x, m.to.y - m.from.y);
      if (m.by !== 1) tell({ ...m.to, by: m.by });
    },
    onPointerUp: (e: PointerEvent) => up(e, true),
    onPointerCancel: (e: PointerEvent) => up(e, false),
  };
}
