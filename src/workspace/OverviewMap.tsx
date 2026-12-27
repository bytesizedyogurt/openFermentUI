// Where the window stands on a drawing larger than it; dragging moves it.
import type { PointerEvent as RPointerEvent } from 'react';
import type { Insets } from './camera';
import { pathOf, type Box } from './layout';
import type { Plan } from './plan';
import type { Camera } from './state';

/** The map stands only where the drawing keeps this much height; over a strip it would hide what is drawn. */
const ROOM = 400;
/** What its edge and its padding add to the drawing in it (`.of-map`). */
const RIM = 16;
const scaleOf = (plan: Plan) => Math.min(168 / plan.w, 96 / plan.h);

/** Where the map stands on the glass under a camera; null while the drawing is wholly in sight or leaves no room for one. */
export function mapBox(plan: Plan, cam: Camera, size: { w: number; h: number }, free: Insets): Box | null {
  const off = cam.x < -8 || cam.y < -8 || plan.w * cam.k + cam.x > size.w - free.right + 8 || plan.h * cam.k + cam.y > size.h + 8;
  if (!off || size.h - free.top - free.bottom <= ROOM) return null;
  const [w, h] = [plan.w * scaleOf(plan) + RIM, plan.h * scaleOf(plan) + RIM];
  return { x: free.left + 16, y: size.h - free.bottom + 4 - h, w, h };
}

export function OverviewMap({ plan, cam, size, free, onMove, onStart }: { plan: Plan; cam: Camera; size: { w: number; h: number }; free: Insets; onMove: (c: Camera) => void; onStart: () => void }) {
  const k = scaleOf(plan);
  const box = { x: -cam.x / cam.k, y: -cam.y / cam.k, w: (size.w - free.right) / cam.k, h: size.h / cam.k };
  const go = (e: RPointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
    onMove({ ...cam, x: size.w / 2 - x * cam.k, y: size.h / 2 - y * cam.k });
  };
  return (
    <div className="of-map" style={{ left: free.left + 16, bottom: free.bottom - 4 }} data-testid="sheet-map">
      <svg
        width={plan.w * k}
        height={plan.h * k}
        role="img"
        aria-label="Overview map: the part of the drawing in view"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onStart();
          go(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && go(e)}
      >
        {plan.pipes.filter((p) => p.main).map((p) => (
          <path key={p.id} d={pathOf(p.points.map((q) => ({ x: q.x * k, y: q.y * k })), 2)} fill="none" stroke="rgb(var(--pipe))" strokeWidth={1} />
        ))}
        {plan.nodes.filter((n) => n.kind === 'unit' || n.kind === 'area').map((n) => (
          <rect key={n.id} x={n.body.x * k} y={n.body.y * k} width={n.body.w * k} height={n.body.h * k} className="of-map-node" />
        ))}
        <rect x={box.x * k} y={box.y * k} width={box.w * k} height={box.h * k} className="of-map-view" />
      </svg>
    </div>
  );
}
