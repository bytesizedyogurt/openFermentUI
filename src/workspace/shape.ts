// The shape a drawing is set out for, picked in a few coarse steps from the window's own shape, the room of a side panel
// counted in. So a drawing is the same one with a panel open or shut, after a reload, and when a pin brings it back.
//
// A loop is a smaller drawing that is read whole beside its panel, so it has finer steps and always leaves the panel's
// room, open or shut.
import { useRef } from 'react';

const SHAPES = [0.8, 1.05, 1.4, 1.85, 2.35, 3];
const LOOPS = [0.8, 1, 1.2, 1.45, 1.7, 2, 2.4, 2.9];

export interface Shapes {
  plant: number;
  loop: number;
}

const nearest = (of: number[], aspect: number) => of.reduce((a, b) => (Math.abs(Math.log(b / aspect)) < Math.abs(Math.log(a / aspect)) ? b : a));

/** The steps nearest a stage of this size, with what stands over its edges taken off. `panel` is the side panel's own width. */
const shapesOf = (size: { w: number; h: number }, panel: number): Shapes => ({
  plant: nearest(SHAPES, Math.max(80, size.w - 56) / Math.max(80, size.h - 220)),
  loop: nearest(LOOPS, Math.max(320, size.w - panel - 48) / Math.max(80, size.h - 240)),
});

/** The shapes for this window, held until the window changes by more than a little. `beside` is the width of the panel that stands beside the stage now. */
export function useShape(size: { w: number; h: number }, beside: number, panel: number, measured: boolean): Shapes {
  const held = useRef<{ window: number; shape: Shapes }>({ window: 0, shape: { plant: 0, loop: 0 } });
  const whole = { w: size.w + beside, h: size.h };
  if (!measured) return shapesOf(whole, panel);
  const ratio = whole.w / whole.h;
  if (Math.abs(Math.log(ratio / (held.current.window || 1))) > 0.12) held.current = { window: ratio, shape: shapesOf(whole, panel) };
  return held.current.shape;
}
