// What a thing takes up on the drawing with its words round it, for a camera that has to keep it in sight.
import { targetOf } from '@/lib/sheet';
import { textScale } from './camera';
import type { Units } from './format';
import { longestRun, type Box } from './layout';
import type { LensView } from './lens';
import { sayLoop } from './loopSays';
import type { Marks } from './marks';
import { handScale, namesShow, overUnit, setOver, unitWords } from './place';
import { nodeFor, pipeFor, type Plan } from './plan';

/** The room a reading takes over a unit, kept whether or not one stands there now: a trace puts one over it. */
const OVER = 31;

const around = (boxes: Box[]): Box => {
  const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};

/** What each of the refs takes up at camera scale k: a unit with its tag, its name and what stands over it, a loop's own
 *  value with the end of the line it is led from, the middle of a stream's pipe, or a closed area. One that is not drawn
 *  has no box. */
export function extentsOf(plan: Plan, view: LensView, marks: Marks, areas: Map<string, string>, units: Units, refs: (string | null)[], k: number): Box[] {
  const s = plan.loop ? Math.min(textScale(k), plan.words) : handScale(textScale(k), plan.words);
  const said = plan.loop ? sayLoop(plan, view, marks, s, { sel: targetOf(refs.find((r) => r) ?? null), trace: null, change: null, areas, units }) : null;
  return refs.flatMap((ref): Box[] => {
    const at = targetOf(ref);
    const node = at ? nodeFor(plan, at, areas) : undefined;
    if (node?.kind === 'unit') {
      const on = said?.units.get(node.id);
      const own = unitWords(node, s, namesShow(Math.min(textScale(k), plan.words), k > 0.5));
      const over = on ? on.card : overUnit(node, view, marks, null, s);
      const set = on ? on.set : setOver(node, marks, over, s);
      return [around([{ ...node.body, y: node.body.y - OVER * s, h: node.body.h + OVER * s }, (on ?? own).tag, ...[(on ?? own).name, over, set].flatMap((x) => (x ? [x.box] : []))])];
    }
    if (node) return [node.box];
    const pipe = at ? pipeFor(plan, at) : undefined;
    if (!pipe) return said?.words.flatMap((w) => (w.ref === ref ? [w.box] : [])) ?? [];
    const { a, b } = longestRun(pipe.points);
    return [{ x: (a.x + b.x) / 2 - 20, y: (a.y + b.y) / 2 - 20, w: 40, h: 40 }];
  });
}

/** The pipes of these streams, run by run. */
export const runsOf = (plan: Plan, refs: string[]): Box[] =>
  refs.flatMap((r) => pipeFor(plan, r)?.points.flatMap((b, i, all) => (i ? [{ x: Math.min(all[i - 1].x, b.x), y: Math.min(all[i - 1].y, b.y), w: Math.abs(all[i - 1].x - b.x), h: Math.abs(all[i - 1].y - b.y) }] : [])) ?? []);
