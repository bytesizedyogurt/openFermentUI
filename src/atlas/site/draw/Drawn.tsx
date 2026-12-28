// A unit drawn from what its record states and a drawing rule (engine/drawings.py): a vessel to its volume, an exchanger to
// its tubes and its area, a pump as one of three pictures. A side the rule worked out is hatched along its edge.
import type { ReactNode } from 'react';
import { lengthWords } from '@/workspace/scale/ladder';
import { Man } from '../Layout';
import type { Drawing } from './alone';

/** The ground a drawing needs round it, in metres: the thing, its measures and the person alongside it. */
export function extent(d: Drawing): { x: number; y: number; w: number; h: number } {
  if (d.family === 'vessel') {
    const side = Math.max(1.3, d.diameter * 0.35);
    return { x: -d.diameter / 2 - side, y: -Math.max(d.length, 1.9) - d.length * 0.12, w: d.diameter + 2 * side, h: Math.max(d.length, 1.9) + d.length * 0.3 };
  }
  if (d.family === 'exchanger') {
    const face = Math.max(d.diameter, 0.9);
    return { x: -d.length / 2 - 2.6, y: -Math.max(2.1, d.diameter + 0.7), w: d.length + 4.3 + face + 0.6, h: Math.max(2.1, d.diameter + 0.7) + 0.8 };
  }
  return { x: -0.6, y: -2.2, w: 9.2, h: 3 };
}

interface Props {
  d: Drawing;
  /** Pixels a metre. */
  k: number;
  /** The share of the volume the record fills. */
  level: number | null;
}
/** Everything is placed in metres from the ground up, and drawn in pixels so that lines and words keep their size. */
export function Drawn(p: Props) {
  return (
    <g data-testid="drawn" data-family={p.d.family} className="sd-drawn">
      {p.d.family === 'vessel' ? <Vessel {...p} /> : p.d.family === 'exchanger' ? <Exchanger {...p} /> : <Pumps {...p} />}
    </g>
  );
}

/** A band of hatching just outside an edge. */
const Edge = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => <rect x={x} y={y} width={w} height={h} className="sd-edge" data-testid="ruled-edge" />;
const BAND = 7;

function Measure({ x1, y1, x2, y2, children, ruled }: { x1: number; y1: number; x2: number; y2: number; children: ReactNode; ruled: boolean }) {
  const up = x1 === x2;
  const [cx, cy] = [(x1 + x2) / 2, (y1 + y2) / 2];
  // A short height has its words alongside it, and a long one along it.
  const turned = up && Math.abs(y2 - y1) > 64;
  return (
    <g className="sd-measure" data-ruled={ruled || undefined}>
      <path d={up ? `M${x1 - 4} ${y1}h8M${x1} ${y1}V${y2}M${x1 - 4} ${y2}h8` : `M${x1} ${y1 - 4}v8M${x1} ${y1}H${x2}M${x2} ${y1 - 4}v8`} />
      <text x={up ? cx - 8 : cx} y={up ? (turned ? cy : cy + 5) : cy + 17} textAnchor={up && !turned ? 'end' : 'middle'} transform={turned ? `rotate(-90 ${cx - 8} ${cy})` : undefined}>
        {children}
      </text>
    </g>
  );
}
const Person = ({ x, k }: { x: number; k: number }) => (
  <>
    <g transform={`scale(${k})`}>
      <Man at={{ x, y: 0 }} />
    </g>
    <text x={x * k} y={15} textAnchor="middle" className="sd-small">
      {lengthWords(1.8)}
    </text>
  </>
);
const Ground = ({ from, to }: { from: number; to: number }) => <path d={`M${from} 0H${to}`} className="sd-ground" />;

function Vessel({ d, k, level }: Props) {
  const [w, h] = [d.diameter * k, d.length * k];
  const lip = Math.min(w * 0.12, 26);
  const shell = `M${-w / 2} ${-h}V0H${w / 2}V${-h}`;
  return (
    <>
      <Ground from={(-d.diameter / 2 - 1.2) * k} to={(d.diameter / 2 + 1.8) * k} />
      <path d={`${shell}Z`} className="sd-body" />
      {level !== null && (
        <>
          <rect x={-w / 2} y={-h * level} width={w} height={h * level} className="sd-liquid" data-testid="drawn-level" data-share={level} />
          <path d={`M${-w / 2} ${-h * level}H${w / 2}`} className="sd-level" />
          {w > 170 && h * level > 30 && (
            <text x={0} y={-h * level + 18} textAnchor="middle" className="sd-small">
              {`Filled to ${Math.round(level * 100)} %, as recorded`}
            </text>
          )}
        </>
      )}
      <path d={`M${-w / 2} ${-h}Q0 ${-h - lip * 2} ${w / 2} ${-h}`} className="sd-body" />
      <path d={shell} className="sd-line" />
      <Edge x={-w / 2 - BAND} y={-h} w={BAND} h={h} />
      <Edge x={w / 2} y={-h} w={BAND} h={h} />
      <Measure x1={-w / 2 - 24} y1={-h} x2={-w / 2 - 24} y2={0} ruled>
        {lengthWords(d.length)}
      </Measure>
      <Measure x1={-w / 2} y1={28} x2={w / 2} y2={28} ruled>
        {lengthWords(d.diameter)}
      </Measure>
      <Person x={d.diameter / 2 + 0.9} k={k} />
    </>
  );
}

/** The most tubes the end is drawn with one by one. */
const EACH = 3000;
function Exchanger({ d, k }: Props) {
  const [w, h] = [d.length * k, d.diameter * k];
  const low = 0.5 * k;
  const head = Math.min(h / 2, 0.45 * k);
  const n = Math.max(1, Math.min(Math.floor(h / 4), Math.round(Math.sqrt(d.tubes ?? 1) * 1.1)));
  const lines = Array.from({ length: n }, (_, i) => -low - h * ((i + 0.5) / n));
  const face = (d.length / 2 + 1.1 + Math.max(d.diameter, 0.9) / 2) * k;
  const mid = -low - h / 2;
  return (
    <>
      <Ground from={-w / 2 - 2.5 * k} to={face + Math.max(h / 2, 0.45 * k) + 0.7 * k} />
      <path d={`M${-w * 0.3} 0V${-low}M${w * 0.3} 0V${-low}`} className="sd-leg" />
      <path d={`M${-w / 2} ${-low - h}A${head} ${h / 2} 0 0 0 ${-w / 2} ${-low}Z M${w / 2} ${-low - h}A${head} ${h / 2} 0 0 1 ${w / 2} ${-low}Z`} className="sd-body" />
      <rect x={-w / 2} y={-low - h} width={w} height={h} className="sd-body" />
      <path d={lines.map((y) => `M${-w / 2} ${y}H${w / 2}`).join('')} className="sd-tubes" />
      <path d={`M${-w / 2} ${-low - h}V${-low}M${w / 2} ${-low - h}V${-low}`} className="sd-line" />
      <Edge x={-w / 2} y={-low - h - BAND} w={w} h={BAND} />
      <Edge x={-w / 2} y={-low} w={w} h={BAND} />
      <Measure x1={-w / 2} y1={28} x2={w / 2} y2={28} ruled={false}>
        {`Tubes ${lengthWords(d.length)}`}
      </Measure>
      <Measure x1={-w / 2 - head - 16} y1={-low - h} x2={-w / 2 - head - 16} y2={-low} ruled>
        {lengthWords(d.diameter)}
      </Measure>
      <g transform={`translate(${face} ${mid})`} data-testid="tube-end">
        <circle r={h / 2} className="sd-body" />
        {(d.tubes ?? 0) <= EACH ? <path d={tubesAt(d, k)} className="sd-bores" /> : <circle r={h / 2 - 3} className="sd-many" />}
        <text y={-mid + 45} textAnchor="middle" className="sd-small">
          {`${(d.tubes ?? 0).toLocaleString('en')} ${d.tubes === 1 ? 'tube' : 'tubes'} of 19 mm`}
        </text>
      </g>
      <Person x={-d.length / 2 - 2.1} k={k} />
    </>
  );
}
/** The tubes in the end of a shell: the nearest to its middle of a field of triangles. */
function tubesAt(d: Drawing, k: number): string {
  const pitch = 0.02375;
  const n = d.tubes ?? 0;
  const reach = Math.ceil(d.diameter / pitch / 2) + 2;
  const at: [number, number][] = [];
  for (let j = -Math.ceil(reach * 1.2); j <= reach * 1.2; j++) for (let i = -reach; i <= reach; i++) at.push([(i + (j & 1) / 2) * pitch, j * pitch * 0.866]);
  at.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
  const r = Math.max(0.35, 0.0095 * k);
  return at.slice(0, n).map(([x, y]) => `M${(x * k - r).toFixed(1)} ${(y * k).toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`).join('');
}

/** The three pictures of a pump, as engine/drawings.py has them. */
const PUMPS = [
  { size: 'small', long: 0.9, wide: 0.35, at: 0.2, says: 'up to 10 hp' },
  { size: 'middle', long: 1.6, wide: 0.6, at: 2.2, says: 'up to 100 hp' },
  { size: 'large', long: 2.6, wide: 0.95, at: 5, says: 'over 100 hp' },
] as const;
function Pumps({ d, k }: Props) {
  return (
    <>
      <Ground from={-0.4 * k} to={8.5 * k} />
      {PUMPS.map((p) => {
        const [w, h] = [p.long * k, p.wide * k];
        const base = h * 0.18;
        const mid = -base - h * 0.55;
        return (
          <g key={p.size} transform={`translate(${p.at * k} 0)`} className="sd-pump" data-testid="pump-size" data-size={p.size} data-on={p.size === d.size || undefined}>
            <rect y={-base} width={w} height={base} className="sd-body" />
            <circle cx={w * 0.2} cy={mid} r={h * 0.5} className="sd-body" />
            <circle cx={w * 0.2} cy={mid} r={h * 0.16} className="sd-line" />
            <path d={`M${w * 0.2 + h * 0.18} ${mid - h * 0.46}V${mid - h * 0.95}H${w * 0.2 + h * 0.46}V${mid - h * 0.18}`} className="sd-body" />
            <rect x={w * 0.2 + h * 0.5} y={mid - h * 0.07} width={Math.max(0, w * 0.52 - w * 0.2 - h * 0.5)} height={h * 0.14} className="sd-body" />
            <rect x={w * 0.52} y={mid - h * 0.4} width={w * 0.44} height={h * 0.8} rx={h * 0.08} className="sd-body" />
            <path d={[0.2, 0.35, 0.5, 0.65, 0.8].map((t) => `M${w * 0.55} ${mid - h * 0.4 + h * 0.8 * t}H${w * 0.93}`).join('')} className="sd-tubes" />
            {p.size === d.size && (
              <>
                <Edge x={0} y={0} w={w} h={BAND} />
                <Measure x1={0} y1={34} x2={w} y2={34} ruled>
                  {lengthWords(p.long)}
                </Measure>
              </>
            )}
            <text x={w / 2} y={72} textAnchor="middle" className="sd-small">
              {p.says}
            </text>
          </g>
        );
      })}
      <Person x={8.1} k={k} />
    </>
  );
}
