// What a utility loop's drawing holds beside its units and its lines: the dots where branches meet the headers, what
// each header carries, the load, and the flow each branch takes. Every one of them is a value that can be traced.
import { memo } from 'react';
import { cx } from '@/components/ui';
import type { Badge } from './lens';
import { sideColour } from './loopLens';
import { Chip, PinMark } from './Drawing';
import { chipWidth, type LoopWord } from './place';
import type { LoopScene } from './plan';
import { MONO } from './text';

export function Joins({ scene, s, dim }: { scene: LoopScene; s: number; dim: boolean }) {
  return (
    <g className={cx(dim && 'of-dim')} pointerEvents="none">
      {scene.joins.map((j, i) => (
        <circle key={i} cx={j.at.x} cy={j.at.y} r={6.5 * Math.sqrt(s)} fill={sideColour(scene.loop, j.side)} />
      ))}
    </g>
  );
}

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

export const LoopWords = memo(function LoopWords({ word, s, on, hover, dim, diff, pinned, quiet }: { word: LoopWord; s: number; on: boolean; hover: boolean; dim: boolean; diff?: Badge; pinned: boolean; /** Its lens reads something else. */ quiet: boolean }) {
  const { at, box, lines, kind } = word;
  const [first, ...rest] = lines;
  const mark = <g pointerEvents="none">{pinned && <PinMark x={box.x - 14 * s} y={box.y + 9 * s} s={s} />}</g>;
  // The difference between two runs stands under a branch's flow, and at the right of any other reading.
  const after = kind === 'load' ? box.x + box.w : kind === 'flow' ? 0 : lines.length > 1 ? at.x + lines[1].length * MONO * s : box.x + box.w;
  const beside = kind === 'load' ? at.y + 7 * s : lines.length > 1 ? at.y + 2 * s : at.y - 14 * s;
  const chip = diff && (kind === 'flow' ? <Chip x={box.x + box.w / 2} y={box.y + box.h + 2 * s} s={s * 0.92} badge={diff} kind="of-badge-diff" /> : <Chip x={after + (8 + chipWidth(diff) / 2) * s} y={beside} s={s * 0.92} badge={diff} kind="of-badge-diff" />);
  return (
    <g className={cx('of-loop-word', `of-loop-${kind}`, on && 'of-on', hover && 'of-over', dim && 'of-dim')} data-pick={word.ref} data-word="" data-testid="sheet-loop-value" data-ref={word.ref}>
      <rect className="of-loop-box" x={box.x - 5 * s} y={box.y - 3 * s} width={box.w + 9 * s} height={box.h + 4 * s} rx={5 * s} />
      {word.leader && <path className="of-loop-leader" d={word.leader.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')} strokeWidth={1.3 * s} />}
      {kind === 'load' ? (
        <>
          <text className="of-caps" x={at.x} y={at.y} fontSize={10.5 * s}>
            {first}
          </text>
          <text className="of-loop-value" x={at.x} y={at.y + 23 * s} fontSize={23 * s}>
            {rest[0]}
          </text>
        </>
      ) : kind === 'header' && word.anchor === 'middle' ? (
        <text className="of-loop-line" x={at.x} y={at.y} fontSize={13 * s} textAnchor="middle" style={{ fill: word.colour }}>
          {first}
        </text>
      ) : (
        <text x={at.x} y={at.y} fontSize={(kind === 'flow' ? 12.5 : 13) * s} textAnchor={word.anchor}>
          <tspan className={kind === 'flow' && !quiet ? 'of-loop-value' : 'of-loop-small'} style={kind === 'flow' && !quiet ? { fill: word.colour } : undefined}>
            {first}
          </tspan>
          {rest.map((l, i) => (
            <tspan key={l} className={kind === 'flow' || i > 0 ? 'of-loop-small' : 'of-loop-value'} x={at.x} dy={(kind === 'flow' ? 14 : 16) * s} style={kind === 'flow' || i > 0 ? undefined : { fill: word.colour }}>
              {l}
            </tspan>
          ))}
        </text>
      )}
      {chip}
      {mark}
    </g>
  );
});
