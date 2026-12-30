// The hand that selects several units: the loop a pointer drew, and what is inside it. A drag that never turned, corner to
// corner, reads as the box between its ends.
import type { Box, Pt } from './layout';

const area = (loop: Pt[]) => Math.abs(loop.reduce((sum, p, i) => sum + p.x * loop[(i + 1) % loop.length].y - loop[(i + 1) % loop.length].x * p.y, 0)) / 2;

/** The loop a pointer's path closes, or the box from its start to its end where the path is close to a straight line. */
export function loopFrom(path: Pt[]): Pt[] {
  const xs = path.map((p) => p.x);
  const ys = path.map((p) => p.y);
  const round = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  if (path.length > 3 && area(path) > round * 0.16) return path;
  const [a, b] = [path[0], path[path.length - 1]];
  return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
}

const inside = (p: Pt, loop: Pt[]) =>
  loop.reduce((on, a, i) => {
    const b = loop[(i + 1) % loop.length];
    return a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !on : on;
  }, false);

/** A thing is caught by its middle, or by a third of it. */
export function caught(b: Box, loop: Pt[]): boolean {
  if (inside({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, loop)) return true;
  const steps = [0.1, 0.5, 0.9];
  return steps.flatMap((fx) => steps.map((fy) => ({ x: b.x + b.w * fx, y: b.y + b.h * fy }))).filter((p) => inside(p, loop)).length >= 3;
}
