// The weather a person kept, alongside the temperatures the run was given: one axis for both, the record's readings above
// it and the run's cooling services below. Nothing joins the two, since no run reads a context record.
import type { ContextData, ScaleStop } from '@/lib/scales';
import type { ContextReading } from '@/lib/contexts';
import type { FlowsheetSheet, SheetValue } from '@/lib/sheet';
import { useSheet } from '../../state';
import { num, prettyUnit } from '../../format';
import { INK, LINE, SOFT, short, wide } from '../inward/ink';
import { Card } from './Around';

/** A temperature in °C, whatever unit it was written in; null for a value of another kind. */
export function celsius(value: unknown, unit: string): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const u = unit.replace(/[°\s]/g, '').toLowerCase();
  if (u === 'k') return value - 273.15;
  if (u === 'degc' || u === 'c') return value;
  if (u === 'degf' || u === 'f') return (value - 32) / 1.8;
  return null;
}

interface Taken {
  id: string;
  label: string;
  from: number;
  to: number | null;
}

/** The temperatures the run was given for its cooling services, coldest first. */
export function takenBy(sheet: FlowsheetSheet | null): Taken[] {
  const read = (v: SheetValue | null) => (v ? celsius(v.value, v.unit) : null);
  return (sheet?.loops ?? [])
    .filter((l) => l.kind === 'cooling')
    .flatMap((l) => {
      const from = read(l.supply);
      return from === null ? [] : [{ id: l.id, label: l.label.replace(/ loop$/, ''), from, to: read(l.return) }];
    })
    .sort((a, b) => a.from - b.from);
}

/** Round marks that hold every temperature with room at both ends. */
export function axisOf(all: number[]): { low: number; high: number; step: number } {
  const [least, most] = [Math.min(...all), Math.max(...all)];
  const step = [1, 2, 5, 10, 20, 50].find((s) => (most - least) / s <= 9) ?? 100;
  return { low: Math.floor((least - step * 0.35) / step) * step, high: Math.ceil((most + step * 0.35) / step) * step, step };
}

/**
 * Where each reading's words are over the axis: a row, and the left edge of the words. No words touch others in their
 * row, and no line down to the axis runs through words beneath it. Words stand centred on their line where they can.
 */
export function placed(marks: { x: number; long: number }[], least: number, most: number): { row: number; left: number }[] {
  const order = marks.map((_, i) => i).sort((a, b) => marks[a].x - marks[b].x);
  const at: { row: number; left: number }[] = marks.map(() => ({ row: 0, left: 0 }));
  let best: { cost: number; at: typeof at } | null = null;
  let tries = 20_000;
  const through = (i: number, j: number) => at[i].row > at[j].row && marks[i].x > at[j].left - 6 && marks[i].x < at[j].left + marks[j].long + 6;
  const beside = (i: number, j: number) => at[i].row === at[j].row && at[i].left < at[j].left + marks[j].long + 14 && at[j].left < at[i].left + marks[i].long + 14;
  const seek = (n: number, cost: number) => {
    if ((best && cost >= best.cost) || tries-- < 0) return;
    if (n === order.length) {
      best = { cost, at: at.map((p) => ({ ...p })) };
      return;
    }
    const i = order[n];
    const { x, long } = marks[i];
    for (let row = 0; row <= n; row++)
      for (const [from, off] of [[x - long / 2, 0], [x - long + 10, 0.4], [x - 10, 0.4]]) {
        at[i] = { row, left: Math.max(least, Math.min(most - long, from)) };
        if (order.slice(0, n).every((j) => !beside(i, j) && !through(i, j) && !through(j, i))) seek(n + 1, cost + row + off);
      }
  };
  seek(0, 0);
  return best ? (best as { at: typeof at }).at : order.reduce((out, i, n) => ((out[i] = { row: n, left: Math.max(least, Math.min(most - marks[i].long, marks[i].x - marks[i].long / 2)) }), out), at);
}

const degrees = (t: number) => `${t.toFixed(1).replace('-', '−')} °C`;

export function Weather({ stop, size }: { stop: ScaleStop; size: { w: number; h: number } }) {
  const sheet = useSheet((s) => s.sheet);
  const { record } = stop.data as ContextData;
  const readings = record.readings ?? [];
  const warm = readings.flatMap((r) => {
    const t = celsius(r.value, r.unit);
    return t === null ? [] : [{ r, t }];
  });
  const taken = takenBy(sheet);
  if (!warm.length || !taken.length || size.w < 420) return <Card stop={stop} size={size} />;

  const others = readings.filter((r) => celsius(r.value, r.unit) === null);
  const { low, high, step } = axisOf([...warm.map((x) => x.t), ...taken.flatMap((x) => (x.to === null ? [x.from] : [x.from, x.to]))]);
  const [x0, x1] = [28, size.w - 28];
  const x = (t: number) => x0 + ((t - low) / (high - low)) * (x1 - x0);
  const named = (r: ContextReading) => (r.period ? `${r.label}, ${r.period}` : r.label);

  const said = warm.map(({ r, t }) => {
    const name = short(named(r), 12.5, 250);
    return { r, t, name, x: x(t), long: Math.max(wide(name, 12.5), wide(degrees(t), 15, true)) + 4 };
  });
  const where = placed(said, x0 - 16, x1 + 16);
  const flags = said.map((f, i) => ({ ...f, row: where[i].row, mid: where[i].left + f.long / 2 }));
  const above = (Math.max(...where.map((p) => p.row)) + 1) * 46 + 14;
  const below = taken.length * 46 + 20;
  const extra = others.length ? 58 : 0;
  const top = Math.max(26, (size.h - (above + below + extra + 120)) / 2);
  const axis = top + 34 + above;
  const foot = axis + 36 + below;

  return (
    <g data-testid="weather">
      <text x={x0 - 16} y={top + 4} fontSize={13.5} fontWeight={600} fill={INK}>
        Saved weather data
      </text>
      {flags.map((f, i) => {
        const y = axis - 26 - f.row * 46;
        return (
          <g key={i}>
            <path d={`M${x(f.t)} ${axis}V${y + 5}`} stroke={LINE} strokeWidth={1.2} strokeOpacity={0.55} />
            <circle cx={x(f.t)} cy={axis} r={5} fill="rgb(var(--surface-1))" stroke={LINE} strokeWidth={2} />
            <rect x={f.mid - wide(f.name, 12.5) / 2 - 4} y={y - 30} width={wide(f.name, 12.5) + 8} height={35} fill="rgb(var(--sheet))" />
            <text x={f.mid} y={y - 18} textAnchor="middle" fontSize={12.5} fill={SOFT}>
              {f.name}
              <title>{named(f.r)}</title>
            </text>
            <text x={f.mid} y={y} textAnchor="middle" fontSize={15} fontWeight={600} className="sc-mono" fill={INK}>
              {degrees(f.t)}
            </text>
          </g>
        );
      })}
      <path d={`M${x0} ${axis}H${x1}`} stroke={LINE} strokeWidth={1.6} />
      {Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step).map((t) => (
        <g key={t}>
          <path d={`M${x(t)} ${axis}v7`} stroke={LINE} strokeWidth={1.2} />
          <text x={x(t)} y={axis + 22} textAnchor="middle" fontSize={12} className="sc-mono" fill={SOFT}>
            {String(t).replace('-', '−')}
          </text>
        </g>
      ))}
      {taken.map((v, i) => {
        const y = axis + 54 + i * 46;
        const [a, b] = [x(v.from), v.to === null ? null : x(v.to)];
        const words = `${v.label}: ${v.to === null ? `${degrees(v.from)} supply` : `${degrees(v.from)} supply, ${degrees(v.to)} return`}`;
        const long = wide(words, 13, false, 600);
        const start = b ?? a;
        const right = start + 14 + long < x1 + 16;
        return (
          <g key={v.id} data-testid="weather-taken">
            <path d={`M${a} ${axis + 28}V${y - 8}`} stroke="rgb(var(--pipe))" strokeWidth={1.2} strokeDasharray="3 3" />
            {b !== null && <path d={`M${a} ${y}H${b}`} stroke="rgb(var(--pipe-return))" strokeWidth={5} />}
            {b !== null && <circle cx={b} cy={y} r={6} fill="rgb(var(--pipe-return))" />}
            <circle cx={a} cy={y} r={6} fill="rgb(var(--pipe))" />
            <text x={right ? start + 14 : a - 14} y={y + 4.5} textAnchor={right ? 'start' : 'end'} fontSize={13} fontWeight={600} fill={INK}>
              {words}
            </text>
          </g>
        );
      })}
      {others.length > 0 && (
        <g>
          {others.slice(0, 4).map((r, i) => (
            <g key={i} transform={`translate(${x0 - 16 + (i * (size.w - 24)) / Math.min(4, others.length)} ${foot + 6})`}>
              <text fontSize={12.5} fill={SOFT}>
                {short(named(r), 12.5, (size.w - 24) / Math.min(4, others.length) - 12)}
              </text>
              <text y={20} fontSize={15} fontWeight={600} className="sc-mono" fill={INK}>
                {num(r.value)} {prettyUnit(r.unit)}
              </text>
            </g>
          ))}
        </g>
      )}
      <text x={x0 - 16} y={foot + extra + 14} fontSize={12.5} fill={SOFT}>
        {short('Above: saved weather data. Below: temperatures used by this run. Simulations do not use the weather data as inputs.', 12.5, size.w - 24)}
      </text>
    </g>
  );
}
