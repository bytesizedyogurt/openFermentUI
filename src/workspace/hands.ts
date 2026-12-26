// What a hand means by what it does: which key was pressed, whether it is typing, which way two fingers slide, and
// whether a press is the second half of the one before it.
import { useRef, type PointerEvent as RPointerEvent, type MouseEvent as RMouseEvent } from 'react';

/** The key a person means. Caps Lock changes the letter a key writes and leaves the key where it is. */
export const keyOf = (e: Pick<KeyboardEvent, 'key' | 'shiftKey'>) => (e.key.length === 1 && !e.shiftKey ? e.key.toLowerCase() : e.key);

/** A key held down goes on zooming and moving; anything else it does once. */
export const goesOn = (key: string) => /^([+=-]|Arrow.+)$/.test(key);

/** Whether a key pressed here writes into a field. A box to tick takes no letters. */
export const takesText = (el: EventTarget | null): el is HTMLElement =>
  el instanceof Element && (el.matches('textarea, select, input:not([type=checkbox], [type=radio], [type=button])') || (el as HTMLElement).isContentEditable);

/** Two fingers sliding over a trackpad: how far they have gone, and what that does. */
export interface Slide {
  at: number;
  x: number;
  y: number;
  way: 'pan' | 'zoom';
}
/** Turns further apart than this are two slides. */
const PAUSE_MS = 200;
/** How far a slide goes, in px, before its way is settled. */
const SETTLES_PX = 24;
/** The slide this turn belongs to. It pans or zooms by the way it set out, and keeps to that until the fingers rest. */
export function slideOn(was: Slide | null, dx: number, dy: number, at: number): Slide {
  const on = was && at - was.at < PAUSE_MS ? was : null;
  const [x, y] = [(on?.x ?? 0) + dx, (on?.y ?? 0) + dy];
  return { at, x, y, way: on && Math.hypot(on.x, on.y) >= SETTLES_PX ? on.way : Math.abs(x) > Math.abs(y) ? 'pan' : 'zoom' };
}

/** Two presses this close in time and place are one double press, as a desktop counts them; a finger comes down less exactly. */
const DOUBLE_MS = 500;
const DOUBLE_PX = { mouse: 3, touch: 20 };
export interface Press {
  t: number;
  x: number;
  y: number;
}
export const isDouble = (one: Press, two: Press, touch = false) => two.t - one.t < DOUBLE_MS && Math.hypot(two.x - one.x, two.y - one.y) <= DOUBLE_PX[touch ? 'touch' : 'mouse'];

const controlOf = (el: EventTarget) => (el as Element).closest?.('button, a, input, summary, [role=button]') ?? null;
const nameOf = (el: Element | null) => el && (el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.textContent);

/**
 * A control that its own press takes away leaves something else under the pointer: the lens bar under "Close the side
 * panel", the drawing under the stream table's Close. The second half of a double press belongs to the control that has
 * gone, so it presses nothing. These go on the element that holds both.
 */
export function useWholePress() {
  const last = useRef<(Press & { el: Element }) | null>(null);
  const spent = useRef(false);
  const stop = (e: RPointerEvent | RMouseEvent) => {
    if (!spent.current) return false;
    e.stopPropagation();
    e.preventDefault();
    return true;
  };
  return {
    onPointerDownCapture: (e: RPointerEvent) => {
      const now = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      const one = last.current;
      spent.current = !!one && !one.el.isConnected && isDouble(one, now, e.pointerType === 'touch') && nameOf(controlOf(e.target)) !== nameOf(one.el);
      if (stop(e)) last.current = { ...one!, ...now };
    },
    onClickCapture: (e: RMouseEvent) => {
      // A key presses a control with no pointer over it.
      if (!e.detail || stop(e)) return;
      const el = controlOf(e.target);
      last.current = el && { el, t: e.timeStamp, x: e.clientX, y: e.clientY };
    },
    onDoubleClickCapture: (e: RMouseEvent) => void stop(e),
  };
}
