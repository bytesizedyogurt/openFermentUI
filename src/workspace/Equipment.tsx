// The equipment symbols of the sheet: one drawing for each kind of unit a
// flowsheet may hold, in brushed steel with a graphite outline.
//
// A symbol is a picture of a kind of equipment. It says nothing of a unit's
// size, construction, level or number of parts, and it carries no reading.
//
// Every drawing fills a box of its own, EQUIPMENT[symbol].w by .h, from 0,0.
// The sheet draws pipes behind it; between band[0] and band[1] a pipe arriving
// at x = 0 or leaving at x = w ends behind steel. Some symbols carry their own
// flanged ends; at the others the sheet lays <EquipmentNozzles>, one flange for
// each pipe that meets the wall.
//
// Colours are CSS variables, so a sheet's theme sets them on any ancestor of
// both <EquipmentDefs> and the drawings:
//   variable     light     dark (suggested)
//   --eq-line    #26323a   #aebdc6   outline and solid small parts
//   --eq-hi      #fafcfc   #8b9da8   the light along a curved wall
//   --eq-mid     #ccd6db   #52626c   steel
//   --eq-lo      #93a3ac   #35434c   steel in shade, flanges, feet
//   --eq-dark    #5c6d77   #18222a   openings, louvres, motors
//   --eq-water   #5eaad3   #2f86b5   liquid water
//   --eq-fill    #e4eaeb   #26323a   painted panels, the inside of a cutaway

import { memo, type ReactElement } from 'react';

export type EquipmentSymbol =
  | 'feed-handling'
  | 'conveyor'
  | 'mill'
  | 'screen'
  | 'separator'
  | 'mixer'
  | 'splitter'
  | 'tank'
  | 'agitated-tank'
  | 'storage-tank'
  | 'silo'
  | 'pump'
  | 'compressor'
  | 'exchanger'
  | 'condenser'
  | 'heater'
  | 'column'
  | 'scrubber'
  | 'flash'
  | 'evaporator'
  | 'reactor'
  | 'fermentor'
  | 'seed-train'
  | 'digester'
  | 'aeration'
  | 'membrane'
  | 'centrifuge'
  | 'filter'
  | 'clarifier'
  | 'sieve'
  | 'dryer'
  | 'cooling-tower'
  | 'boiler'
  | 'chiller'
  | 'water-package'
  | 'package'
  | 'unknown';

export type EquipmentDetail = 'full' | 'plain' | 'mark';

/** The drawing box in sheet pixels; band is the part of its height, from the top, where pipes may meet it. */
export const EQUIPMENT: Record<EquipmentSymbol, { w: number; h: number; band: [number, number]; name: string }> = {
  'feed-handling': { w: 124, h: 100, band: [60, 74], name: 'Feed receiving hopper' },
  conveyor: { w: 128, h: 68, band: [27, 37], name: 'Belt conveyor' },
  mill: { w: 96, h: 100, band: [41, 71], name: 'Mill' },
  screen: { w: 116, h: 80, band: [33, 45], name: 'Vibrating screen' },
  separator: { w: 80, h: 120, band: [32, 45], name: 'Separator' },
  mixer: { w: 44, h: 56, band: [14, 42], name: 'Mixing header' },
  splitter: { w: 44, h: 56, band: [14, 42], name: 'Splitting header' },
  tank: { w: 88, h: 104, band: [32, 76], name: 'Tank' },
  'agitated-tank': { w: 88, h: 124, band: [50, 92], name: 'Agitated tank' },
  'storage-tank': { w: 116, h: 96, band: [33, 80], name: 'Storage tank' },
  silo: { w: 76, h: 136, band: [33, 79], name: 'Silo' },
  pump: { w: 88, h: 74, band: [30, 42], name: 'Centrifugal pump' },
  compressor: { w: 108, h: 80, band: [29, 41], name: 'Compressor' },
  exchanger: { w: 136, h: 78, band: [32, 44], name: 'Shell-and-tube exchanger' },
  condenser: { w: 136, h: 92, band: [32, 44], name: 'Condenser' },
  heater: { w: 108, h: 78, band: [32, 44], name: 'Heater' },
  column: { w: 74, h: 148, band: [31, 117], name: 'Distillation column' },
  scrubber: { w: 80, h: 144, band: [51, 118], name: 'Scrubber' },
  flash: { w: 72, h: 116, band: [32, 84], name: 'Flash drum' },
  evaporator: { w: 100, h: 132, band: [36, 54], name: 'Evaporator' },
  reactor: { w: 96, h: 128, band: [52, 96], name: 'Reactor' },
  fermentor: { w: 96, h: 140, band: [50, 110], name: 'Fermentor' },
  'seed-train': { w: 136, h: 108, band: [66, 88], name: 'Seed train' },
  digester: { w: 132, h: 104, band: [60, 88], name: 'Anaerobic digester' },
  aeration: { w: 136, h: 84, band: [32, 68], name: 'Aeration basin' },
  membrane: { w: 120, h: 96, band: [16, 72], name: 'Membrane rack' },
  centrifuge: { w: 120, h: 80, band: [28, 42], name: 'Decanter centrifuge' },
  filter: { w: 116, h: 88, band: [24, 60], name: 'Filter press' },
  clarifier: { w: 140, h: 88, band: [32, 46], name: 'Clarifier' },
  sieve: { w: 100, h: 136, band: [47, 95], name: 'Molecular sieve' },
  dryer: { w: 144, h: 84, band: [26, 50], name: 'Rotary dryer' },
  'cooling-tower': { w: 124, h: 134, band: [95, 107], name: 'Cooling tower' },
  boiler: { w: 140, h: 132, band: [58, 106], name: 'Boiler' },
  chiller: { w: 132, h: 96, band: [34, 76], name: 'Chiller' },
  'water-package': { w: 132, h: 104, band: [43, 71], name: 'Water treatment package' },
  package: { w: 116, h: 92, band: [24, 66], name: 'Packaged unit' },
  unknown: { w: 88, h: 80, band: [12, 68], name: 'Unit of unrecorded kind' },
};

const LINE = 'var(--eq-line,#26323a)';
const HI = 'var(--eq-hi,#fafcfc)';
const MID = 'var(--eq-mid,#ccd6db)';
const LO = 'var(--eq-lo,#93a3ac)';
const DARK = 'var(--eq-dark,#5c6d77)';
const WATER = 'var(--eq-water,#5eaad3)';
const FILL = 'var(--eq-fill,#e4eaeb)';

// A wall that stands (light falls across it), a wall that lies (light falls down it), a flat plate, a dark casting.
const UP = 'url(#ofw-up)';
const LIE = 'url(#ofw-lie)';
const PLATE = 'url(#ofw-plate)';
const CAST = 'url(#ofw-cast)';

const stop = (offset: number, stopColor: string) => <stop offset={offset} style={{ stopColor }} />;

/** The gradients every symbol shares. Rendered once, inside an svg on the page. */
export const EquipmentDefs = memo(function EquipmentDefs() {
  return (
    <defs>
      <linearGradient id="ofw-up" x1="0" y1="0" x2="1" y2="0">
        {stop(0, LO)}
        {stop(0.1, MID)}
        {stop(0.3, HI)}
        {stop(0.42, HI)}
        {stop(0.74, MID)}
        {stop(1, LO)}
      </linearGradient>
      <linearGradient id="ofw-lie" x1="0" y1="0" x2="0" y2="1">
        {stop(0, LO)}
        {stop(0.12, MID)}
        {stop(0.28, HI)}
        {stop(0.4, HI)}
        {stop(0.72, MID)}
        {stop(1, LO)}
      </linearGradient>
      <linearGradient id="ofw-plate" x1="0" y1="0" x2="1" y2="1">
        {stop(0, HI)}
        {stop(0.55, FILL)}
        {stop(1, MID)}
      </linearGradient>
      <linearGradient id="ofw-cast" x1="0" y1="0" x2="0" y2="1">
        {stop(0, LO)}
        {stop(0.35, LO)}
        {stop(1, DARK)}
      </linearGradient>
    </defs>
  );
});

// ── parts ──

const box = (x: number, y: number, w: number, h: number, fill: string, rx = 0) => (
  <rect x={x} y={y} width={w} height={h} fill={fill} rx={rx} />
);
const shape = (d: string, fill: string) => <path d={d} fill={fill} />;
/** Drawn lines without a fill. */
const line = (d: string, strokeWidth = 1, stroke = LINE) => (
  <path d={d} fill="none" strokeWidth={strokeWidth} stroke={stroke} />
);
/** Small round heads, n of them from x to x2 along y. */
const bolts = (x: number, x2: number, y: number, n: number, size = 1.9) => {
  let d = '';
  for (let i = 0; i < n; i++) d += `M${(x + ((x2 - x) * i) / Math.max(1, n - 1)).toFixed(1)} ${y}h0`;
  return line(d, size);
};
/** The same line repeated: n strokes `d` moved by dx, dy from x, y. */
const rows = (n: number, x: number, y: number, dx: number, dy: number, d: string) => {
  let out = '';
  for (let i = 0; i < n; i++) out += `M${x + i * dx} ${y + i * dy}${d}`;
  return out;
};
const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

/** The bolted bar equipment stands on, its shadow beneath. */
const base = (x: number, y: number, w: number, full: boolean) => (
  <>
    {full && <rect x={x + 4} y={y + 5} width={w - 8} height={2.6} fill={LO} stroke="none" opacity={0.55} />}
    {box(x, y, w, 5, LO, 1)}
    {full && bolts(x + 4, x + w - 4, y + 2.5, 2)}
  </>
);
/** A flanged end: two plates and their bolts, 10 wide, centred on y. */
const flange = (x: number, y: number, full: boolean, h = 18) =>
  full ? (
    <>
      {box(x + 1.5, y - h / 2, 7, h, HI, 1)}
      {line(`M${x + 5} ${y - h / 2}v${h}`, 1.2)}
      {box(x + 0.75, y - h / 2 + 2.2, 8.5, 2.8, LO, 0.8)}
      {box(x + 0.75, y + h / 2 - 5, 8.5, 2.8, LO, 0.8)}
    </>
  ) : (
    box(x + 1, y - h / 2, 8, h, LO, 1)
  );
/** A capped nozzle standing on a vessel whose top is at y. */
const stub = (x: number, y: number, full: boolean, h = 7) => (
  <>
    {box(x - 4.5, y - h, 9, h + 1, UP)}
    {box(x - 7, y - h - 4, 14, 4, LO, 1)}
    {full && <rect x={x - 5} y={y - h - 6.5} width={10} height={2.4} fill={LINE} stroke="none" />}
  </>
);
/** A body flange around a standing vessel. */
const girth = (x: number, y: number, w: number, n: number, full: boolean) => (
  <>
    {box(x, y, w, 5, LO, 1)}
    {full && bolts(x + 5, x + w - 5, y + 2.5, n, 1.7)}
  </>
);
/** A geared motor standing on a vessel: 28 high, its foot at y. */
const motor = (x: number, y: number, full: boolean) => (
  <>
    {shape(`M${x - 6} ${y - 9}h12l4 9h-20z`, UP)}
    {box(x - 9, y - 25, 18, 16, CAST, 2)}
    {full && line(rows(4, x - 5.4, y - 23, 3.6, 0, 'v12'), 1)}
    {box(x - 7, y - 28, 14, 3.5, LO, 1)}
    {full && box(x + 9, y - 21, 5, 7, PLATE, 0.8)}
  </>
);
const ladder = (x: number, y: number, h: number, w = 7) =>
  line(`M${x} ${y}v${h}M${x + w} ${y}v${h}${rows(Math.floor(h / 6), x, y + 4, 0, 6, `h${w}`)}`, 1.1);
/** A surface with a ripple, filled down to y + h. */
const wave = (x: number, y: number, w: number, n: number) => {
  const q = w / n / 2;
  return `M${x} ${y}` + `q${q / 2} -2.6 ${q} 0t${q} 0`.concat(`t${q} 0t${q} 0`.repeat(n - 1));
};
const pool = (x: number, y: number, w: number, h: number, n: number, fill: string, full: boolean) => (
  <g stroke="none">
    <rect x={x} y={y} width={w} height={h} fill={fill} opacity={0.42} />
    {full ? (
      <path d={`${wave(x, y + 4, w, n)}V${y + h}H${x}z`} fill={fill} />
    ) : (
      <rect x={x} y={y + 3} width={w} height={h - 3} fill={fill} />
    )}
  </g>
);
/** Curved blades around a hub. */
const blades = (cx: number, cy: number, r: number, n: number) => {
  let d = '';
  const at = (a: number, k: number) => `${(cx + Math.cos(a) * r * k).toFixed(1)} ${(cy + Math.sin(a) * r * k).toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI - 1.5;
    d += `M${at(a - 0.35, 0.3)}Q${at(a - 0.35, 0.75)} ${at(a + 0.12, 1)}Q${at(a + 0.25, 0.7)} ${at(a + 0.6, 0.3)}z`;
  }
  return d;
};
const feet = (xs: number[], y: number, y2: number, w = 6) =>
  shape(xs.map((x) => `M${x - w / 2} ${y}h${w}V${y2}h${-w}z`).join(''), LO);

// ── the drawings: `f` is full detail; without it, outline and main masses ──

type Draw = (f: boolean) => ReactElement;

const header = (f: boolean) => (
  <>
    {shape('M22 7L37 13V43L22 49z', LIE)}
    {box(8, 5, 15, 46, UP, 3)}
    {f && line('M8 11h15M8 45h15', 1)}
    {f && line('M27 19l5 9l-5 9', 1.6)}
    {f && <rect x={10} y={1.4} width={11} height={3.6} fill={LO} rx={1} />}
    {f && <rect x={10} y={51} width={11} height={3.6} fill={LO} rx={1} />}
    {box(37, 9, 6, 38, f ? HI : LO, 1)}
    {f && line('M40 9v38', 1.1)}
    {f && box(36.2, 11.6, 7, 2.8, LO, 0.8)}
    {f && box(36.2, 41.6, 7, 2.8, LO, 0.8)}
  </>
);

const DRAW: Record<EquipmentSymbol, Draw> = {
  exchanger: (f) => (
    <>
      {shape('M34 61h10v8H34zM92 61h10v8H92z', LO)}
      {f && <path d="M33 74.5h13M90 74.5h13" stroke={LO} strokeWidth={2.6} opacity={0.55} />}
      {box(30, 68, 18, 5, LO, 1)}
      {box(88, 68, 18, 5, LO, 1)}
      {f && bolts(33.5, 44.5, 70.5, 2)}
      {f && bolts(91.5, 102.5, 70.5, 2)}
      {stub(39, 16, f)}
      {stub(97, 16, f)}
      {box(8, 29.7, 9, 16.6, LIE)}
      {box(119, 29.7, 9, 16.6, LIE)}
      {shape('M28 17C17 19 11 27 11 38S17 57 28 59z', LIE)}
      {shape('M108 17C119 19 125 27 125 38S119 57 108 59z', LIE)}
      {box(28, 15, 80, 46, LIE)}
      {f && line('M34 55.5h68', 0.9, DARK)}
      {box(35, 26, 66, 22, DARK, 2.5)}
      {f && line(rows(5, 38, 29.4, 0, 3.8, 'h60'), 1.9, MID)}
      {f && shape('M43 32h3.2v15H43zM55.5 27h3.2v15h-3.2zM68 32h3.2v15H68zM80.5 27h3.2v15h-3.2zM93 32h3.2v15H93z', LO)}
      {f && <rect x={59} y={51} width={18} height={3.2} fill={LINE} stroke="none" />}
      {box(23, 13, 4, 50, HI)}
      {box(27, 13, 4, 50, HI)}
      {box(105, 13, 4, 50, HI)}
      {box(109, 13, 4, 50, HI)}
      {f && box(21, 14.5, 12, 2.8, LO, 0.8)}
      {f && box(21, 58.7, 12, 2.8, LO, 0.8)}
      {f && box(103, 14.5, 12, 2.8, LO, 0.8)}
      {f && box(103, 58.7, 12, 2.8, LO, 0.8)}
      {flange(0, 38, f)}
      {flange(126, 38, f)}
    </>
  ),

  condenser: (f) => (
    <>
      {shape('M24 60h9v16h-9zM103 60h9v16h-9z', LO)}
      {base(16, 80, 104, f)}
      {shape('M20 76h17v4H20zM99 76h17v4H99z', LO)}
      {box(48, 58, 40, 16, LIE, 3)}
      {f && box(55, 63, 26, 6, FILL, 1)}
      {f && <rect x={55.8} y={66} width={24.4} height={2.4} fill={LO} stroke="none" />}
      {shape('M46 4h44l-9 13H55z', UP)}
      {box(43, 1, 50, 4.5, LO, 1)}
      {f && bolts(48, 88, 3.2, 6, 1.6)}
      {box(8, 29.7, 9, 16.6, LIE)}
      {box(119, 29.7, 9, 16.6, LIE)}
      {shape('M112 17C121 20 125 28 125 38S121 56 112 59z', LIE)}
      {box(12, 17, 14, 42, LIE, 2)}
      {box(30, 16, 78, 44, LIE)}
      {box(37, 25, 64, 25, DARK, 2.5)}
      {f && line('M37 29h50a8.5 8.5 0 0 1 0 17H37M37 34h49a3.5 3.5 0 0 1 0 7H37', 1.9, MID)}
      {f && shape('M50 26h3v23h-3zM66 26h3v23h-3zM82 26h3v23h-3z', LO)}
      {f && line('M36 55h66', 0.9, DARK)}
      {box(26, 13, 4, 50, HI)}
      {box(30, 13, 4, 50, HI)}
      {box(105, 13, 4, 50, HI)}
      {box(109, 13, 4, 50, HI)}
      {f && box(24, 14.5, 12, 2.8, LO, 0.8)}
      {f && box(24, 58.7, 12, 2.8, LO, 0.8)}
      {f && box(103, 14.5, 12, 2.8, LO, 0.8)}
      {f && box(103, 58.7, 12, 2.8, LO, 0.8)}
      {flange(0, 38, f)}
      {flange(126, 38, f)}
    </>
  ),

  heater: (f) => (
    <>
      {shape('M30 60h9v9h-9zM69 60h9v9h-9z', LO)}
      {base(20, 68, 68, f)}
      {box(38, 6, 32, 12, PLATE, 1.5)}
      {f && box(43, 9.5, 9, 4.5, LINE, 0.5)}
      {f && bolts(58, 65, 12, 2, 2.6)}
      {box(8, 29.7, 9, 16.6, LIE)}
      {box(91, 29.7, 9, 16.6, LIE)}
      {box(13, 18, 82, 40, LIE, 13)}
      {box(24, 25, 60, 26, FILL, 13)}
      {line('M30 45V34a3.5 3.5 0 0 1 7 0v8a3.5 3.5 0 0 0 7 0v-8a3.5 3.5 0 0 1 7 0v8a3.5 3.5 0 0 0 7 0v-8a3.5 3.5 0 0 1 7 0v8a3.5 3.5 0 0 0 7 0v-8a3 3 0 0 1 6 0v11', 4.4)}
      {f && line('M30 45V34a3.5 3.5 0 0 1 7 0v8a3.5 3.5 0 0 0 7 0v-8a3.5 3.5 0 0 1 7 0v8a3.5 3.5 0 0 0 7 0v-8a3.5 3.5 0 0 1 7 0v8a3.5 3.5 0 0 0 7 0v-8a3 3 0 0 1 6 0v11', 2, MID)}
      {f && line('M22 54.5h64', 0.9, DARK)}
      {flange(0, 38, f)}
      {flange(98, 38, f)}
    </>
  ),

  pump: (f) => (
    <>
      {box(50, 58, 16, 8, LO)}
      {box(44, 15, 32, 43, CAST, 5)}
      {f && line(rows(6, 52, 20, 0, 6.6, 'h20'), 2, MID)}
      {box(71, 18, 9, 37, LIE, 3)}
      {box(48, 2, 15, 12, PLATE, 1)}
      {f && <rect x={51.5} y={5} width={8} height={4.5} fill={LINE} stroke="none" />}
      {shape('M21 58h22l6 9H15z', CAST)}
      {base(3, 66, 79, f)}
      {box(8, 27.7, 8, 16.6, LIE)}
      {box(50, 28.7, 31, 14.6, LIE)}
      <circle cx={32} cy={36} r={25} fill={LIE} />
      <circle cx={32} cy={36} r={19.5} fill={MID} strokeWidth={1.1} />
      <circle cx={32} cy={36} r={15.5} fill={HI} strokeWidth={f ? 0.8 : 1.4} />
      {f && line(rows(1, 32, 13.7, 0, 0, 'h0') + 'M32 58.3h0M9.7 36h0M54.3 36h0M16.2 20.2h0M47.8 20.2h0M16.2 51.8h0M47.8 51.8h0', 2)}
      <path d={blades(32, 36, 14, 6)} fill={DARK} strokeWidth={0.9} />
      <circle cx={32} cy={36} r={4} fill={LO} strokeWidth={1.1} />
      {flange(0, 36, f)}
      {flange(78, 36, f)}
    </>
  ),

  compressor: (f) => (
    <>
      {shape('M24 58h12l3 12H21zM74 50h10l3 20H71z', CAST)}
      {box(44, 56, 22, 14, PLATE, 1)}
      {f && line(rows(4, 47, 59.5, 0, 2.7, 'h16'), 1)}
      {base(10, 70, 88, f)}
      {box(8, 26.7, 10, 16.6, LIE)}
      {box(90, 26.7, 10, 16.6, LIE)}
      {shape('M18 7L90 19V51L18 63z', LIE)}
      {box(13, 5, 7, 60, LIE, 2)}
      {box(88, 16, 6, 38, LIE, 2)}
      {f && line('M31 9.2v51.6M43 11.2v47.6M55 13.2v43.6M67 15.2v39.6M78 17v36', 1)}
      {f && line('M34.5 9.8v50.4M46.5 11.8v46.4M58.5 13.8v42.4M70.5 15.8v38.4', 1, LO)}
      {box(20, 32.5, 68, 5, LO)}
      {f && bolts(25, 83, 35, 9, 1.9)}
      {flange(0, 35, f)}
      {flange(98, 35, f)}
    </>
  ),

  mixer: header,
  splitter: (f) => <g transform="translate(44 0) scale(-1 1)">{header(f)}</g>,

  tank: (f) => (
    <>
      {feet([20, 44, 68], 86, 96)}
      {base(10, 96, 68, f)}
      {stub(30, 14, f)}
      {box(52, 6, 14, 8, UP)}
      {box(49, 3, 20, 4, LO, 1)}
      {f && line('M53 3a6 4 0 0 1 12 0', 1.1)}
      {shape('M8 24C8 14 22 10 44 10S80 14 80 24z', UP)}
      {shape('M8 82C8 89 24 92 44 92S80 89 80 82z', UP)}
      {box(8, 24, 72, 59, UP)}
      {f && line('M8 43h72M8 63h72', 0.9, DARK)}
      {girth(6, 21.5, 76, 9, f)}
      {box(6, 80, 76, 4, LO, 1)}
      <circle cx={36} cy={53} r={9} fill={LO} />
      {f && <circle cx={36} cy={53} r={6} fill={MID} strokeWidth={1} />}
      {f && line('M31 53h10', 1.6)}
      {f && box(61, 34, 4, 38, HI, 2)}
      {f && <rect x={62} y={50} width={2} height={21} fill={LO} stroke="none" />}
      {f && line('M59 36h8M59 70h8', 1.4)}
    </>
  ),

  'agitated-tank': (f) => (
    <>
      {feet([20, 68], 104, 116)}
      {base(10, 116, 68, f)}
      {motor(44, 29, f)}
      {f && stub(19, 34, f, 5)}
      {shape('M8 40C8 32 24 29 44 29S80 32 80 40z', UP)}
      {shape('M8 98C8 107 24 111 44 111S80 107 80 98z', UP)}
      {box(8, 40, 72, 59, UP)}
      {girth(6, 38, 76, 9, f)}
      {box(20, 50, 48, 48, FILL, 3)}
      {pool(20.7, 60, 46.6, 37, 3, LO, f)}
      {line('M44 50v36', 2.6)}
      {shape('M44 79C38 74 30 75 27 78s0 6 4 6c6 0 9-2 13-4c4 2 7 4 13 4c4 0 7-3 4-6s-11-4-17 1z', f ? HI : MID)}
      {f && box(41.5, 77, 5, 8, LO, 1)}
      {f && line('M13 46v46', 0.9, DARK)}
      {f && line('M75 46v46', 0.9, DARK)}
    </>
  ),

  'storage-tank': (f) => (
    <>
      {base(3, 88, 110, f)}
      {box(52, 5, 12, 8, UP)}
      {box(49, 2, 18, 4, LO, 1)}
      {shape('M8 24L52 11h12l44 13z', UP)}
      {f && line('M58 11v13M46 13l-14 11M70 13l14 11', 0.9, DARK)}
      {box(8, 24, 100, 64, UP)}
      {f && line('M8 40h100M8 56h100M8 72h100', 0.9, DARK)}
      {f && line('M38 24v16M72 24v16M24 40v16M58 40v16M90 40v16M38 56v16M72 56v16M24 72v16M90 72v16', 0.7, LO)}
      {box(5, 21, 106, 4.5, LO, 1)}
      {f && line('M30 88L78 25M36 88L84 25', 1.3)}
      {f && line(rows(9, 33.8, 83, 4.95, -6.5, 'h6'), 1.1)}
      {!f && line('M32 88L80 25', 2)}
      {f && line('M71 21v-8h26v8M80 13v8M88 13v8', 1.1)}
      {box(84, 74, 12, 14, LO, 1)}
      {f && line('M93 81v2', 1.4)}
    </>
  ),

  silo: (f) => (
    <>
      {line('M14 88v40M62 88v40', 4.5)}
      {line('M14 88v40M62 88v40', 2, LO)}
      {f && line('M15 100L61 124M61 100L15 124', 1.2)}
      {shape('M8 88H68L45 117H31z', UP)}
      {box(29, 115, 18, 7, LO, 1)}
      {base(6, 128, 64, f)}
      {box(31, 4, 14, 8, UP, 1)}
      {shape('M8 24L31 11H45L68 24z', UP)}
      {box(8, 24, 60, 64, UP)}
      {f && line(rows(7, 8, 32, 0, 8, 'h60'), 0.9, DARK)}
      {f && line(rows(7, 8, 33.6, 0, 8, 'h60'), 0.8, HI)}
      {girth(5, 21, 66, 7, f)}
      {box(5, 86, 66, 5, LO, 1)}
      {f && ladder(50, 26, 60)}
    </>
  ),

  'feed-handling': (f) => (
    <>
      {line('M17 15v42M97 15v42', 5)}
      {line('M17 15v42M97 15v42', 2.6, LO)}
      {base(10, 92, 104, f)}
      {feet([22, 62, 102], 78, 92, 7)}
      {shape('M22 13C30 4 38 9 44 5S60 3 68 6S84 5 92 13z', FILL)}
      {f && line('M31 11l7-4M42 10l8-3M54 9l8-2M65 10l8-1M77 11l7-3M36 12l5-1M58 12l6-2M72 12.5l5-1', 1, DARK)}
      {shape('M12 13H102L74 54H40z', UP)}
      {f && line('M34 13L48 54M57 13v41M80 13L66 54', 0.9, DARK)}
      {box(8, 11, 98, 5, LO, 1)}
      {f && bolts(14, 100, 13.5, 9, 1.7)}
      {box(37, 52, 40, 6, LO, 1)}
      {box(8, 56, 100, 22, LIE, 2)}
      {box(15, 61, 80, 12, DARK, 2)}
      {f && line('M15.7 67h78', 2.2, LO)}
      {f && line(rows(9, 18, 72, 8.5, 0, 'q3-1 4-5t4-5'), 1.9, MID)}
      {box(106, 58, 10, 18, CAST, 2)}
      {f && line('M109 60v14M112.5 60v14', 1)}
    </>
  ),

  conveyor: (f) => (
    <>
      {feet([26, 64, 102], 38, 58, 6)}
      {f && line('M29 44L61 56M67 44L99 56', 1.2)}
      {base(14, 58, 100, f)}
      {shape('M26 21C32 11 40 14 46 9S62 5 70 8S88 9 102 21z', FILL)}
      {f && line('M36 18l8-5M48 17l7-6M60 16l9-4M72 17l7-4M83 18l7-3M54 19l6-1M42 19.5l4-1M76 19.5l6-1', 1, DARK)}
      {box(8, 20, 112, 24, MID, 12)}
      {f && line('M20 23.5h88M20 40.5h88', 1, DARK)}
      {box(20, 27, 88, 10, LIE)}
      {f && bolts(42, 86, 32, 5, 5.5)}
      {f && line('M42 32h0M53 32h0M64 32h0M75 32h0M86 32h0', 3.2, MID)}
      <circle cx={20} cy={32} r={9} fill={LIE} />
      <circle cx={108} cy={32} r={9} fill={LIE} />
      <circle cx={20} cy={32} r={3} fill={DARK} strokeWidth={1} />
      <circle cx={108} cy={32} r={3} fill={DARK} strokeWidth={1} />
    </>
  ),

  mill: (f) => (
    <>
      {feet([20, 76], 80, 91, 9)}
      {base(8, 91, 80, f)}
      {shape('M34 78H62L56 90H40z', UP)}
      {shape('M16 8H80L64 33H32z', UP)}
      {f && line('M36 8L42 33M60 8L54 33', 0.9, DARK)}
      {box(12, 4, 72, 5, LO, 1)}
      {f && bolts(17, 79, 6.5, 7, 1.7)}
      {box(8, 32, 80, 48, PLATE, 2)}
      {box(5, 78, 86, 4, LO, 1)}
      {box(16, 38, 64, 34, FILL, 3)}
      <path d={gear(33.5, 55, 13, 12)} fill={CAST} strokeWidth={1.2} />
      <path d={gear(62.5, 55, 13, 12, 0.5)} fill={CAST} strokeWidth={1.2} />
      <circle cx={33.5} cy={55} r={5} fill={HI} strokeWidth={1.1} />
      <circle cx={62.5} cy={55} r={5} fill={HI} strokeWidth={1.1} />
      {f && bolts(33.5, 62.5, 55, 2, 2.5)}
      {f && bolts(12, 84, 35, 2)}
      {f && bolts(12, 84, 75, 2)}
      {f && line('M44 41l1 4M48 40v5M52 41l-1 4M44 70l1-4M48 71v-5M52 70l-1-4', 1.5, DARK)}
    </>
  ),

  screen: (f) => (
    <>
      {f ? (
        <>
          {line('M15 53.5h14l-14 3.6h14l-14 3.6h14l-14 3.6h14', 1.5)}
          {line('M87 60.5h14l-14 2.7h14l-14 2.7h14', 1.5)}
        </>
      ) : (
        shape('M18 46h8v22h-8zM90 56h8v12h-8z', LO)
      )}
      {box(13, 47, 18, 5, LO, 1)}
      {box(85, 56, 18, 4, LO, 1)}
      {shape('M34 48L84 55L66 68H52z', UP)}
      {base(10, 68, 96, f)}
      {box(46, 3, 24, 13, CAST, 2)}
      {f && line('M50.5 5v9M54.5 5v9M58.5 5v9M62.5 5v9M66.5 5v9', 1)}
      {shape('M48 16h20l5 9H43z', LO)}
      {shape('M8 16L108 28V60L8 48z', PLATE)}
      {shape('M16 25L100 35V43L16 33z', DARK)}
      {f && line('M16 29L100 39', 0.9, MID)}
      {f && line(rows(16, 20.5, 25.6, 5.1, 0.607, 'v7.8'), 0.9, MID)}
      {f && line('M16 41.5L100 51.5', 1, DARK)}
      {shape('M6 13.5L110 26V30.5L6 18z', LO)}
      {f && line(rows(8, 14, 16.7, 12.5, 1.5, 'h0'), 1.7)}
    </>
  ),

  separator: (f) => (
    <>
      {line('M13 58v52M67 58v52', 4.5)}
      {line('M13 58v52M67 58v52', 2, LO)}
      {base(4, 110, 72, f)}
      {shape('M8 54H72L48 96H32z', UP)}
      {f && line('M14.5 66H65.5M21.5 78H58.5', 0.9, DARK)}
      {box(32, 95, 16, 10, UP, 1)}
      {box(29, 94, 22, 4, LO, 1)}
      {box(28, 9, 24, 14, UP)}
      {box(24, 5, 32, 5, LO, 1)}
      {f && bolts(28, 52, 7.5, 4, 1.7)}
      {shape('M8 27C8 21 20 19 40 19S72 21 72 27z', UP)}
      {box(8, 26, 64, 28, UP)}
      {f && line('M22 33c8 4 28 4 38 0M26 41c7 3 22 3 30 0M30 49c5 2 15 2 21 0', 1.5, DARK)}
      {f && line('M56 30l5 3l-5 3', 1.5, DARK)}
      {box(5, 52, 70, 5, LO, 1)}
      {f && bolts(10, 70, 54.5, 8, 1.7)}
    </>
  ),

  column: (f) => (
    <>
      {shape('M16 126H58L62 141H12z', UP)}
      {f && <path d="M32 141v-6a5 5 0 0 1 10 0v6z" fill={DARK} strokeWidth={1.1} />}
      {base(6, 140, 62, f)}
      {stub(37, 10, f, 5)}
      {shape('M14 22C14 12 25 9 37 9S60 12 60 22z', UP)}
      {box(14, 22, 46, 105, UP)}
      {box(26, 28, 22, 92, FILL, 2)}
      {line('M26 38h17M31 50h17M26 62h17M31 74h17M26 86h17M31 98h17M26 110h17', 1.9)}
      {f && line('M43 38v7M31 50v7M43 62v7M31 74v7M43 86v7M31 98v7', 1.3)}
      {f && line('M28 36h13M33 48h13M28 60h13M33 72h13M28 84h13M33 96h13M28 108h13', 1.7, LO)}
      {f && <rect x={26.7} y={113} width={20.6} height={6.3} fill={LO} stroke="none" />}
      {box(12, 20, 50, 4, LO, 1)}
      {box(12, 124, 50, 4, LO, 1)}
      {f && line('M14 44h12M14 71h12M14 98h12M48 44h12M48 71h12M48 98h12', 0.9, DARK)}
    </>
  ),

  scrubber: (f) => (
    <>
      {shape('M16 127H64L68 137H12z', UP)}
      {base(6, 136, 68, f)}
      {box(32, 6, 16, 18, UP)}
      {box(28, 3, 24, 4, LO, 1)}
      {shape('M14 42L32 22H48L66 42z', UP)}
      {box(14, 42, 52, 86, UP)}
      {box(12, 40, 56, 4.5, LO, 1)}
      {f && bolts(17, 63, 42.2, 6, 1.7)}
      {box(22, 49, 36, 74, FILL, 2)}
      {line('M22 55h36', 2.4)}
      {f && line('M29 55v3.5M40 55v3.5M51 55v3.5', 3.6)}
      {f && line('M29 61l-3 7M29 61v7M29 61l3 7M40 61l-3 7M40 61v7M40 61l3 7M51 61l-3 7M51 61v7M51 61l3 7', 1.1, WATER)}
      <rect x={22} y={71} width={36} height={30} fill={f ? HI : LO} strokeWidth={1.2} />
      {f && line('M22 78l7-7M22 85l14-14M22 92l21-21M22 99l28-28M27 101l30-30M34 101l24-24M41 101l17-17M48 101l10-10', 0.9, DARK)}
      {f && line('M58 78l-7-7M58 85l-14-14M58 92l-21-21M58 99l-28-28M53 101l-30-30M46 101l-24-24M39 101l-17-17M32 101l-10-10', 0.9, DARK)}
      {pool(22.7, 109, 34.6, 13.3, 2, WATER, f)}
      {box(12, 125, 56, 4, LO, 1)}
    </>
  ),

  flash: (f) => (
    <>
      {feet([19, 53], 92, 108, 6)}
      {base(8, 108, 56, f)}
      {stub(36, 11, f)}
      {box(32, 100, 8, 5, LO)}
      {shape('M10 30C10 16 22 10 36 10S62 16 62 30z', UP)}
      {shape('M10 84C10 97 22 102 36 102S62 97 62 84z', UP)}
      {box(10, 30, 52, 55, UP)}
      {f && line('M10 30h52M10 85h52', 0.9, DARK)}
      {box(20, 26, 32, 6, f ? HI : LO, 1)}
      {f && line('M23 32l5-6M29 32l5-6M35 32l5-6M41 32l5-6M46 32l5-6', 1)}
      {box(24, 40, 24, 48, FILL, 12)}
      <path d={f ? `${wave(24.7, 66, 22.6, 2)}V76a11.3 11.3 0 0 1-22.6 0z` : 'M24.7 66H47.3V76a11.3 11.3 0 0 1-22.6 0z'} fill={LO} strokeWidth={f ? 1 : 0} />
      {f && line('M30 60v-7M36 58v-9M42 60v-7M28.5 55l1.5-2.5l1.5 2.5M34.5 51l1.5-2.5l1.5 2.5M40.5 55l1.5-2.5l1.5 2.5', 1.1, DARK)}
    </>
  ),

  evaporator: (f) => (
    <>
      {feet([23, 77], 104, 124, 6)}
      {base(10, 124, 80, f)}
      {shape('M24 104H76L58 118H42z', UP)}
      {box(44, 116, 12, 6, LO, 1)}
      {box(36, 7, 28, 12, UP)}
      {box(32, 3, 36, 5, LO, 1)}
      {f && bolts(36, 64, 5.5, 5, 1.7)}
      {shape('M8 28C8 20 26 16 50 16S92 20 92 28z', UP)}
      {box(8, 27, 84, 34, UP)}
      {shape('M8 61H92L78 71H22z', UP)}
      {f && box(37, 35, 26, 18, FILL, 9)}
      {f && line('M44 48c-3-3 3-5 0-9M50 48c-3-3 3-5 0-9M56 48c-3-3 3-5 0-9', 1.2, DARK)}
      {box(22, 71, 56, 33, DARK)}
      {f ? line(rows(9, 27, 72, 5.75, 0, 'v31'), 2.8, MID) : line(rows(5, 28, 72, 11, 0, 'v31'), 4, MID)}
      {girth(18, 69, 64, 8, f)}
      {girth(18, 102, 64, 8, f)}
      {box(5, 25, 90, 4, LO, 1)}
    </>
  ),

  reactor: (f) => (
    <>
      {feet([18, 78], 100, 120, 7)}
      {base(8, 120, 80, f)}
      {motor(48, 29, f)}
      {stub(24, 34, f, 4)}
      {f && stub(72, 34, f, 4)}
      {shape('M12 42C12 32 28 28 48 28S84 32 84 42z', UP)}
      {shape('M12 98C12 110 30 115 48 115S84 110 84 98z', UP)}
      {box(43, 113, 10, 5, LO)}
      {box(12, 42, 72, 57, UP)}
      {box(8, 48, 80, 51, DARK, 2)}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={8} y={51 + i * 8} width={80} height={6} rx={3} fill={LIE} strokeWidth={f ? 1.2 : 1.5} />
      ))}
      {girth(7, 40, 82, 10, f)}
      {f && box(7, 45, 82, 3.5, MID, 1)}
    </>
  ),

  fermentor: (f) => (
    <>
      {feet([20, 76], 118, 132, 6)}
      {base(10, 132, 76, f)}
      {motor(48, 29, f)}
      {stub(23, 35, f, 5)}
      {f && line('M73 33v-9h8v5', 3.4)}
      {f && line('M73 33v-9h8v5', 1.2, MID)}
      {shape('M8 42C8 32 28 28 48 28S88 32 88 42z', UP)}
      {shape('M8 114C8 124 28 128 48 128S88 124 88 114z', UP)}
      {box(8, 41, 80, 74, UP)}
      {girth(5, 38, 86, 10, f)}
      {f && line('M8 114.5h80', 0.9, DARK)}
      {box(22, 49, 52, 70, FILL, 5)}
      {pool(22.7, 60, 50.6, 54, 3, LO, f)}
      {f && <path d="M22.7 113.5h50.6v1a4 4 0 0 1-4 4H26.7a4 4 0 0 1-4-4z" fill={LO} stroke="none" />}
      {line('M48 49v55', 2.6)}
      {box(33, 75, 30, 5, f ? HI : MID, 1)}
      {box(33, 96, 30, 5, f ? HI : MID, 1)}
      {f && line('M37 73v9M42.5 73v9M53.5 73v9M59 73v9M37 94v9M42.5 94v9M53.5 94v9M59 94v9', 1.3)}
      {line('M32 111h32', 2.4)}
      {f && line('M29 105h0M34 88h0M28 80h0M67 104h0M62 87h0M68 78h0M31 70h0M65 69h0M56 90h0M40 89h0M42 68h0', 3.6, LINE)}
      {f && line('M29 105h0M34 88h0M28 80h0M67 104h0M62 87h0M68 78h0M31 70h0M65 69h0M56 90h0M40 89h0M42 68h0', 2, HI)}
    </>
  ),

  'seed-train': (f) => (
    <>
      {box(16, 58, 100, 40, PLATE, 1)}
      {f && line('M16 62h100', 0.9, LO)}
      {vessel(8, 62, 24, 28, f)}
      {vessel(42, 48, 32, 42, f)}
      {vessel(84, 30, 44, 60, f)}
      {f && line('M20 52v-6h15v24h7M58 36v-8h19v28h7', 3.6)}
      {f && line('M20 52v-6h15v24h7M58 36v-8h19v28h7', 1.4, MID)}
      {base(4, 99, 128, f)}
    </>
  ),

  digester: (f) => (
    <>
      {base(3, 96, 126, f)}
      {box(60, 4, 12, 8, LO, 1)}
      {f && <rect x={62.5} y={1.2} width={7} height={2.5} fill={LINE} stroke="none" />}
      {shape('M10 50C14 24 36 10 66 10S118 24 122 50z', LIE)}
      {f && line('M66 10C48 14 38 30 36 50M66 10C84 14 94 30 96 50M66 10V50', 1, DARK)}
      {f && line('M17 33C46 38 86 38 115 33', 0.9, DARK)}
      {box(8, 50, 116, 46, UP)}
      {f && line('M8 64h116M8 80h116', 0.9, DARK)}
      {box(4, 47, 124, 6, LO, 1.5)}
      {f && bolts(11, 121, 50, 14, 1.7)}
      {box(44, 59, 44, 30, FILL, 3)}
      {pool(44.7, 66, 42.6, 22.3, 3, LO, f)}
      {f && line('M52 84h0M59 77h0M66 83h0M72 76h0M79 82h0M63 73h0M82 74h0M52 74h0', 4)}
      {f && line('M52 84h0M59 77h0M66 83h0M72 76h0M79 82h0M63 73h0M82 74h0M52 74h0', 2.2, HI)}
      {f && ladder(105, 40, 56)}
    </>
  ),

  aeration: (f) => (
    <>
      {base(4, 74, 128, f)}
      {f && line('M12 24V9H124V24M12 16.5H124M40 9v15M68 9v15M96 9v15', 1.2)}
      {shape('M8 24H128V74H8z', PLATE)}
      <path d="M15 24H121V67H15z" fill={FILL} strokeWidth={1.2} />
      {pool(15.7, 30, 104.6, 36.4, 6, WATER, f)}
      {line('M24 62H112', 2.6)}
      {f && line('M32 62v-3M50 62v-3M68 62v-3M86 62v-3M104 62v-3', 5)}
      {line(f ? BUBBLES : 'M32 52h0M50 52h0M68 52h0M86 52h0M104 52h0M35 42h0M53 42h0M71 42h0M89 42h0M107 42h0', f ? 2.8 : 5, HI)}
      {box(4, 21, 11.5, 5, LO, 1)}
      {box(120.5, 21, 11.5, 5, LO, 1)}
    </>
  ),

  membrane: (f) => (
    <>
      {line('M26 6v82M94 6v82', 5)}
      {line('M26 6v82M94 6v82', 2.4, LO)}
      {base(8, 88, 104, f)}
      {box(18, 9, 84, 70, DARK)}
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <rect x={20} y={11 + i * 13.5} width={80} height={10} rx={2} fill={LIE} />
          {f && <path d={`M31 ${11 + i * 13.5}v10M89 ${11 + i * 13.5}v10`} strokeWidth={1.1} />}
          {f && <path d={`M58 ${11.7 + i * 13.5}h3v8.6h-3z`} fill={DARK} stroke="none" />}
        </g>
      ))}
      {box(8, 7, 13, 74, UP, 3)}
      {box(99, 7, 13, 74, UP, 3)}
      {box(6, 5, 17, 4, LO, 1)}
      {box(97, 5, 17, 4, LO, 1)}
      {f && box(6, 78, 17, 4, LO, 1)}
      {f && box(97, 78, 17, 4, LO, 1)}
    </>
  ),

  centrifuge: (f) => (
    <>
      {shape('M22 56h14l3 13H19zM74 54h14l3 13H71z', CAST)}
      {base(8, 69, 104, f)}
      {box(8, 24, 16, 22, CAST, 2)}
      {f && line('M11.5 26v18M15 26v18M18.5 26v18', 1)}
      {box(96, 24, 16, 22, LIE, 2)}
      {f && line('M100 24v22', 1)}
      {box(23, 25, 6, 20, LO)}
      {shape('M28 12H74L97 24V46L74 58H28z', LIE)}
      {shape('M35 21H72L89 29.5V40.5L72 49H35z', DARK)}
      {line('M35 35H89', 3, LO)}
      {f && line('M39 48C44 44 40 26 45 22M48 48C53 44 49 26 54 22M57 48C62 44 58 26 63 22M66 48C71 44 67 26 72 22M75 46C79 42 76 29 80 26M83 42C85 40 83 32 86 29.5', 2.2, MID)}
      {!f && line('M42 48V22M54 48V22M66 48V22M78 45V25', 2.6, MID)}
      {f && box(44, 6, 14, 6, LO, 1)}
      {f && shape('M40 58h12v7H40zM60 58h10v7H60z', UP)}
      {f && bolts(32, 32, 16, 1)}
    </>
  ),

  filter: (f) => (
    <>
      {feet([15, 101], 64, 78, 9)}
      {base(6, 78, 104, f)}
      {box(8, 34, 100, 7, LO, 1)}
      {box(80, 21, 16, 42, DARK)}
      {box(8, 14, 16, 56, UP, 1.5)}
      {box(92, 14, 16, 56, UP, 1.5)}
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
        <rect key={i} x={24 + i * 5.6} y={i % 2 ? 19 : 17} width={5.6} height={i % 2 ? 45 : 49} fill={i % 2 ? FILL : MID} strokeWidth={f ? 1.1 : 0.9} />
      ))}
      {box(80, 18, 6, 47, LO, 1)}
      {box(86, 36, 7, 9, HI)}
      {f && line(rows(5, 26.8, 11.5, 11.2, 0, 'v5'), 3)}
      {f && line('M21 9.5H80', 3.6)}
      {f && line('M21 9.5H80', 1.4, MID)}
      {f && bolts(16, 16, 20, 1)}
      {f && bolts(16, 16, 64, 1)}
      {f && bolts(100, 100, 20, 1)}
      {f && bolts(100, 100, 64, 1)}
      {f && line('M24 69.5H86', 2.4, DARK)}
    </>
  ),

  clarifier: (f) => (
    <>
      {feet([14, 126], 50, 80, 7)}
      {feet([42, 98], 62, 80, 6)}
      {base(4, 80, 132, f)}
      {shape('M8 26H132V52L78 74H62L8 52z', LIE)}
      {box(64, 73, 12, 6, LO)}
      <path d="M15 29H125V49L75 69H65L15 49z" fill={FILL} strokeWidth={1.2} />
      <path d={`${f ? wave(15.7, 35, 108.6, 6) : 'M15.7 34H124.3'}V48.5L75 68.3H65L15.7 48.5z`} fill={WATER} stroke="none" />
      {f && <path d="M15.7 49.5L65 68.3H75L124.3 49.5V46L75 63H65L15.7 46z" fill={DARK} stroke="none" opacity={0.6} />}
      {line('M70 22V62', 3)}
      {line('M70 62L26 47M70 62L114 47', 2)}
      {f && line('M62 59.3v4M53 56.2v4M44 53.1v4M35 50v4M78 59.3v4M87 56.2v4M96 53.1v4M105 50v4', 1.5)}
      {box(59, 29, 22, 15, f ? HI : MID, 1)}
      {f && line('M63 32v9M77 32v9', 1, LO)}
      {box(4, 23, 14, 5, LO, 1)}
      {box(122, 23, 14, 5, LO, 1)}
      {box(8, 17, 124, 5, LO, 1)}
      {f && line('M14 17V8H56M84 8H126V17M28 17V8M42 17V8M98 17V8M112 17V8', 1.1)}
      {box(61, 4, 18, 13, CAST, 2)}
      {f && line('M65.5 6v9M70 6v9M74.5 6v9', 1)}
    </>
  ),

  sieve: (f) => (
    <>
      {feet([15, 35, 65, 85], 112, 128, 5)}
      {base(6, 128, 88, f)}
      {line('M25 24V10H75V24M25 117V122H75V117', 5.5)}
      {line('M25 24V10H75V24M25 117V122H75V117', 2.6, MID)}
      {shape('M43 5v10l14-10v10z', LO)}
      {tower(8, f)}
      {tower(58, f)}
    </>
  ),

  dryer: (f) => (
    <>
      {feet([16, 128], 60, 74, 7)}
      {shape('M34 74l4-9h16l4 9zM88 74l4-9h16l4 9z', LO)}
      {[40, 52, 94, 106].map((x) => (
        <circle key={x} cx={x} cy={65} r={4} fill={MID} />
      ))}
      {base(10, 74, 124, f)}
      {box(22, 16, 100, 42, LIE)}
      {f && line('M26 22.5h90M26 52.5h90', 0.9, DARK)}
      {f && line('M58 22l9 7M58 34l9 7M58 46l9 7M78 22l9 7M78 34l9 7M78 46l9 7', 1.3, DARK)}
      {box(41, 12, 10, 50, LIE, 1.5)}
      {box(95, 12, 10, 50, LIE, 1.5)}
      {box(68, 11, 9, 52, LO, 1)}
      {f && line(rows(13, 68, 14, 0, 4, 'h9'), 1.1)}
      {shape('M8 13L24 10V64L8 61z', UP)}
      {box(120, 8, 16, 58, UP, 1.5)}
      {box(123, 1, 10, 8, LO, 1)}
      {f && line('M12 12.5v49M132 8v58', 0.9, DARK)}
    </>
  ),

  'cooling-tower': (f) => (
    <>
      {feet([26, 64, 102], 116, 125, 9)}
      {base(10, 125, 108, f)}
      {f && line('M29 5q-4 4 0 8M36 5q-4 4 0 8M43 5q-4 4 0 8M80 5q-4 4 0 8M87 5q-4 4 0 8M94 5q-4 4 0 8', 0.9)}
      {shape('M22 20H54L58 33H18zM74 20H106L110 33H70z', UP)}
      {box(20, 16, 36, 5, LO, 1)}
      {box(72, 16, 36, 5, LO, 1)}
      {f && line('M25 18.5h26M77 18.5h26', 1.2, DARK)}
      {box(58, 9, 12, 26, UP, 1)}
      {f && box(55, 15, 18, 4, LO, 1)}
      {box(16, 33, 96, 80, FILL)}
      {box(22, 42, 84, 38, HI, 1)}
      {line('M26 48.5H102', 2.4)}
      {f && line('M33 50v2M48.5 50v2M64 50v2M79.5 50v2M95 50v2', 5)}
      {f && line('M33 55l-4 8M33 55v8M33 55l4 8M48.5 55l-4 8M48.5 55v8M48.5 55l4 8M64 55l-4 8M64 55v8M64 55l4 8M79.5 55l-4 8M79.5 55v8M79.5 55l4 8M95 55l-4 8M95 55v8M95 55l4 8', 1.2, WATER)}
      <path d="M22 67H106V80H22z" fill={f ? HI : LO} strokeWidth={1} />
      {f && line(rows(18, 22, 80, 4.2, 0, 'l12.5-12.5') + 'M22 75.8l8.3-8.3M22 71.6l4.1-4.1M97.6 80l8.4-8.4M101.8 80l4.2-4.2', 0.9, DARK)}
      {f ? (
        <>
          <path d="M23 83h26.5v11H23zM51 83h26.5v11H51zM79 83h26.5v11H79z" fill={DARK} strokeWidth={1.2} />
          {line(rows(4, 24, 85.2, 0, 2.3, 'h24.5m3.5 0h24.5m3.5 0h24.5'), 0.9, LO)}
        </>
      ) : (
        box(23, 83, 82, 11, DARK)
      )}
      <rect x={16} y={96} width={96} height={16} fill={HI} />
      {pool(16.7, 97, 94.6, 15, 5, WATER, f)}
      {box(12, 32, 104, 5, LO, 1)}
      {f && bolts(17, 111, 34.5, 10)}
      {box(12, 111, 104, 5, LO, 1)}
      {f && bolts(17, 111, 113.5, 10)}
      {f && line('M12.5 30.5H8.5Q3 30.5 3 36V88M10 36V88' + rows(9, 3, 40, 0, 5.8, 'h7'), 1.3)}
      {box(105, 92.7, 11, 16.6, LIE)}
      {flange(114, 101, f)}
      {box(8, 92.7, 11, 16.6, LIE)}
      {flange(0, 101, f)}
    </>
  ),

  boiler: (f) => (
    <>
      {base(4, 123, 132, f)}
      {feet([18, 70, 122], 116, 123, 10)}
      {shape('M104 5h18l3 46h-24z', UP)}
      {box(101, 2, 24, 5, LO, 1)}
      {f && line('M103 18h20M102.5 32h21', 1, DARK)}
      {line('M30 40V52M44 40V52M58 40V52M72 40V52', 4.5)}
      {f && line('M30 40V52M44 40V52M58 40V52M72 40V52', 1.8, MID)}
      {stub(38, 19, f, 5)}
      {stub(66, 19, f, 5)}
      {box(14, 18, 76, 25, LIE, 11)}
      {f && box(36, 26, 32, 10, HI, 4)}
      {f && pool(37, 28, 30, 7.3, 3, WATER, f)}
      {box(8, 50, 124, 66, PLATE, 1)}
      {f && line('M14 56V110M126 56V110', 0.9, LO)}
      {box(4, 47, 132, 5, LO, 1)}
      {f && bolts(10, 130, 49.5, 13, 1.7)}
      {box(4, 113, 132, 5, LO, 1)}
      {box(18, 59, 56, 47, DARK, 2)}
      {f && line('M22 60v45M27 60v45M65 60v45M70 60v45', 1.8, LO)}
      {shape('M46 66C52 74 60 80 59 91C58 99 53 102 46 102S34 99 33 91C32 84 37 81 39 75C41 78 42 80 43 82C46 77 47 72 46 66z', HI)}
      {f && shape('M46 84C49 88 52 90 51 95C50 99 48 100 46 100S41 99 41 95C41 91 45 89 46 84z', MID)}
      {f ? (
        <>
          {box(82, 59, 42, 18, DARK, 1)}
          {line(rows(5, 83, 62, 0, 3, 'h40'), 1, LO)}
          {box(82, 83, 42, 23, FILL, 1.5)}
          {box(87, 87.5, 13, 9, LINE, 0.5)}
          {line('M107 90h0M113 90h0M119 90h0M107 97h0M113 97h0M119 97h0', 3)}
        </>
      ) : (
        box(82, 59, 42, 47, FILL, 1)
      )}
    </>
  ),

  chiller: (f) => (
    <>
      {feet([24, 108], 78, 88, 12)}
      {base(10, 88, 112, f)}
      {shape('M34 24v10h12v-10zM86 20v14h12V20z', UP)}
      {box(28, 6, 34, 19, CAST, 3)}
      {f && line('M33 8v15M37.5 8v15M42 8v15M46.5 8v15M51 8v15', 1)}
      <circle cx={78} cy={17} r={14} fill={LIE} />
      <circle cx={78} cy={17} r={8.5} fill={MID} strokeWidth={1.1} />
      {f && <path d={blades(78, 17, 7.5, 6)} fill={DARK} strokeWidth={0.6} />}
      {box(20, 32, 92, 23, LIE, 1)}
      {box(20, 55, 92, 23, LIE, 1)}
      {f && line('M24 50h84M24 74h84', 0.9, DARK)}
      {f && line('M56 32v23M60 32v23M56 55v23M60 55v23', 1.1)}
      {box(8, 32, 9, 23, UP, 2.5)}
      {box(8, 55, 9, 23, UP, 2.5)}
      {box(115, 32, 9, 23, UP, 2.5)}
      {box(115, 55, 9, 23, UP, 2.5)}
      {box(16, 30, 5, 50, LO, 1)}
      {box(111, 30, 5, 50, LO, 1)}
      {f && line(rows(8, 18.5, 34, 0, 6, 'h0') + rows(8, 113.5, 34, 0, 6, 'h0'), 1.7)}
      {box(70, 37, 32, 36, PLATE, 1.5)}
      {f && <rect x={75} y={42} width={14} height={9} fill={LINE} stroke="none" />}
      {f && line('M94 44h0M94 49h0', 3)}
      {f && line('M75 58h22M75 62.5h22M75 67h22', 1.1, DARK)}
    </>
  ),

  'water-package': (f) => (
    <>
      {base(4, 94, 124, f)}
      {box(18, 28, 66, 58, FILL)}
      {softener(8, f)}
      {softener(43, f)}
      {f && line('M23 20V11H94V24M58 20V11', 4.5)}
      {f && line('M23 20V11H94V24M58 20V11', 1.9, MID)}
      {box(80, 24, 44, 70, PLATE, 1.5)}
      {box(77, 22, 50, 4, LO, 1)}
      {box(86, 32, 32, 22, HI, 1.5)}
      {pool(86.7, 38, 30.6, 15.3, 2, WATER, f)}
      {f && <rect x={86} y={32} width={32} height={22} rx={1.5} fill="none" />}
      {f && box(86, 60, 13, 28, FILL, 1)}
      {f && line('M96 72v5', 1.6)}
      {f && line('M105 63h0M112 63h0', 3.4)}
      {f && line('M104 71h13M104 75h13M104 79h13M104 83h13', 1.1, DARK)}
    </>
  ),

  package: (f) => (
    <>
      {base(4, 82, 108, f)}
      {feet([20, 58, 96], 76, 83, 10)}
      {f && line('M18 12a4 4 0 0 1 8 0M90 12a4 4 0 0 1 8 0', 1.8)}
      {box(8, 14, 100, 62, PLATE, 1.5)}
      {box(4, 11, 108, 6, LO, 1.5)}
      {f && bolts(10, 106, 14, 11, 1.7)}
      {box(4, 73, 108, 5, LO, 1)}
      {box(16, 24, 30, 40, DARK, 1)}
      {f && line(rows(9, 17, 28, 0, 4, 'h28'), 1.3, LO)}
      {box(54, 24, 22, 49, FILL, 1)}
      {f && line('M58 29h14v13H58z', 1)}
      {f && line('M72 50v6', 2)}
      {f && line('M55 34h-2M55 62h-2', 2.2)}
      {box(83, 26, 18, 20, HI, 1)}
      {f && <rect x={86} y={29} width={12} height={7} fill={LINE} stroke="none" />}
      {f && line('M88 41h0M92 41h0M96 41h0', 2.6)}
      {f && line('M83 54h18M83 58h18M83 62h18', 1.1, DARK)}
    </>
  ),

  unknown: (f) => (
    <>
      <rect x={8} y={6} width={72} height={68} rx={5} fill={FILL} strokeDasharray={f ? '5.5 4.5' : '8 6'} />
    </>
  ),
};

/** Teeth around a wheel. */
function gear(cx: number, cy: number, r: number, n: number, turn = 0) {
  let d = '';
  for (let i = 0; i < n * 4; i++) {
    const a = ((i / 4 + turn) / n) * 2 * Math.PI;
    const k = i % 4 < 2 ? r : r * 0.8;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * k).toFixed(1)} ${(cy + Math.sin(a) * k).toFixed(1)}`;
  }
  return `${d}z`;
}

/** One stirred vessel of a seed train: x and y its shell's corner. */
function vessel(x: number, y: number, w: number, h: number, f: boolean) {
  const c = x + w / 2;
  const e = w * 0.16;
  return (
    <>
      {feet([x + w * 0.2, x + w * 0.8], y + h, 99, 4)}
      {box(c - 5, y - e - 11, 10, 8, CAST, 1.5)}
      {box(c - 3, y - e - 3.5, 6, 4, LO)}
      {shape(`M${x} ${y}C${x} ${y - e} ${x + w * 0.25} ${y - e} ${c} ${y - e}S${x + w} ${y - e} ${x + w} ${y}z`, UP)}
      {shape(`M${x} ${y + h}C${x} ${y + h + e} ${x + w * 0.25} ${y + h + e} ${c} ${y + h + e}S${x + w} ${y + h + e} ${x + w} ${y + h}z`, UP)}
      {box(x, y, w, h, UP)}
      {box(x - 1.5, y - 1.5, w + 3, 4, LO, 1)}
      {box(c - w * 0.19, y + 8, w * 0.38, h - 14, FILL, w * 0.12)}
      {f && line(`M${c} ${y + 8}v${h - 20}M${c - w * 0.11} ${y + h - 13}h${w * 0.22}`, 1.5)}
    </>
  );
}

/** One bed of a molecular sieve. */
function tower(x: number, f: boolean) {
  return (
    <>
      {shape(`M${x} 38C${x} 27 ${x + 8} 22 ${x + 17} 22S${x + 34} 27 ${x + 34} 38z`, UP)}
      {shape(`M${x} 104C${x} 114 ${x + 8} 118 ${x + 17} 118S${x + 34} 114 ${x + 34} 104z`, UP)}
      {box(x, 38, 34, 67, UP)}
      {box(x - 2, 36, 38, 4, LO, 1)}
      {box(x - 2, 102, 38, 4, LO, 1)}
      {box(x + 8, 46, 18, 50, f ? DARK : FILL, 2)}
      {f ? (
        <>
          {line(rows(8, x + 11, 50, 0, 6, 'h0m4 0h0m4 0h0m4 0h0'), 3.2, MID)}
          {line(rows(7, x + 13, 53, 0, 6, 'h0m4 0h0m4 0h0'), 3.2, LO)}
        </>
      ) : (
        <rect x={x + 9} y={52} width={16} height={43} fill={LO} stroke="none" />
      )}
    </>
  );
}

/** One resin vessel of a water package. */
function softener(x: number, f: boolean) {
  return (
    <>
      {feet([x + 6, x + 24], 84, 94, 5)}
      {box(x + 10, 17, 10, 8, LO, 1)}
      {shape(`M${x} 34C${x} 26 ${x + 6} 23 ${x + 15} 23S${x + 30} 26 ${x + 30} 34V80C${x + 30} 87 ${x + 24} 90 ${x + 15} 90S${x} 87 ${x} 80z`, UP)}
      {box(x - 1.5, 33, 33, 4, LO, 1)}
      {box(x - 1.5, 77, 33, 4, LO, 1)}
      {f && <circle cx={x + 15} cy={50} r={6} fill={HI} strokeWidth={1.2} />}
      {f && line(`M${x + 15} 50l3-3`, 1.3)}
      {f && line(`M${x + 1} 64h28`, 0.9, DARK)}
    </>
  );
}

const BUBBLES = [32, 50, 68, 86, 104].map((x) => `M${x} 55h0M${x + 4} 50h0M${x - 3} 48h0M${x + 1} 43h0M${x + 6} 41h0M${x - 4} 39h0`).join('');

// ── marks: a flat silhouette in the current colour, for a list or a far view ──

const MARK: Record<EquipmentSymbol, string> = {
  exchanger: 'M30 14A20 25 0 0 0 30 64zM38 14H98V64H38zM106 14A20 25 0 0 1 106 64zM44 0H60V9H44zM76 0H92V9H76zM0 31H8V47H0zM128 31H136V47H128z',
  condenser: 'M40 0H96L84 14H52zM10 19H28V63H10zM36 19H102V63H36zM110 19A18 22 0 0 1 110 63zM48 70H88V88H48z',
  heater: 'M34 8H74A30 30 0 0 1 74 68H34A30 30 0 0 1 34 8zM22 24H50V44H58V24H86V52H78V32H66V52H42V32H30V52H22z',
  pump: `${ring(36, 38, 32)}${ring(36, 38, 13)}M66 30H88V46H66zM14 66H58V74H14z`,
  compressor: 'M10 4L98 22V58L10 76zM30 22V58H38V22zM54 28V52H62V28z',
  mixer: 'M4 4H18V22L40 22V34L18 34V52H4z',
  splitter: 'M40 4H26V22L4 22V34L26 34V52H40z',
  tank: 'M8 26C8 12 24 8 44 8S80 12 80 26V80C80 90 64 94 44 94S8 90 8 80zM28 0H42V8H28z',
  'agitated-tank': 'M34 0H54V18H34zM8 40C8 28 24 24 44 24S80 28 80 40V108C80 118 64 122 44 122S8 118 8 108zM39 40V80H18V92H70V80H49V40z',
  'storage-tank': 'M58 4L114 30H2zM8 38H108V92H8z',
  silo: 'M38 4L70 24H6zM6 30H70V86H6zM10 92H66L46 122V134H30V122z',
  'feed-handling': 'M6 8H112L78 54H40zM6 62H118V80H6zM16 84H28V100H16zM96 84H108V100H96z',
  conveyor: `M20 20H108A14 14 0 0 1 108 48H20A14 14 0 0 1 20 20zM24 28V40H104V28zM34 14Q64 -8 94 14zM28 54H38V68H28zM90 54H100V68H90z`,
  mill: `M12 4H84L66 28H30zM8 34H88V94H8z${ring(30, 64, 14)}${ring(66, 64, 14)}`,
  screen: 'M4 8L112 26V50L4 32zM20 21V25L96 37.5V33.5zM18 42L30 44V76H18zM86 53L98 55V76H86z',
  separator: 'M28 2H52V16H28zM6 22H74V52H6zM6 58H74L50 104V118H30V104z',
  column: 'M14 24A23 20 0 0 1 60 24V146H14zM22 40V48H46V40zM28 66V74H52V66zM22 92V100H46V92zM28 118V126H52V118z',
  scrubber: 'M30 2H50V20L68 42V142H12V42L30 20zM22 66V74H58V66zM22 86V94H58V86zM22 106V114H58V106z',
  flash: 'M30 0H42V8H30zM8 40A28 28 0 0 1 64 40V80A28 28 0 0 1 8 80zM17 58V68H55V58z',
  evaporator: 'M36 0H64V12H94V56L78 66V72H22V66L6 56V12H36zM22 80H32V108H22zM45 80H55V108H45zM68 80H78V108H68zM22 114H78L60 130H40z',
  reactor: 'M38 0H58V18H38zM12 44C12 30 28 24 48 24S84 30 84 44zM6 50H90V60H6zM6 68H90V78H6zM6 86H90V96H6zM12 104H84C84 118 66 124 48 124S12 118 12 104z',
  fermentor: `M38 0H58V18H38zM8 42C8 28 28 24 48 24S88 28 88 42V120C88 132 68 136 48 136S8 132 8 120z${ring(32, 104, 9)}${ring(60, 88, 9)}${ring(40, 64, 9)}`,
  'seed-train': 'M8 68Q20 58 32 68V102H8zM42 50Q58 38 74 50V102H42zM84 26Q106 10 128 26V102H84z',
  digester: 'M8 46A58 42 0 0 1 124 46zM4 54H128V100H4z',
  aeration: `M4 20H18V66H118V20H132V80H4z${ring(38, 50, 7)}${ring(68, 50, 7)}${ring(98, 50, 7)}${ring(52, 30, 7)}${ring(84, 30, 7)}`,
  membrane: 'M4 6H18V90H4zM102 6H116V90H102zM24 10H96V24H24zM24 32H96V46H24zM24 54H96V68H24zM24 76H96V90H24z',
  centrifuge: 'M4 26H18V50H4zM26 10H76L112 28V48L76 66H26zM40 32V44H92V32zM18 72H102V80H18z',
  filter: 'M4 8H20V72H4zM96 8H112V72H96zM28 14H38V66H28zM45 14H55V66H45zM62 14H72V66H62zM79 14H89V66H79zM4 78H112V86H4z',
  clarifier: 'M58 0H82V12H136V22H4V12H58zM4 30H136V50L82 84H58L4 50z',
  sieve: 'M4 40A20 20 0 0 1 44 40V110A20 20 0 0 1 4 110zM56 40A20 20 0 0 1 96 40V110A20 20 0 0 1 56 110zM18 2H82V14H70V14H30V14H18z',
  dryer: 'M2 4H20V68H2zM124 4H142V68H124zM26 18H42V8H56V18H88V8H102V18H118V54H102V64H88V54H56V64H42V54H26zM36 72H62V82H36zM82 72H108V82H82z',
  'cooling-tower': 'M20 2H56L60 24H16zM68 2H104L108 24H64zM8 32H116V104H8zM22 46V56H102V46zM22 70V80H102V70zM8 112H116V130H8z',
  boiler: 'M102 0H124V48H102zM14 16H90V40H14zM4 54H136V130H4zM46 66C54 78 66 86 64 102C62 114 54 118 46 118S30 114 28 102C27 90 36 86 38 78C42 82 44 78 46 66z',
  chiller: `${ring(80, 18, 18)}${ring(80, 18, 7)}M20 8H56V28H20zM4 40H128V60H4zM4 68H128V88H4z`,
  'water-package': 'M6 24Q22 4 38 24V98H6zM46 24Q62 4 78 24V98H46zM86 14H128V98H86zM95 40V58H119V40z',
  package: 'M4 8H112V80H4zM16 22V32H48V22zM16 40V50H48V40zM16 58V68H48V58zM64 22V68H96V22zM4 84H112V92H4z',
  unknown: 'M8 6H30V14H16V28H8zM40 6H48V14H40zM58 6H80V28H72V14H58zM72 38H80V44H72zM80 52V74H58V66H72V52zM40 66H48V74H40zM30 74H8V52H16V66H30zM8 38H16V44H8z',
};

const drawn = new Map<string, ReactElement>();
function draw(symbol: EquipmentSymbol, detail: EquipmentDetail): ReactElement {
  const key = `${detail}:${symbol}`;
  let g = drawn.get(key);
  if (!g) {
    g =
      detail === 'mark' ? (
        <path d={MARK[symbol]} fill="currentColor" fillRule="evenodd" />
      ) : (
        <g stroke={LINE} strokeWidth={detail === 'full' ? 1.3 : 2} strokeLinejoin="round" strokeLinecap="round">
          {DRAW[symbol](detail === 'full')}
        </g>
      );
    drawn.set(key, g);
  }
  return g;
}

/** One symbol, drawn from 0,0 in its own box; it goes inside an svg that also holds <EquipmentDefs>. */
export const Equipment = memo(function Equipment({ symbol, detail = 'full' }: { symbol: EquipmentSymbol; detail?: EquipmentDetail }) {
  return draw(symbol, detail);
});

/** The mark on its own, for a list or a search result. */
export const EquipmentMark = memo(function EquipmentMark({ symbol, size = 18 }: { symbol: EquipmentSymbol; size?: number }) {
  const { w, h } = EQUIPMENT[symbol];
  return (
    <svg width={size} height={size} viewBox={`0 0 ${w} ${h}`} aria-hidden focusable="false">
      {draw(symbol, 'mark')}
    </svg>
  );
});

// How far a wall stands in from the box's edge, on the left and the right; 0 where the drawing has a flanged end of its own.
const WALL: Partial<Record<EquipmentSymbol, [number, number]>> = {
  pump: [0, 0],
  compressor: [0, 0],
  exchanger: [0, 0],
  condenser: [0, 0],
  heater: [0, 0],
  'cooling-tower': [0, 0],
  mixer: [8, 0],
  splitter: [0, 8],
  column: [14, 14],
  scrubber: [14, 14],
  flash: [10, 10],
  conveyor: [10, 10],
};

const flanges = (x: number, dir: 1 | -1, wall: number, ys: number[], full: boolean) => {
  let h = 11;
  const at = [...ys].sort((a, b) => a - b);
  for (let i = 1; i < at.length; i++) h = Math.min(h, Math.max(5, at[i] - at[i - 1] - 0.5));
  const neck = Math.min(7, h - 2);
  const rect = (y: number, from: number, to: number, tall: number) =>
    `M${x + dir * from} ${y - tall / 2}H${x + dir * to}V${y + tall / 2}H${x + dir * from}z`;
  return (
    <>
      <path d={at.map((y) => rect(y, 3, wall, neck)).join('')} fill={full ? HI : MID} strokeWidth={1.2} />
      <path d={at.map((y) => rect(y, 0.6, full ? 3.2 : 4, h)).join('')} fill={LO} strokeWidth={1.2} />
      {full && <path d={at.map((y) => rect(y, 3.2, 5.8, h)).join('')} fill={LO} strokeWidth={1.2} />}
    </>
  );
};

/**
 * A flange for each pipe that meets a wall, laid over the drawing: `left` and
 * `right` are the pipes' heights in the symbol's own box. It draws nothing on a
 * side where the symbol has a flanged end of its own.
 */
export const EquipmentNozzles = memo(function EquipmentNozzles({
  symbol,
  detail = 'full',
  left = [],
  right = [],
}: {
  symbol: EquipmentSymbol;
  detail?: EquipmentDetail;
  left?: number[];
  right?: number[];
}) {
  if (detail === 'mark' || symbol === 'unknown') return null;
  const [l, r] = WALL[symbol] ?? [8, 8];
  const full = detail === 'full';
  return (
    <g stroke={LINE} strokeLinejoin="round">
      {l > 0 && left.length > 0 && flanges(0, 1, l, left, full)}
      {r > 0 && right.length > 0 && flanges(EQUIPMENT[symbol].w, -1, r, right, full)}
    </g>
  );
});
