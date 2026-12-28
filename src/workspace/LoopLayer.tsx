// What a utility loop's drawing holds alongside its units and its lines: its load, what each header carries, and what
// the drawing depends on. Every reading here is a value that can be traced; loopSays.ts says which stand and where.
import { memo } from 'react';
import { cx } from '@/components/ui';
import { PinMark } from './Drawing';
import type { LoopWord } from './loopSays';
import type { LoopScene } from './plan';

/** The supplier's place when the file names none. */
export function NoSupplier({ scene, s }: { scene: LoopScene; s: number }) {
  const b = scene.source;
  if (!b) return null;
  return (
    <g className="of-unit-name">
      <rect className="of-apart" x={b.x} y={b.y} width={b.w} height={b.h} rx={10} strokeWidth={1.4 * s} strokeDasharray={`${5 * s} ${5 * s}`} />
      <text x={b.x + b.w / 2} y={b.y + b.h / 2 - 3 * s} fontSize={12 * s} textAnchor="middle">
        The file names
      </text>
      <text x={b.x + b.w / 2} y={b.y + b.h / 2 + 11 * s} fontSize={12 * s} textAnchor="middle">
        no supplier
      </text>
    </g>
  );
}

export const LoopWords = memo(function LoopWords({ word, s, ink, on, hover, dim, pinned }: { word: LoopWord; s: number; /** The colour of the line it stands by. */ ink?: string; on: boolean; hover: boolean; dim: boolean; pinned: boolean }) {
  const { box, lines, ref } = word;
  return (
    <g className={cx('of-loop-word', on && 'of-on', hover && 'of-over', dim && 'of-dim')} {...(ref ? { 'data-pick': ref, 'data-word': '', 'data-testid': 'sheet-loop-value', 'data-ref': ref } : { pointerEvents: 'none' })}>
      <rect className="of-loop-box" x={box.x - 5 * s} y={box.y - 3 * s} width={box.w + 10 * s} height={box.h + 5 * s} rx={5 * s} />
      <text textAnchor={word.anchor} fontSize={12 * s}>
        {lines.map((l) => (
          <tspan key={l.y} className={l.strong ? 'of-loop-value' : undefined} x={word.x} y={l.y} fontSize={l.size * s} style={l.strong && ink ? { fill: ink } : undefined}>
            {l.spans.map((p, i) => (
              <tspan key={i} className={p.as && `of-${p.as}`}>
                {p.text}
              </tspan>
            ))}
          </tspan>
        ))}
      </text>
      {pinned && (
        <g pointerEvents="none">
          <PinMark x={box.x - 12 * s} y={box.y + 9 * s} s={s} />
        </g>
      )}
    </g>
  );
});
