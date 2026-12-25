// The shape a drawing is set out for, picked in a few coarse steps from the window's own shape, the room of a side panel
// counted in. So a drawing is the same one with a panel open or shut, after a reload, and when a pin brings it back.
import { useRef } from 'react';

const SHAPES = [0.8, 1.05, 1.4, 1.85, 2.35, 3];

/** The step nearest a stage of this size, with what stands over its edges taken off. */
function shapeOf(size: { w: number; h: number }): number {
  const aspect = Math.max(80, size.w - 56) / Math.max(80, size.h - 220);
  return SHAPES.reduce((a, b) => (Math.abs(Math.log(b / aspect)) < Math.abs(Math.log(a / aspect)) ? b : a));
}

/** The shape for this window, held until the window changes by more than a little. `beside` is the width of the panel that stands beside the stage. */
export function useShape(size: { w: number; h: number }, beside: number, measured: boolean): number {
  const held = useRef({ window: 0, shape: 0 });
  const whole = { w: size.w + beside, h: size.h };
  if (!measured) return shapeOf(whole);
  const ratio = whole.w / whole.h;
  if (Math.abs(Math.log(ratio / (held.current.window || 1))) > 0.12) held.current = { window: ratio, shape: shapeOf(whole) };
  return held.current.shape;
}
