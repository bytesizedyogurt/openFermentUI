// A stream cut open: a length of pipe whose window holds its constituents, each as large as its share. A schematic: the
// record gives a stream its flow and its state, and no pipe.
import { useEffect, useId, useRef, useState } from 'react';
import { streamRef, type FlowsheetSheet } from '@/lib/sheet';
import { plural, phaseWords } from '../../format';
import { useSheet } from '../../state';
import { useScale } from '../store';
import type { Schematic } from '../types';
import { button, GROUND, DARK, HI, INK, LINE, LO, MID, mono, short, SOFT, VIOLET, WATER, wide } from './ink';
import { list, nr, str } from './read';
import { Plate, plateHeight, useReadings } from './Plate';
import { pack } from './treemap';

interface Part {
  component: string;
  ref: string | null;
  share: number;
  phases: string[];
  structured: boolean;
  /** How many constituents stand gathered in it. */
  gathered: number;
}

const FLOOR = 0.01;

export const percent = (s: number) => `${s >= 0.1 ? (s * 100).toFixed(1) : +(s * 100).toPrecision(2)} %`;

/** A liquid stands in water's own blue, a solid in steel, a gas in light; the name of the phase stands in the key. */
const LIQUID = `color-mix(in srgb, ${WATER} 26%, ${GROUND})`;
const SOLID = `color-mix(in srgb, ${MID} 72%, ${GROUND})`;
const TONE: Record<string, string> = { l: LIQUID, L: LIQUID, s: SOLID, S: SOLID, g: GROUND };

const byShare = (a: Part, b: Part) => b.share - a.share;
const gathering = (n: number, share: number): Part => ({ component: `${n} more`, ref: null, share, phases: [], structured: false, gathered: n });
const sum = (of: Part[]) => of.reduce((s, x) => s + x.share, 0);

/** The constituents the service's cut gathers, as the sheet lists them for the stream: a component in two phases is one. */
function gatheredIn(sheet: FlowsheetSheet | null, ref: string, moles: boolean, shown: Part[]): Part[] {
  const all = new Map<string, Part>();
  for (const f of sheet?.streams.find((x) => streamRef(x.key) === ref)?.composition ?? []) {
    const share = (moles ? f.molFraction : f.massFraction) ?? 0;
    if (!(share > 0) || shown.some((x) => x.component === f.component)) continue;
    const was = all.get(f.component);
    all.set(f.component, { component: f.component, ref: `${ref}:component.${f.component}`, share: share + (was?.share ?? 0), phases: [...(was?.phases ?? []), ...(f.phase ? [f.phase] : [])], structured: false, gathered: 0 });
  }
  return [...all.values()].sort(byShare);
}

/** The gathered ones in cuts of their own: each shows what makes a hundredth of it or more, and gathers the rest again. */
function cutsOf(rest: Part[]): Part[][] {
  const cuts: Part[][] = [];
  for (let left = rest; left.length; ) {
    const floor = sum(left) * FLOOR;
    const n = left.filter((x) => x.share >= floor).length;
    // One left over takes no more room than its own name.
    const last = left.length - n <= 1;
    cuts.push(last ? left : [...left.slice(0, n), gathering(left.length - n, sum(left.slice(n)))]);
    left = last ? [] : left.slice(n);
  }
  return cuts;
}

export function StreamCut(p: Schematic) {
  const d = p.stop.data as Record<string, unknown>;
  const { w, h } = p.size;
  const moles = str(d.basis) === 'mol';
  const loading = useScale((s) => s.loading);
  const [over, setOver] = useState<string | null>(null);
  const readings = useReadings(p.stop.facts);
  const id = useId();

  const rest = nr(d.rest) ?? 0;
  // A constituent chosen from among the gathered ones comes beside the large ones too. It is drawn once, among its own.
  const least = rest > 0 ? (nr(d.floor) ?? FLOOR) : 0;
  const main: Part[] = list(d.parts)
    .map((r) => ({
      component: str(r.component) ?? '',
      ref: str(r.ref),
      share: nr(moles ? r.molShare : r.massShare) ?? 0,
      phases: Array.isArray(r.phases) ? r.phases.filter((x): x is string => typeof x === 'string') : [],
      structured: r.structured === true,
      gathered: 0,
    }))
    .filter((x) => x.share > 0 && x.share >= least)
    .sort(byShare);
  const ref = str(d.ref) ?? '';
  const name = str(d.label) ?? p.stop.label;
  const sheet = useSheet((s) => s.sheet);
  const under = rest > 0 ? gatheredIn(sheet, ref, moles, main) : [];
  const small = cutsOf(under);
  if (rest > 0) main.push(under.length > 0 && under.length !== rest ? gathering(under.length, sum(under)) : gathering(rest, nr(d.restShare) ?? 0));
  // How far into the gathered ones the window stands: first where the constituent of this ladder is.
  const [stepped, setStepped] = useState<number | null>(null);
  const chosen = str(d.chosen);
  const level = Math.min(small.length, stepped ?? small.findIndex((c) => c.some((x) => x.component === chosen)) + 1);
  const parts = level ? small[level - 1] : main;
  const here = useRef<SVGGElement>(null);
  // The area or the button that was pressed goes away with the step, so the focus moves to its counterpart.
  const was = useRef(level);
  useEffect(() => {
    if (stepped !== null && was.current !== level) here.current?.querySelector<SVGGElement>(level > was.current ? '[data-testid=stream-wider]' : '[data-gathered]')?.focus();
    was.current = level;
  }, [level, stepped]);

  /** Into one constituent: the ladder's own, or the ladder of the one chosen. */
  const enter = (x: Part) => {
    const own = p.ladder.stops.find((s) => s.view === 'constituent' && (s.data as { constituent?: { id?: string } }).constituent?.id === x.component);
    if (own) p.go(own.id);
    else if (x.ref) void useScale.getState().open({ ref: x.ref, path: 'contents', stop: 'constituent' });
  };
  const others = list(d.others).map((o) => ({ ref: str(o.ref) ?? '', label: str(o.label) ?? '', into: str(o.direction) === 'in' })).filter((o) => o.ref);

  // The pipe: a flange at each end, its wall above and under the window. On a low glass its wall and its air are thin.
  const plate = plateHeight(readings, w);
  const low = h - plate < 260;
  const y0 = plate + (others.length || level ? (low ? 46 : 56) : low ? 14 : 28);
  const [flange, band] = low ? [11, 8] : [15, 19];
  const inset = flange + (low ? 10 : 24);
  /** The pipe with `under` lines of names beneath it, and what those lines have to name. */
  const cutOver = (under: number) => {
    const y1 = h - (low ? 32 : 50) - under * 18;
    const box = { x: inset, y: y0 + band, w: w - 2 * inset, h: y1 - y0 - 2 * band };
    const tiles = pack(parts, box.x, box.y, box.w, box.h);
    const left = tiles.filter(({ part, w: tw, h: th }) => { const f = fitOf(part, tw - 2.2, th - 2.2, 1); return !f.both && !f.row; });
    return { y1, box, tiles, left, lines: nameLines(left.map((x) => x.part), w) };
  };
  // A name taken out of the pipe takes a line under it, which leaves the areas lower, so it is worked out until it stands.
  let cut = cutOver(0);
  for (let i = 0; i < 4 && cut.lines.length; i++) {
    const next = cutOver(cut.lines.length);
    if (next.lines.length <= cut.lines.length) {
      cut = next;
      break;
    }
    cut = next;
  }
  const { y1, box, tiles } = cut;
  const rim = low ? 5 : 13;
  const letters = new Map(cut.lines.flat().flatMap((x) => (x.letter ? [[x.part.component, x.letter] as const] : [])));
  return (
    <g data-testid="stream-cut" data-level={level} ref={here} opacity={loading ? 0.6 : 1}>
      <defs>
        <Round id={`${id}pipe`} at={[[0, LO], [0.04, MID], [0.08, HI], [0.14, MID], [0.88, MID], [1, LO]]} />
        <Round id={`${id}flange`} at={[[0, LO], [0.12, MID], [0.3, HI], [0.42, HI], [0.75, MID], [1, LO]]} />
        <pattern id={`${id}many`} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0V8" stroke={LO} strokeWidth={1.2} />
        </pattern>
      </defs>
      <Plate readings={readings} w={w} />
      {level ? (
        <Back y={plate + 8} to={level === 1 ? `All of ${name}` : 'The larger ones'} go={() => setStepped(level - 1)}>
          {`${plural(parts.reduce((n, x) => n + (x.gathered || 1), 0), 'constituent')}, ${percent(sum(parts))} of ${name} together`}
        </Back>
      ) : (
        others.length > 0 && <Others list={others} y={plate + 8} w={w} />
      )}

      <g stroke={LINE} strokeWidth={1.4} strokeLinejoin="round">
        <rect x={flange + 2} y={y0} width={w - 2 * flange - 4} height={y1 - y0} fill={`url(#${id}pipe)`} />
        {[0, w - flange].map((x) => (
          <g key={x}>
            <rect x={x} y={y0 - rim} width={flange} height={y1 - y0 + 2 * rim} rx={2} fill={`url(#${id}flange)`} />
            <path d={`M${x + flange / 2} ${y0 - rim}V${y1 + rim}`} strokeWidth={1} />
            {!low && [y0 - 11, y1 + 3].map((y) => (
              <rect key={y} x={x - 3} y={y} width={flange + 6} height={8} rx={1.5} fill={DARK} strokeWidth={1} />
            ))}
          </g>
        ))}
        <rect x={box.x - 3} y={box.y - 3} width={box.w + 6} height={box.h + 6} rx={3} fill={DARK} />
      </g>

      {tiles.map(({ part, x, y, w: tw, h: th }) => (
        <Cell
          key={part.component}
          part={part}
          box={{ x: x + 1.1, y: y + 1.1, w: Math.max(0.6, tw - 2.2), h: Math.max(0.6, th - 2.2) }}
          zoom={p.zoom}
          seen={p.seen}
          basis={moles ? 'of the moles' : 'by mass'}
          many={`url(#${id}many)`}
          letter={letters.get(part.component) ?? null}
          lit={over === part.component}
          light={(on) => {
            setOver((o) => (on ? part.component : o === part.component ? null : o));
            // It stays the one in hand as the pointer goes on to the notice that names it.
            if (on) useScale.setState({ facing: part.ref && !part.gathered ? { name: part.component, enter: () => enter(part) } : null });
          }}
          enter={part.gathered ? (small.length > level ? () => setStepped(level + 1) : null) : part.ref ? () => enter(part) : null}
        />
      ))}
      {tiles.length === 0 && (
        <g>
          <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={2} fill={GROUND} />
          <text x={w / 2} y={(y0 + y1) / 2 + 5} textAnchor="middle" fontSize={14} fill={INK}>The record states no shares of the whole stream.</text>
        </g>
      )}
      <g data-testid="stream-names">
        {cut.lines.map((line, n) =>
          line.map(({ part, x, letter, name: said }) => (
            <text key={part.component} x={x} y={y1 + rim + 18 + n * 18} fontSize={12.5} fill={INK}>
              {letter && <tspan fontWeight={700}>{`${letter} `}</tspan>}
              {said} <tspan style={mono}>{percent(part.share)}</tspan>
            </text>
          )),
        )}
      </g>
      {tiles.length > 0 && <Key y={h - (low ? 3 : 14)} w={w} parts={parts} moles={moles} within={level > 0} lit={parts.find((x) => x.component === over) ?? null} />}
    </g>
  );
}

function Round({ id, at }: { id: string; at: [number, string][] }) {
  return (
    <linearGradient id={id} x1={0} x2={0} y1={0} y2={1}>
      {at.map(([o, c]) => (
        <stop key={o} offset={o} style={{ stopColor: c }} />
      ))}
    </linearGradient>
  );
}

/** How a name and a share stand in an area `w` by `h` at one magnification: one over the other, in a row, the name alone, or neither. */
function fitOf(part: Part, w: number, h: number, z: number) {
  const [name, share] = [part.component, percent(part.share)];
  const pad = (Math.min(w, h) * z < 74 ? 6 : 10) / z;
  const small = (part.share > 0.3 ? 15 : 12.5) / z;
  // A name a little too long for its area is set a little smaller, down to 11 px.
  const full = (part.share > 0.3 ? 20 : 13) / z;
  const size = Math.max(11 / z, Math.min(full, h / 1.4, (full * (w - 2 * pad - 1 / z)) / wide(name, full, false, 600)));
  const [nameW, shareW] = [wide(name, size, false, 600), wide(share, small, true)];
  const room = w - 2 * pad;
  const both = h > pad + size + small * 1.7 && Math.max(nameW, shareW) < room;
  const row = !both && h > size * 1.3 && nameW + shareW + 14 / z < room;
  const alone = !both && !row && h > size * 1.3 && nameW < room;
  return { name, share, pad, small, size, nameW, shareW, room, both, row, alone };
}

/** The constituents whose areas are too small for their words, in lines under the pipe: by a letter where the area has no
 *  room for the name itself. */
interface NameUnder {
  part: Part;
  letter: string | null;
  name: string;
  x: number;
}
function nameLines(left: Part[], w: number): NameUnder[][] {
  const lines: NameUnder[][] = [];
  let at = 0;
  left.forEach((part, i) => {
    const letter = String.fromCharCode(97 + (i % 26));
    const long = wide(`${letter} `, 12.5, false, 700) + wide(`${part.component} `, 12.5) + wide(percent(part.share), 12.5, true);
    if (!lines.length || at + long > w) {
      lines.push([]);
      at = 0;
    }
    lines[lines.length - 1].push({ part, letter, name: short(part.component, 12.5, w - 70), x: at });
    at += long + 18;
  });
  return lines;
}

/** One constituent's area. Its letters keep their size on the glass while the area grows, so magnifying finds room for more. */
function Cell({ part, box, zoom, seen, basis, many, letter, lit, light, enter }: { part: Part; box: { x: number; y: number; w: number; h: number }; zoom: number; seen: Schematic['seen']; basis: string; many: string; /** What names it under the pipe. */ letter: string | null; lit: boolean; light: (on: boolean) => void; enter: (() => void) | null }) {
  const z = Math.max(1, zoom);
  const { x, y, w, h } = box;
  // Its words stand in the part of the area on the glass, so an area that fills the glass still says what it is.
  const [vx, vy] = z > 1 ? [Math.max(x, seen.x), Math.max(y, seen.y)] : [x, y];
  const [vw, vh] = z > 1 ? [Math.min(x + w, seen.x + seen.w) - vx, Math.min(y + h, seen.y + seen.h) - vy] : [w, h];
  const { name, share, pad, small, size, nameW, shareW, room, both, row, alone } = fitOf(part, vw, vh, z);
  // In a low area the line stands in the middle of its height.
  const top = Math.min(pad, Math.max(0, (vh - size * 1.15) / 2));
  const said = part.gathered ? `${part.gathered} constituents, ${share} ${basis} together` : `${name}, ${share} ${basis}`;
  return (
    <g {...(enter ? button(enter) : {})} aria-label={enter ? `${said}. ${part.gathered ? 'Open them.' : 'Look into it.'}` : said} data-testid="stream-part" data-gathered={part.gathered || undefined} onPointerEnter={() => light(true)} onPointerLeave={() => light(false)} onFocus={() => light(true)} onBlur={() => light(false)} data-part={name}>
      <title>{said}</title>
      <rect x={x} y={y} width={w} height={h} rx={1.5} fill={TONE[part.phases[0]] ?? GROUND} />
      {part.gathered > 0 && <rect x={x} y={y} width={w} height={h} fill={many} fillOpacity={0.8} />}
      {part.phases.length > 1 && <path d={`M${x} ${y + h}h${w}v${-Math.min(h * 0.3, 12)}z`} fill={TONE[part.phases[1]] ?? GROUND} />}
      {lit && enter && <rect x={x + 1} y={y + 1} width={Math.max(0, w - 2)} height={Math.max(0, h - 2)} rx={1.5} fill={VIOLET} fillOpacity={0.1} stroke={VIOLET} strokeWidth={2.4 / z} />}
      {!both && !row && letter && (
        <text x={x + w / 2} y={y + h / 2 + 4.5 / z} fontSize={12.5 / z} fontWeight={700} textAnchor="middle" fill={INK} pointerEvents="none" style={part.gathered ? { paintOrder: 'stroke', stroke: GROUND, strokeWidth: 5 / z } : undefined}>
          {letter}
        </text>
      )}
      {(both || row || (alone && !letter)) && (
        <g pointerEvents="none" fill={INK}>
          {part.gathered > 0 && <rect x={vx + pad - 4 / z} y={vy + top - 3 / z} width={(both ? Math.max(nameW, shareW) : row ? room : nameW) + 8 / z} height={(both ? size + small * 1.9 : size * 1.4)} rx={3 / z} fill={GROUND} />}
          <text x={vx + pad} y={vy + top + size * 0.86} fontSize={size} fontWeight={600}>{name}</text>
          {both && <text x={vx + pad} y={vy + top + size + small * 1.25} fontSize={small} style={mono}>{share}</text>}
          {row && <text x={vx + vw - pad} y={vy + top + size * 0.86} textAnchor="end" fontSize={small} style={mono}>{share}</text>}
        </g>
      )}
      {part.structured && !letter && vw > 58 / z && vh > 58 / z && (
        <g transform={`translate(${vx + vw - pad - 14 / z} ${vy + vh - pad - 6 / z}) scale(${1 / z})`} pointerEvents="none">
          <Bonds x={0} y={0} />
        </g>
      )}
    </g>
  );
}

/** Three atoms and their bonds: a constituent whose molecule can be drawn. */
function Bonds({ x, y, stroke = INK }: { x: number; y: number; stroke?: string }) {
  return (
    <g stroke={stroke} strokeWidth={1.3} fill={GROUND} aria-hidden>
      <path d={`M${x} ${y + 3}l6 -5l6 5`} fill="none" />
      {[[0, 3], [6, -2], [12, 3]].map(([dx, dy]) => (
        <circle key={dx} cx={x + dx} cy={y + dy} r={2.3} />
      ))}
    </g>
  );
}

/** The way back out of the gathered ones, and what the window holds now. */
function Back({ y, to, go, children }: { y: number; to: string; go: () => void; children: string }) {
  const w = wide(to, 12.5, false, 500) + 34;
  return (
    <g>
      <g {...button(go)} className="group" aria-label={`Back to ${to.charAt(0).toLowerCase()}${to.slice(1)}`} data-testid="stream-wider">
        <rect x={0} y={y} width={w} height={25} rx={12.5} fill={GROUND} stroke={LINE} strokeOpacity={0.45} className="group-hover:[stroke-opacity:1] group-focus-visible:[stroke:rgb(var(--violet))] group-focus-visible:[stroke-width:2.5px] group-focus-visible:[stroke-opacity:1]" />
        <path d={`M15 ${y + 8}l-4.5 4.5l4.5 4.5`} fill="none" stroke={INK} strokeWidth={1.5} />
        <text x={23} y={y + 17} fontSize={12.5} fontWeight={500} fill={INK}>{to}</text>
      </g>
      <text x={w + 12} y={y + 17} fontSize={12.5} fill={SOFT}>{children}</text>
    </g>
  );
}

/** The unit's other streams, each a way to look into that one in its place. */
function Others({ list, y, w }: { list: { ref: string; label: string; into: boolean }[]; y: number; w: number }) {
  const shown: { ref: string; label: string; at: number; w: number }[] = [];
  let at = wide('Other streams here', 12.5) + 12;
  for (const o of list) {
    const label = `${o.label} ${o.into ? 'in' : 'out'}`;
    const own = wide(label, 12.5, false, 500) + 20;
    if (at + own > w) break;
    shown.push({ ref: o.ref, label, at, w: own });
    at += own + 6;
  }
  return (
    <g data-testid="other-streams">
      <text x={0} y={y + 17} fontSize={12.5} fill={SOFT}>Other streams here</text>
      {shown.map((o) => (
        <g key={o.ref} {...button(() => void useScale.getState().open({ ref: o.ref, path: 'contents', stop: 'stream' }))} className="group" aria-label={`Look into ${o.label.replace(/ (in|out)$/, '')} in its place`}>
          <rect x={o.at} y={y} width={o.w} height={25} rx={12.5} fill={GROUND} stroke={LINE} strokeOpacity={0.45} className="group-hover:[stroke-opacity:1] group-focus-visible:[stroke:rgb(var(--violet))] group-focus-visible:[stroke-width:2.5px] group-focus-visible:[stroke-opacity:1]" />
          <text x={o.at + 10} y={y + 17} fontSize={12.5} fontWeight={500} fill={INK}>{o.label}</text>
        </g>
      ))}
    </g>
  );
}

/** What an area and its tint say, or the whole of the one under the hand. */
function Key({ y, w, parts, moles, within, lit }: { y: number; w: number; parts: Part[]; moles: boolean; within: boolean; lit: Part | null }) {
  if (lit) {
    const what = lit.gathered ? `${lit.gathered} constituents, ${percent(lit.share)} together` : `${lit.component}, ${percent(lit.share)}${lit.phases.length ? `, ${phaseWords(lit.phases)}` : ''}`;
    return <text x={0} y={y} fontSize={13} fontWeight={600} fill={INK}>{what}</text>;
  }
  const phases = [...new Set(parts.flatMap((x) => x.phases))];
  const basis = `${moles ? 'moles' : 'mass'}${within ? ' of these' : ''}`;
  const drawn = parts.some((x) => x.structured);
  const marks = phases.reduce((n, q) => n + wide(phaseWords([q]), 12.5) + 42, 0) + (drawn ? 24 + wide('its molecule can be drawn', 12.5) : 0);
  const whole = `Each area is a share of the ${basis}.`;
  const start = wide(whole, 12.5) + 24 + marks < w ? whole : `Areas by ${basis}`;
  let at = wide(start, 12.5) + 24;
  return (
    <g fontSize={12.5} fill={SOFT}>
      <text x={0} y={y}>{start}</text>
      {phases.map((q) => {
        const from = at;
        at += wide(phaseWords([q]), 12.5) + 42;
        return (
          <g key={q}>
            <rect x={from} y={y - 10.5} width={14} height={12} rx={2} fill={TONE[q] ?? GROUND} stroke={LINE} strokeWidth={0.8} />
            <text x={from + 20} y={y}>{phaseWords([q])}</text>
          </g>
        );
      })}
      {drawn && (
        <>
          <Bonds x={at + 3} y={y - 5} stroke={SOFT} />
          <text x={at + 24} y={y}>its molecule can be drawn</text>
        </>
      )}
    </g>
  );
}
