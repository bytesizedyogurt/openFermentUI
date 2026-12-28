// A mark for what is too small to see at this magnification: a ring round the place, a leader and the words.
import { INK, PAPER, SOFT, VIOLET, wide } from '../inward/ink';

export function Mark({ x, y, to, first, second, asked, r = 11, w }: { x: number; y: number; to: [number, number]; first: string; second?: string; asked?: boolean; r?: number; w: number }) {
  const c = asked ? VIOLET : INK;
  const [tx, ty] = to;
  const long = Math.max(wide(first, 13, false, 600), second ? wide(second, 12) : 0);
  // The words are based on the side of their leader that has room.
  const left = tx + long + 14 > w - 12;
  const n = Math.hypot(tx - x, ty - y) || 1;
  const box = { x: Math.max(4, Math.min(left ? tx - long - 12 : tx, w - long - 18)), y: ty - (second ? 17 : 10), w: long + 14, h: second ? 37 : 22 };
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="none" stroke={c} strokeWidth={1.8} />
      <path d={`M${x + ((tx - x) / n) * r} ${y + ((ty - y) / n) * r}L${tx} ${ty}`} stroke={c} strokeWidth={1.2} fill="none" />
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={5} fill={PAPER} stroke={c} strokeOpacity={0.5} />
      <text x={box.x + 7} y={box.y + 15.5} fontSize={13} fontWeight={600} fill={c}>
        {first}
      </text>
      {second && (
        <text x={box.x + 7} y={box.y + 31} fontSize={12} fill={SOFT}>
          {second}
        </text>
      )}
    </g>
  );
}

/** How large a length is on this glass, for one too small to see. */
export const onGlass = (px: number): string => (px < 0.001 ? 'under a thousandth of a pixel on this glass' : px < 0.95 ? `${Number(px.toPrecision(1))} of a pixel on this glass` : `${Math.round(px)} ${Math.round(px) === 1 ? 'pixel' : 'pixels'} on this glass`);
