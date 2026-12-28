// What the inward views read from a stop's `data` (core/openferment_core/engine/scales.py). The service works out and
// sources every length; these readers only give each a shape, and leave out what the record leaves out.
import { num, prettyUnit, showValue, words, type Named, type Units } from '../../format';
import type { ScaleStop } from '../types';

/** A recorded length: the figure the record states, and the metres the service gives for it. */
export interface Len {
  metres: number;
  value: number | null;
  unit: string;
  ref: string | null;
  words: string | null;
}

export interface Said {
  value: string;
  ref: string | null;
}

/** One pressure shell: a column, a section of a divided column, a tank, a lying reactor. */
export interface Body {
  key: string;
  label: string;
  length: Len | null;
  diameter: Len | null;
  wall: Len | null;
  spacing: Len | null;
  /** Why a body with counted stages has no spacing to draw its trays by. */
  noSpacing: string | null;
  weir: Len | null;
  /** The clear heights over the top tray and under the bottom one, where they give the recorded height back. */
  above: Len | null;
  below: Len | null;
  /** How many tray spacings the height holds; the trays are one more. */
  spacings: number | null;
  stages: Said | null;
  trayType: Said | null;
  trayMaterial: Said | null;
  openArea: Said | null;
}

/** A stream that enters or leaves; `end` where the record's numbers say which product it is, `down` how far down a column its feed stage stands. */
export interface Nozzle {
  label: string;
  into: boolean;
  gas: boolean;
  end: 'top' | 'bottom' | null;
  down: number | null;
  words: string | null;
}

export interface Vessel {
  shape: 'column' | 'vessel' | 'exchanger' | 'other';
  orientation: 'vertical' | 'horizontal' | null;
  bodies: Body[];
  nozzles: Nozzle[];
  shells: number;
  material: Said | null;
  volume: { value: number; unit: string; ref: string | null; metres3: number | null } | null;
}

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Raw) : null);
export const list = (x: unknown): Raw[] => (Array.isArray(x) ? x.map(obj).filter((r): r is Raw => r !== null) : []);
export const str = (x: unknown): string | null => (typeof x === 'string' && x !== '' ? x : null);
export const nr = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

export function len(x: unknown): Len | null {
  const r = obj(x);
  const metres = nr(r?.metres);
  return r && metres !== null && metres > 0 ? { metres, value: nr(r.value), unit: str(r.unit) ?? '', ref: str(r.ref), words: str(r.words) } : null;
}
export function said(x: unknown): Said | null {
  if (typeof x === 'string' || typeof x === 'number') return { value: String(x), ref: null };
  const r = obj(x);
  const v = r?.value ?? r?.name;
  return r && (typeof v === 'string' || typeof v === 'number') ? { value: typeof v === 'number' ? num(v) : v, ref: str(r.ref) } : null;
}

function body(r: Raw, i: number): Body {
  return {
    key: str(r.key) ?? `body-${i}`,
    label: str(r.label) ?? '',
    length: len(r.length),
    diameter: len(r.diameter),
    wall: len(r.wall),
    spacing: len(r.spacing),
    noSpacing: str(r.noSpacing),
    weir: len(r.weir),
    above: len(r.above),
    below: len(r.below),
    spacings: nr(r.trays),
    stages: said(r.stages),
    trayType: said(r.trayType),
    trayMaterial: said(r.trayMaterial),
    openArea: said(r.openArea),
  };
}

export function vesselOf(stop: ScaleStop): Vessel | null {
  const d = obj(stop.data);
  if (!d) return null;
  const v = obj(d.volume);
  const o = str(d.orientation);
  const kind = str(d.shape);
  return {
    shape: kind === 'column' || kind === 'exchanger' || kind === 'vessel' ? kind : 'other',
    orientation: o === 'vertical' || o === 'horizontal' ? o : null,
    bodies: list(d.bodies).map(body),
    nozzles: list(d.nozzles).map((n) => ({ label: str(n.label) ?? '', into: n.direction === 'in', gas: Array.isArray(n.phases) && n.phases.length > 0 && n.phases.every((q) => q === 'g'), end: n.end === 'top' || n.end === 'bottom' ? n.end : null, down: nr(n.down), words: str(n.words) })),
    shells: Math.max(1, Math.round(Number(said(d.shells)?.value ?? 1)) || 1),
    material: said(d.material),
    volume: v && nr(v.value) !== null ? { value: nr(v.value)!, unit: str(v.unit) ?? '', ref: str(v.ref), metres3: nr(v.metres3) } : null,
  };
}

/** A length in the metric unit a person would measure it in. */
export function metric(m: number): string {
  const a = Math.abs(m);
  const [k, unit] = a >= 1000 ? [1e-3, 'km'] : a >= 1 ? [1, 'm'] : a >= 1e-3 ? [1e3, 'mm'] : a >= 1e-6 ? [1e6, 'µm'] : [1e9, 'nm'];
  const v = m * k;
  return `${num(v, Math.abs(v) >= 100 ? 3 : Math.abs(v) >= 1 ? 4 : 3)} ${unit}`;
}

/** The record's own figure, and the metres alongside it when the record measures in another unit. */
export function lengthWords(l: Len): { first: string; second: string | null } {
  const inMetres = metric(l.metres);
  if (l.value === null) return { first: inMetres, second: null };
  // A length stated as a share of another one reads as the length first.
  if (l.unit.startsWith('of ')) return { first: inMetres, second: `${num(l.value)} ${l.unit}` };
  const first = `${num(l.value)}${l.unit ? ` ${prettyUnit(l.unit)}` : ''}`;
  return { first, second: first === inMetres ? null : inMetres };
}

/** A value with its unit as the sheet writes it, a cube written as one where the service writes m3. */
export const say = (v: Named, units: Units): string => words(showValue(v, units)).replace(/m3\b/g, 'm³').replace(/m2\b/g, 'm²').replace('kJ/kg/K', 'kJ/(kg·K)');
