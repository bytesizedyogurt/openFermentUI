// Where the window stands on a drawing larger than it; dragging moves it.
import type { PointerEvent as RPointerEvent } from 'react';
import type { Insets } from './camera';
import { pathOf } from './layout';
import type { Plan } from './plan';
import type { Camera } from './state';

export function OverviewMap({ plan, cam, size, free, onMove, onStart }: { plan: Plan; cam: Camera; size: { w: number; h: number }; free: Insets; onMove: (c: Camera) => void; onStart: () => void }) {
  const k = Math.min(168 / plan.w, 96 / plan.h);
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
