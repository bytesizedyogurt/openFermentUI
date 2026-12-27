// Marks that run along the model's streams the way each stream goes, at three speeds. One canvas over the sheet. It rests
// while a hand moves the sheet, while a view opens, in a hidden tab and for a person who asked for less motion, and it stops
// for the session where a machine is too slow for it.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { still } from '@/lib/motion';
import { streamValue } from '@/lib/sheet';
import { pathOf } from '@/workspace/layout';
import type { LensView } from '@/workspace/lens';
import { drawnWidth } from '@/workspace/place';
import type { PlanPipe } from '@/workspace/plan';
import { usePair } from '../passage';

/** Pixels of the glass a second, for the slowest third of the streams, the middle and the fastest. */
const SPEEDS = [18, 36, 66];
const MOST = 40;
const DASH = [7, 15];
/** How long the sheet is still before the marks run, in ms. */
const RESTS = 180;
/** Frames longer than this, on average over half a second, stop it. */
const SLOW = 22;
const SPAN = 500;
let yielded = false;

const massOf = (p: PlanPipe): number | null => {
  const all = p.streams.map((s) => streamValue(s, 'massFlow')?.value).filter((n): n is number => n !== null);
  return all.length ? all.reduce((a, b) => a + b, 0) : null;
};
const lengthOf = (p: PlanPipe) => p.points.slice(1).reduce((n, q, i) => n + Math.hypot(q.x - p.points[i].x, q.y - p.points[i].y), 0);
interface Run {
  path: Path2D;
  width: number;
  speed: number;
}

type State = 'runs' | 'still' | 'yielded';
/** How the marks stand now: running, still by a person's wish, or stopped by a slow machine. */
export function useFlow(): [State, () => void] {
  const [state, setState] = useState<State>(() => (yielded ? 'yielded' : still() ? 'still' : 'runs'));
  useEffect(() => {
    // A person's wish for less motion may come while the marks run.
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hear = () => setState(yielded ? 'yielded' : still() ? 'still' : 'runs');
    q.addEventListener('change', hear);
    return () => q.removeEventListener('change', hear);
  }, []);
  const stop = useCallback(() => {
    yielded = true;
    setState('yielded');
  }, []);
  return [state, stop];
}
/** The streams that carry marks: all with a mass in the record, or the main route alone. */
export const carries = (pipes: PlanPipe[], all: boolean) =>
  pipes.flatMap((p) => ((m) => (p.points.length > 1 && !p.line && (all || p.main) && m ? [{ p, m }] : []))(massOf(p)));

export function Flow({ pipes, view, s, cam, size, onSlow, onRuns }: { pipes: { p: PlanPipe; m: number }[]; view: LensView; s: number; cam: RefObject<{ x: number; y: number; k: number }>; size: { w: number; h: number }; onSlow: () => void; /** Hears how many streams carry marks. */ onRuns: (n: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    Object.assign(el, { width: Math.round(size.w * dpr), height: Math.round(size.h * dpr) });
    const ink = `rgb(${getComputedStyle(el).getPropertyValue('--sheet').trim()})`;
    let runs: Run[] = [];
    let was = { x: NaN, y: NaN, k: NaN };
    let moved = performance.now();
    /** The streams on the glass, the largest first, each at the speed of its third. */
    const choose = () => {
      const c = cam.current!;
      const seen = pipes.filter(({ p }) => {
        // A stub at the edge of the sheet has its arrow and no room for a mark.
        if (lengthOf(p) * c.k < 40) return false;
        const [x, y] = [p.points.map((q) => q.x * c.k + c.x), p.points.map((q) => q.y * c.k + c.y)];
        return Math.max(...x) > 0 && Math.min(...x) < size.w && Math.max(...y) > 0 && Math.min(...y) < size.h;
      });
      const by = seen.sort((a, b) => b.m - a.m).slice(0, MOST);
      runs = by.map(({ p }, i) => ({ path: new Path2D(pathOf(p.points, 9)), width: Math.max(1.5 / c.k, drawnWidth(view.look(p).width, s) * 0.5), speed: SPEEDS[2 - Math.floor((i * 3) / by.length)] }));
      el.dataset.streams = String(runs.length);
      onRuns(runs.length);
    };
    const paint = (t: number) => {
      const c = cam.current!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, el.width, el.height);
      g.setTransform(dpr * c.k, 0, 0, dpr * c.k, dpr * c.x, dpr * c.y);
      g.strokeStyle = ink;
      g.setLineDash(DASH.map((d) => d / c.k));
      for (const r of runs) {
        g.lineWidth = r.width;
        g.lineDashOffset = -((t / 1000) * r.speed) / c.k;
        g.stroke(r.path);
      }
    };
    let id = 0;
    let last = 0;
    let slow = { ms: 0, n: 0 };
    /** The first span after a rest is the sheet settling. */
    let fresh = true;
    let showing = false;
    const rest = (on: boolean) => {
      if (showing === !on) return;
      showing = !on;
      el.dataset.rests = String(on);
      slow = { ms: 0, n: 0 };
      fresh = true;
      if (on) g.clearRect(0, 0, el.width, el.height);
    };
    el.dataset.rests = 'true';
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      const c = cam.current!;
      if (c.x !== was.x || c.y !== was.y || c.k !== was.k) {
        was = { ...c };
        moved = now;
      }
      if (now - moved < RESTS || usePair.getState().pair || document.hidden) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        rest(true);
        last = 0;
        return;
      }
      if (!showing) {
        choose();
        rest(false);
      }
      if (last) {
        slow = { ms: slow.ms + now - last, n: slow.n + 1 };
        if (slow.ms > SPAN) {
          if (!fresh && slow.ms / slow.n > SLOW) {
            cancelAnimationFrame(id);
            return onSlow();
          }
          slow = { ms: 0, n: 0 };
          fresh = false;
        }
      }
      last = now;
      paint(now);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [pipes, view, s, cam, size, onSlow, onRuns]);
  return <canvas ref={canvas} className="st-flow" aria-hidden="true" data-testid="flow" />;
}
/** The arrowheads along a pipe where nothing runs: one every so many pixels of the glass. */
export function heads(p: PlanPipe, every: number): { x: number; y: number; turn: number }[] {
  const out: { x: number; y: number; turn: number }[] = [];
  let left = every / 2;
  for (let i = 1; i < p.points.length; i++) {
    const [a, b] = [p.points[i - 1], p.points[i]];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    for (; left < long - 6; left += every) out.push({ x: a.x + ((b.x - a.x) * left) / long, y: a.y + ((b.y - a.y) * left) / long, turn: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI });
    left = Math.max(left - long, every * 0.2);
  }
  return out;
}
