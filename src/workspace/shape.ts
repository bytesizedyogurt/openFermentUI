// The shape a drawing is set out for, picked in a few steps from the window's own shape. So a drawing is the same one
// with a panel open or shut, after a reload, and when a pin brings it back.
//
// Every drawing is read whole beside its panel, so it always leaves the panel's room, open or shut.
import { useRef } from 'react';

const WINDOWS = [0.8, 1.05, 1.4, 1.85, 2.35, 3];
const PLANTS = [0.8, 1, 1.2, 1.4, 1.6, 1.85, 2.1, 2.4, 3];
const LOOPS = [0.8, 1, 1.2, 1.45, 1.7, 2, 2.4, 2.9];

/** Widths over heights: of the whole window, which says how many areas stand in a row, and of the room beside the panel for a plant or an area and for a loop. */
export interface Shapes {
  wide: number;
  plant: number;
  loop: number;
}

const nearest = (of: number[], aspect: number) => of.reduce((a, b) => (Math.abs(Math.log(b / aspect)) < Math.abs(Math.log(a / aspect)) ? b : a));

/** The steps nearest a stage of this size, with what stands over its edges taken off. `panel` is the side panel's own width. */
const shapesOf = (size: { w: number; h: number }, panel: number): Shapes => ({
  wide: nearest(WINDOWS, Math.max(80, size.w - 56) / Math.max(80, size.h - 220)),
  plant: nearest(PLANTS, Math.max(320, size.w - panel - 48) / Math.max(80, size.h - 220)),
  loop: nearest(LOOPS, Math.max(320, size.w - panel - 48) / Math.max(80, size.h - 240)),
});

/** The shapes for this window, held until the window changes by more than a little. `beside` is the width of the panel that stands beside the stage now. */
export function useShape(size: { w: number; h: number }, beside: number, panel: number, measured: boolean): Shapes {
  const held = useRef<{ window: number; shape: Shapes }>({ window: 0, shape: { wide: 0, plant: 0, loop: 0 } });
  const whole = { w: size.w + beside, h: size.h };
  if (!measured) return shapesOf(whole, panel);
  const ratio = whole.w / whole.h;
  if (Math.abs(Math.log(ratio / (held.current.window || 1))) > 0.12) held.current = { window: ratio, shape: shapesOf(whole, panel) };
  return held.current.shape;
}
