// A pointer and fingers on a view with a camera of its own: a drag moves it, two fingers magnify it, a press presses. The
// frame round the view (SiteStage.tsx) hears the pinch, so an end is pushed through the same way as with a wheel. A drag let
// go in motion coasts and slows, until a hand touches the view again.
import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { begins, Fingers } from '@/lib/gesture';
import { coasted, frames, Speed, STANDS, still } from '@/lib/motion';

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
  const speed = useRef(new Speed());
  const coast = useRef<(() => void) | null>(null);
  const moves = useRef(pan);
  moves.current = pan;
  const halt = () => {
    coast.current?.();
    coast.current = null;
  };
  useEffect(() => {
    const el = box.current;
    el?.addEventListener('wheel', halt, { passive: true });
    // A press anywhere, on a stop beside the drawing or with a key, is the hand's next word.
    const kinds = ['pointerdown', 'keydown'] as const;
    kinds.forEach((k) => window.addEventListener(k, halt, { capture: true, passive: true }));
    return () => {
      kinds.forEach((k) => window.removeEventListener(k, halt, { capture: true }));
      el?.removeEventListener('wheel', halt);
      halt();
    };
  }, [box]);
  const letGo = () => {
    const v = speed.current.read(performance.now());
    if (still() || Math.hypot(v.x, v.y) < 0.12) return;
    let was = { x: 0, y: 0 };
    coast.current = frames((ms) => {
      const [x, y] = [coasted(v.x, ms), coasted(v.y, ms)];
      moves.current(x.gone - was.x, y.gone - was.y);
      was = { x: x.gone, y: y.gone };
      return Math.hypot(x.v, y.v) > STANDS;
    });
  };
  const tell = (d: Pinched | null) => box.current?.dispatchEvent(new CustomEvent(PINCH, { bubbles: true, detail: d }));
  const up = (e: PointerEvent, whole: boolean) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.lift(e.pointerId);
    if (fingers.current.count) return;
    const d = drag.current;
    drag.current = null;
    tell(null);
    if (whole && d?.far) letGo();
    if (whole && d && !d.far) press?.(e.target as Element, { x: e.clientX, y: e.clientY });
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button) return;
      halt();
      speed.current.clear();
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
      if (m.by === 1) speed.current.add(performance.now(), m.to.x - m.from.x, m.to.y - m.from.y);
      else speed.current.clear();
      if (m.by !== 1) tell({ ...m.to, by: m.by });
    },
    onPointerUp: (e: PointerEvent) => up(e, true),
    onPointerCancel: (e: PointerEvent) => up(e, false),
  };
}
