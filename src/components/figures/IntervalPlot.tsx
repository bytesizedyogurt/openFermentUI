// Stored ranges on one axis: a line per run from its 5th to its 95th percentile, with a tick at the median. The
// group holds one quantity in one unit on one basis, so its lines compare. Each line is drawn by its run's
// provenance.
import type { RangeGroup } from '@/lib/ranges';
import { outputName } from '@/lib/studies';
import { fmt } from '@/engine/units';
import { href } from '@/router';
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

export function toTable(props: IntervalPlotProps): FigureTable {
  const { unit, basis, lines } = props.group;
  return {
    headers: ['Run', 'Low', 'Median', 'High', 'Unit', 'Basis'],
    rows: lines.map((l) => [props.names[l.runId] ?? l.runId, fmt(l.low), fmt(l.median), fmt(l.high), unit, basis ?? '']),
  };
}

const W = 760;
const ROW = 46;
const HEAD = 18;
const FOOT = 18;
const L = 300;
const R = 190;
/** Where each of the three values ends, from the right edge. */
const COLUMNS = [128, 64, 0];
/** The characters of a run's name that fit on one line left of the axis. */
const NAME_CHARS = 46;
const NAME_LINE = 13;

function wrapped(name: string): string[] {
  const lines: string[] = [];
  for (const word of name.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + word.length < NAME_CHARS) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

export function IntervalPlot(props: IntervalPlotProps) {
  const { quantity, unit, basis, lines } = props.group;
  const title = `${quantity === 'price' ? 'Minimum selling price' : outputName(quantity)} (${unit})${basis ? `, per ${basis}` : ''}`;
  const styles = [...new Set(lines.map((l) => l.provenance))].map((p) => `${p} (${ENCODING[p].words.split('; ')[1]})`);
  const lo = Math.min(...lines.map((l) => l.low));
  const hi = Math.max(...lines.map((l) => l.high));
  const pad = (hi - lo) * 0.04 || Math.abs(hi) * 0.1 || 1;
  const x = (v: number) => L + ((v - lo + pad) / (hi - lo + 2 * pad)) * (W - L - R);
  const names = lines.map((l) => wrapped(props.names[l.runId] ?? l.runId));
  const heights = names.map((n) => Math.max(ROW, n.length * NAME_LINE + 12));
  const tops = heights.map((_, i) => heights.slice(0, i).reduce((a, b) => a + b, HEAD));
  const H = heights.reduce((a, b) => a + b, HEAD + FOOT);
  return (
    <FigureFrame
      title={title}
      drawn={`Each line runs from a run’s 5th to its 95th percentile, with a tick at the median. Lines by provenance: ${styles.join(', ')}.`}
      table={toTable(props)}
      csvName="result-ranges"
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
          const choose = props.onChoose;
          return (
            <g key={l.runId} data-testid="interval-row" data-chosen={chosen}>
              {chosen && <rect x={0} y={top + 2} width={W} height={heights[i] - 4} rx={4} fill="currentColor" fillOpacity={0.07} />}
              <a href={href(`/proforma/runs/${encodeURIComponent(l.runId)}`)} className="underline underline-offset-2 hover:text-accent">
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
                    {fmt(v)}
                  </text>
                ))}
              </g>
            </g>
          );
        })}
        <line x1={L} x2={W - R} y1={H - FOOT} y2={H - FOOT} stroke="currentColor" strokeOpacity={0.4} />
        {[...new Set([lo, hi])].map((v) => (
          <text key={v} x={x(v)} y={H - 5} fontSize={10} textAnchor="middle" fill="currentColor">
            {fmt(v)}
          </text>
        ))}
      </svg>
    </FigureFrame>
  );
}
