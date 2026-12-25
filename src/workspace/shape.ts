// The shape a drawing is set out for. The stage's own shape picks it in a few coarse steps, and a drawing keeps the one
// it was first seen in: a panel that opens beside it, or a window a little wider, moves nothing.
import { useRef } from 'react';

const SHAPES = [0.8, 1.05, 1.4, 1.85, 2.35, 3];

/** The step nearest a stage of this size, with what stands over its edges taken off. */
function shapeOf(size: { w: number; h: number }): number {
  const aspect = Math.max(80, size.w - 56) / Math.max(80, size.h - 220);
  return SHAPES.reduce((a, b) => (Math.abs(Math.log(b / aspect)) < Math.abs(Math.log(a / aspect)) ? b : a));
}

/** A drawing's shape, held by its key until the window itself changes shape. `beside` is the width of the panel that stands beside the stage. */
export function useShape(key: string, size: { w: number; h: number }, beside: number, measured: boolean): number {
  const held = useRef({ window: 0, of: new Map<string, number>() });
  const now = shapeOf(size);
  if (!measured) return now;
  const whole = (size.w + beside) / size.h;
  if (Math.abs(Math.log(whole / (held.current.window || 1))) > 0.12) held.current = { window: whole, of: new Map() };
  const kept = held.current.of.get(key);
  if (kept !== undefined) return kept;
  held.current.of.set(key, now);
  return now;
}
