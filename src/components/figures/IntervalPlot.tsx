// Stored ranges on one axis: a line per run from its 5th to its 95th percentile, with a tick at the median. The
// group holds one quantity in one unit on one basis, so its lines compare. Each line is drawn by its run's
// provenance. The drawing takes the width the page gives it.
import { useLayoutEffect, useRef, useState } from 'react';
import type { RangeGroup } from '@/lib/ranges';
import { outputName } from '@/lib/studies';
import { href } from '@/router';
import { cx } from '@/components/ui';
import { column } from '@/workspace/format';
import { ENCODING, markColor } from './encoding';
import { FigureFrame, lineStroke, type FigureTable } from './FigureFrame';

export interface IntervalPlotProps {
  group: RangeGroup;
  /** Each run's name, by its id. */
  names: Record<string, string>;
  /** The run whose row is marked. */
  chosen: string | null;
  onChoose?: (runId: string) => void;
}

/** One writing for every figure of a group: the places that give its smallest four figures, so the points line up. */
function writtenAs({ unit, lines }: RangeGroup) {
  const sizes = lines.flatMap((l) => [l.low, l.median, l.high]).map(Math.abs).filter((n) => n > 0);
  return column(sizes.length ? [Math.min(...sizes)] : [0], unit);
}

export function toTable(props: IntervalPlotProps): FigureTable {
  const { basis, lines } = props.group;
  const { unit, write } = writtenAs(props.group);
  return {
    headers: ['Run', 'Low', 'Median', 'High', 'Unit', 'Basis', 'Provenance'],
    rows: lines.map((l) => [props.names[l.runId] ?? l.runId, write(l.low), write(l.median), write(l.high), unit, basis ?? '', l.provenance]),
  };
}

// Pixels of the drawing. Below the least width the page scales it down.
const LEAST_WIDTH = 760;
const ROW = 30;
const HEAD = 18;
const FOOT = 18;
const R = 190;
/** Where each of the three values ends, from the right edge. */
const COLUMNS = [128, 64, 0];
/** The width of a character of a run's name, on the wide side for the font. */
const CHAR = 6.6;
const NAME_LINE = 13;

/** A name in lines of `chars` at most; a word longer than a line is cut. */
function wrapped(name: string, chars: number): string[] {
  const lines: string[] = [];
  for (const word of name.split(' ').flatMap((w) => w.match(new RegExp(`.{1,${chars}}`, 'g')) ?? [w])) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + word.length < chars) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

const runHref = (runId: string) => href(`/proforma/runs/${encodeURIComponent(runId)}`);

export function IntervalPlot(props: IntervalPlotProps) {
  const { quantity, basis, lines } = props.group;
  const { unit, write } = writtenAs(props.group);
  const title = `${quantity === 'price' ? 'Minimum selling price' : outputName(quantity)} (${unit})${basis ? `, per ${basis}` : ''}`;
  const styles = [...new Set(lines.map((l) => l.provenance))].map((p) => `${p} (${ENCODING[p].words.split('; ')[1]})`);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setRoom(e.contentRect.width));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  // The frame's padding and border take 26 px.
  const W = Math.max(LEAST_WIDTH, Math.floor(room) - 26);
  /** Where the names end and the axis begins: as far as the longest name asks, up to 45 % of the drawing. */
  const longest = Math.max(...lines.map((l) => (props.names[l.runId] ?? l.runId).length));
  const L = Math.min(560, Math.round(W * 0.45), Math.max(240, Math.ceil(longest * CHAR) + 16));
  const lo = Math.min(...lines.map((l) => l.low));
  const hi = Math.max(...lines.map((l) => l.high));
  const pad = (hi - lo) * 0.04 || Math.abs(hi) * 0.1 || 1;
  const x = (v: number) => L + ((v - lo + pad) / (hi - lo + 2 * pad)) * (W - L - R);
  const names = lines.map((l) => wrapped(props.names[l.runId] ?? l.runId, Math.floor((L - 8) / CHAR)));
  const heights = names.map((n) => Math.max(ROW, n.length * NAME_LINE + 10));
  const tops = heights.map((_, i) => heights.slice(0, i).reduce((a, b) => a + b, HEAD));
  const H = heights.reduce((a, b) => a + b, HEAD + FOOT);
  const choose = props.onChoose;
  return (
    <div ref={box}>
      <FigureFrame
        title={title}
        drawn={`Each line runs from a run’s 5th to its 95th percentile, with a tick at the median. Lines by provenance: ${styles.join(', ')}.`}
        table={toTable(props)}
        csvName="result-ranges"
        marked={lines.findIndex((l) => l.runId === props.chosen)}
        rowHead={(i) => {
          const { runId } = lines[i];
          const name = props.names[runId] ?? runId;
          return (
            <span className="font-sans">
              <a className="underline underline-offset-2 hover:text-accent [overflow-wrap:anywhere]" href={runHref(runId)}>
                {name}
              </a>
              {choose && (
                <button type="button" className={cx('chip ml-2', runId === props.chosen && 'chip-active')} aria-pressed={runId === props.chosen} aria-label={`Choose ${name}`} onClick={() => choose(runId)}>
                  Choose
                </button>
              )}
            </span>
          );
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={{ maxWidth: W }} role="group" aria-label={title} data-testid="interval-plot">
          {['5th', 'Median', '95th'].map((head, j) => (
            <text key={head} x={W - COLUMNS[j]} y={11} fontSize={9} textAnchor="end" fill="currentColor" opacity={0.65}>
              {head}
            </text>
          ))}
          {lines.map((l, i) => {
            const top = tops[i];
            const y = top + heights[i] / 2;
            const chosen = l.runId === props.chosen;
            const name = props.names[l.runId] ?? l.runId;
            return (
              <g key={l.runId} data-testid="interval-row" data-chosen={chosen}>
                {chosen && <rect x={0} y={top + 2} width={W} height={heights[i] - 4} rx={4} fill="currentColor" fillOpacity={0.07} />}
                <a href={runHref(l.runId)} className="underline underline-offset-2 hover:text-accent">
                  {names[i].map((part, j) => (
                    <text key={j} x={L - 8} y={y + 4 + (j - (names[i].length - 1) / 2) * NAME_LINE} fontSize={11} fontWeight={chosen ? 600 : 400}
                      textAnchor="end" fill="currentColor">
                      {part}
                    </text>
                  ))}
                </a>
                <g
                  {...(choose && {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `Choose ${name}`,
                    'aria-pressed': chosen,
                    className: 'cursor-pointer',
                    onClick: () => choose(l.runId),
                    onKeyDown: (e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return;
                      e.preventDefault();
                      choose(l.runId);
                    },
                  })}
                >
                  <rect x={L} y={top + 2} width={W - L} height={heights[i] - 4} fill="transparent" />
                  <line x1={x(l.low)} x2={x(l.high)} y1={y} y2={y} {...lineStroke(l.provenance)} data-testid="interval-line" data-provenance={l.provenance} />
                  <line x1={x(l.median)} x2={x(l.median)} y1={y - 7} y2={y + 7} stroke={markColor(l.provenance)} strokeWidth={2} data-testid="interval-median" />
                  {[l.low, l.median, l.high].map((v, j) => (
                    <text key={j} x={W - COLUMNS[j]} y={y + 4} fontSize={11} textAnchor="end" fill="currentColor">
                      {write(v)}
                    </text>
                  ))}
                </g>
              </g>
            );
          })}
          <line x1={L} x2={W - R} y1={H - FOOT} y2={H - FOOT} stroke="currentColor" strokeOpacity={0.4} />
          {[...new Set([lo, hi])].map((v) => (
            <text key={v} x={x(v)} y={H - 5} fontSize={10} textAnchor="middle" fill="currentColor">
              {write(v)}
            </text>
          ))}
        </svg>
      </FigureFrame>
    </div>
  );
}
