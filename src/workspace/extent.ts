// What a thing takes up on the drawing with its words round it, for a camera that has to keep it in sight.
import { targetOf } from '@/lib/sheet';
import { textScale, wordsKeep } from './camera';
import type { Units } from './format';
import { longestRun, type Box } from './layout';
import type { LensView } from './lens';
import { sayLoop } from './loopSays';
import type { Marks } from './marks';
import { overUnit, setOver, unitWords } from './place';
import { nodeFor, pipeFor, type Plan } from './plan';

/** The room a reading takes over a unit, kept whether or not one stands there now: a trace puts one over it. */
const OVER = 31;

const around = (boxes: Box[]): Box | null => {
  if (!boxes.length) return null;
  const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};

/** What the refs take up together at camera scale k: a unit with its tag, its name and what stands over it, a loop's own
 *  value with the end of the line it is led from, the middle of a stream's pipe, or a closed area. Null when none of
 *  them is drawn. */
export function extentOf(plan: Plan, view: LensView, marks: Marks, areas: Map<string, string>, units: Units, refs: (string | null)[], k: number): Box | null {
  const s = Math.min(textScale(k, wordsKeep(plan)), plan.words);
  const said = plan.loop ? sayLoop(plan, view, marks, s, { sel: targetOf(refs.find((r) => r) ?? null), trace: null, change: null, areas, units }) : null;
  return around(
    refs.flatMap((ref): Box[] => {
      const at = targetOf(ref);
      const node = at ? nodeFor(plan, at, areas) : undefined;
      if (node?.kind === 'unit') {
        const on = said?.units.get(node.id);
        const own = unitWords(node, s, k > 0.5);
        const over = on ? on.card : overUnit(node, view, marks, null, s);
        const set = on ? on.set : setOver(node, marks, over, s);
        return [{ ...node.body, y: node.body.y - OVER * s, h: node.body.h + OVER * s }, (on ?? own).tag, ...[(on ?? own).name, over, set].flatMap((x) => (x ? [x.box] : []))];
      }
      if (node) return [node.box];
      const pipe = at ? pipeFor(plan, at) : undefined;
      if (!pipe) return said?.words.flatMap((w) => (w.ref === ref ? [w.box] : [])) ?? [];
      const { a, b } = longestRun(pipe.points);
      return [{ x: (a.x + b.x) / 2 - 20, y: (a.y + b.y) / 2 - 20, w: 40, h: 40 }];
    }),
  );
}
