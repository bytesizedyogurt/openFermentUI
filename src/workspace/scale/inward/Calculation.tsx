// What a value is worked out from, as a graph: the value at the right, the relation that gives it, and the values that
// enter the relation. One of them opens at a time, with its own relation and its own contributors, down to where the
// record ends. The numbers, the relations and the order are the service's trace of the value (sheet_trace.py).
import { useEffect, useRef, useState } from 'react';
import { traceValue, type ValueTrace } from '@/lib/sheet';
import { useSheet } from '../../state';
import { termsOf } from '../../terms';
import { useScale } from '../store';
import type { Schematic } from '../types';
import { button, GROUND, INK, LINE, mono, ON_VIOLET, short, SOFT, VIOLET, wide, wrap } from './ink';
import { list, nr, say, str } from './read';

interface Value {
  id: string;
  ref: string | null;
  label: string;
  value: string | number | boolean | null;
  unit: string;
  standing: 'derived' | 'recorded' | 'solved' | 'given' | 'listed';
  /** The relation that gives it. */
  text: string | null;
}

/** What a value rests on, once it is asked for. */
interface Behind {
  relation: string | null;
  /** The relation with its numbers in place, and how it closes on the recorded value. */
  told: string | null;
  values: Value[];
  /** Which contributors are added and which taken away, for a relation that is a sum. */
  signs: Map<string, 1 | -1>;
  ends: string | null;
}

/** One word each, said in full where the value opens. */
const STANDS: Record<Value['standing'], string> = { derived: 'checked', recorded: 'recorded', solved: 'solved', given: 'input', listed: '' };
const ENDS: Record<Value['standing'], string> = {
  derived: 'The record gives nothing further behind this value.',
  recorded: 'The simulator recorded this value. The record gives nothing further behind it.',
  solved: 'The simulator solved for this value. The record gives nothing further behind it.',
  given: 'An input to the run. The path ends here.',
  listed: 'The relation takes this one as it stands. The path ends here.',
};

const [CARD, CARD_H, SPACE] = [218, 50, 9];
const [PILL, GAP] = [152, 32];
const LEVEL = CARD + PILL + 2 * GAP;
/** The height of the trail of values already passed, over the graph. */
const TRAIL = 40;

/** The traces read so far, so a value opened again answers at once. */
const traces = new Map<string, Promise<ValueTrace>>();
function traceOf(recordId: string, ref: string): Promise<ValueTrace> {
  const k = `${recordId}/${ref}`;
  let p = traces.get(k);
  if (!p) {
    p = traceValue(recordId, ref);
    p.catch(() => traces.delete(k));
    traces.set(k, p);
  }
  return p;
}

const same = (a: Value, b: Value) => a.value === b.value && a.unit === b.unit;

export function Calculation(p: Schematic) {
  const units = useSheet((s) => s.units);
  const recordId = p.ladder.recordId;
  const d = p.stop.data as Record<string, unknown>;
  const root = str(d.ref) ?? '';
  const [path, setPath] = useState<string[]>([root]);
  const [read, setRead] = useState<Record<string, ValueTrace | string>>({});

  // The first level comes with the stop. A trace adds the signs of a sum, the words where the record ends, and the values
  // behind one the stop stops at.
  const wanted = path.join('\n');
  useEffect(() => {
    let on = true;
    for (const ref of wanted.split('\n'))
      if (/^(unit|stream|run|loop):/.test(ref) && !ref.includes('|'))
        traceOf(recordId, ref).then(
          (t) => on && setRead((r) => (r[ref] === t ? r : { ...r, [ref]: t })),
          (e: unknown) => on && setRead((r) => ({ ...r, [ref]: e instanceof Error ? e.message : String(e) })),
        );
    return () => {
      on = false;
    };
  }, [recordId, wanted]);

  const here = useRef<SVGGElement>(null);
  const returnTo = useRef<string | null>(null);
  useEffect(() => {
    if (returnTo.current !== null) here.current?.querySelector<SVGGElement>(`[data-value="${CSS.escape(returnTo.current)}"] [role=button]`)?.focus();
    returnTo.current = null;
  }, [wanted]);

  const nodes = new Map(list(d.nodes).map((n): [string, Value] => [str(n.id) ?? '', valueFrom(n)]));
  const edges = list(d.edges);
  const behind = (v: Value): Behind => {
    const t = read[v.id];
    const trace = t && typeof t !== 'string' ? t : null;
    let values = edges.filter((e) => e.target === v.id).flatMap((e) => nodes.get(str(e.source) ?? '') ?? []);
    if (!values.length && trace) values = trace.contributors.map((c, i) => nodes.get(c.ref ?? '') ?? { id: c.ref ?? `${v.id}|${c.label}|${i}`, ref: c.ref, label: c.label, value: c.value, unit: c.unit, standing: 'listed', text: null });
    // A value the file states once may stand behind itself under its own name.
    values = values.filter((x) => x.id !== v.id && !(x.standing === 'listed' && same(x, v)));
    const signs = new Map<string, 1 | -1>();
    const terms = trace ? termsOf(trace) : null;
    if (trace && terms) for (const c of trace.contributors) {
      const term = terms.find((x) => x.n === c.n);
      const at = values.find((x) => x.id === c.ref);
      if (term && at && typeof c.value === 'number') signs.set(at.id, term.adds === c.value ? 1 : -1);
    }
    return {
      relation: trace?.equation?.text ?? v.text,
      told: trace?.equation ? `${trace.equation.substituted} = ${say({ value: trace.equation.result, unit: trace.equation.resultUnit }, 'recorded')}. ${trace.equation.check}` : null,
      values,
      signs,
      ends: typeof t === 'string' ? t : trace?.ends ?? null,
    };
  };

  // The open values from the right to the left, each with the column it opened from.
  const columns: { values: Value[]; open: Value | null; behind: Behind | null }[] = [];
  const first = nodes.get(root);
  if (!first) return <g />;
  let values = [first];
  for (let i = 0; ; i++) {
    const open = values.find((v) => v.id === path[i]) ?? null;
    const b = open ? behind(open) : null;
    columns.push({ values, open, behind: b });
    if (!b?.values.length) break;
    values = b.values;
  }
  // A value with nothing behind it opens on the words that say so.
  const endOf = (c: (typeof columns)[number], v: Value): string[] => {
    if (c.open !== v || c.behind?.values.length) return [];
    const reading = v.standing === 'derived' && v.ref !== null && read[v.id] === undefined;
    return wrap(reading ? 'Reading the record.' : (c.behind?.ends ?? ENDS[v.standing]), 12, CARD - 22, 6);
  };

  // As many levels as stay legible stand on the glass, the deepest among them; the values before them make a trail.
  const { w, h } = p.size;
  const widthFrom = (b: number) => CARD + (columns.length - 1 - b) * LEVEL;
  let base = 0;
  while (base < columns.length - 2 && w / widthFrom(base) < 0.8) base++;
  const shown = columns.slice(base).map((c, i) => {
    const values = i === 0 && c.open ? [c.open] : c.values;
    return { ...c, values, ends: values.map((v) => endOf(c, v)) };
  });
  const height = (c: (typeof shown)[number], j: number) => CARD_H + (c.ends[j].length ? c.ends[j].length * 16 + 10 : 0);
  const tallOf = (c: (typeof shown)[number]) => c.values.reduce((t, _, j) => t + height(c, j) + SPACE, -SPACE);
  const over = base > 0 ? TRAIL : 0;
  const width = widthFrom(base);
  const k = Math.max(0.55, Math.min(1.2, w / width, (h - over) / Math.max(...shown.map(tallOf))));
  const [W, H] = [w / k, (h - over) / k];
  const right = Math.min(W, (W + width) / 2);
  // Each column stands round the value it opened from. `ys` is the middle of a card's own two lines, where the lines meet it.
  const places = shown.reduce<{ x: number; ys: number[] }[]>((done, c, i) => {
    const from = done[i - 1];
    const mid = from ? from.ys[shown[i - 1].values.indexOf(shown[i - 1].open!)] : H * 0.46;
    const tall = tallOf(c);
    let y = Math.max(0, Math.min(H - tall, mid - (c.values.length === 1 ? CARD_H : tall) / 2));
    const ys = c.values.map((_, j) => {
      const at = y + CARD_H / 2;
      y += height(c, j) + SPACE;
      return at;
    });
    return [...done, { x: right - CARD - i * LEVEL, ys }];
  }, []);

  // The trail goes away with the step back, so the focus moves to the value it went back to.
  const back = (i: number) => {
    returnTo.current = path[i];
    setPath((was) => was.slice(0, i + 1));
  };
  const choose = (level: number, v: Value) => setPath((was) => (was[level] === v.id && was.length === level + 1 && level > 0 ? was.slice(0, level) : [...was.slice(0, level), v.id]));
  return (
    <g data-testid="calculation" ref={here}>
      {base > 0 && <Trail values={columns.slice(0, base).map((c) => c.open!)} w={w} back={back} />}
      <g transform={`translate(0 ${over}) scale(${k})`}>
        {shown.map((c, i) => {
          const b = c.behind;
          if (!c.open || !b?.values.length) return null;
          const y = places[i].ys[c.values.indexOf(c.open)];
          const [from, to] = [places[i + 1], places[i]];
          const pill = { x: to.x - GAP - PILL, r: to.x - GAP };
          return (
            <g key={c.open.id}>
              {b.values.map((v, j) => {
                const [x0, y0] = [from.x + CARD, from.ys[j]];
                const sign = b.signs.get(v.id);
                const lead = shown[i + 1].open === v;
                return (
                  <g key={v.id}>
                    <path d={`M${x0} ${y0}C${x0 + GAP * 0.6} ${y0} ${pill.x - GAP * 0.6} ${y} ${pill.x} ${y}`} fill="none" stroke={lead ? VIOLET : LINE} strokeWidth={lead ? 2 : 1.3} strokeOpacity={lead ? 1 : 0.55} />
                    {sign && (
                      <text x={x0 + 9} y={y0 - 5} textAnchor="middle" fontSize={14} fontWeight={600} fill={INK} style={mono}>{sign > 0 ? '+' : '−'}</text>
                    )}
                  </g>
                );
              })}
              <path d={`M${pill.r} ${y}H${to.x - 7}`} stroke={LINE} strokeWidth={1.5} />
              <path d={`M${to.x - 1} ${y}l-9 -4v8z`} fill={LINE} />
              <Relation x={pill.x} y={y} text={b.relation} told={b.told} />
            </g>
          );
        })}
        {/* One flat list, keyed by level, so a card keeps the keyboard's focus as the columns move along. */}
        {shown.flatMap((c, i) =>
          c.values.map((v, j) => (
            <Card key={`${base + i}|${v.id}`} v={v} x={places[i].x} y={places[i].ys[j]} text={say(v, units)} main={i === 0} open={c.open === v} ends={c.ends[j]} choose={() => choose(base + i, v)} />
          )),
        )}
      </g>
    </g>
  );
}

/** The values already passed, from the first; choosing one goes back to it. */
function Trail({ values, w, back }: { values: Value[]; w: number; back: (i: number) => void }) {
  const room = w / values.length - 26;
  const chips = values.map((v) => ({ v, text: short(v.label, 12.5, Math.min(230, room - 20), false, 500) }));
  const widths = chips.map((c) => wide(c.text, 12.5, false, 500) + 20);
  return (
    <g data-testid="calculation-trail">
      {chips.map(({ v, text }, i) => {
        const x = widths.slice(0, i).reduce((s, q) => s + q + 24, 0);
        return (
          <g key={v.id}>
            <g {...button(() => back(i))} className="group" aria-label={`Back to ${v.label}`}>
              <title>{v.label}</title>
              <rect x={x} y={0} width={widths[i]} height={26} rx={13} fill={GROUND} stroke={LINE} strokeOpacity={0.45} className="group-hover:[stroke-opacity:1] group-focus-visible:[stroke:rgb(var(--violet))] group-focus-visible:[stroke-width:2.5px] group-focus-visible:[stroke-opacity:1]" />
              <text x={x + 10} y={17.5} fontSize={12.5} fontWeight={500} fill={INK}>{text}</text>
            </g>
            <path d={`M${x + widths[i] + 9} 8.5l5 4.5l-5 4.5`} fill="none" stroke={LINE} strokeWidth={1.4} />
          </g>
        );
      })}
    </g>
  );
}

function valueFrom(n: Record<string, unknown>): Value {
  const standing = str(n.standing) as Value['standing'] | null;
  const v = n.value;
  return {
    id: str(n.id) ?? '',
    ref: str(n.ref),
    label: str(n.label) ?? '',
    value: typeof v === 'string' || typeof v === 'boolean' ? v : nr(v),
    unit: str(n.unit) ?? '',
    standing: standing && standing in STANDS ? standing : 'listed',
    text: str(n.text),
  };
}

/** One value: choosing it opens what is behind it, and the mark at its end shows it on the sheet. Where the record ends
 *  the card says so under its figure. */
function Card({ v, x, y, text, main, open, ends, choose }: { v: Value; x: number; y: number; text: string; main: boolean; open: boolean; ends: string[]; choose: () => void }) {
  const [, tag, name] = /^(\S+): (.+)$/.exec(v.label) ?? [null, null, v.label];
  const top = y - CARD_H / 2;
  const room = CARD - (v.ref ? 44 : 22);
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  const label = short(title, 12, room - (tag ? wide(tag, 11.5, true) + 7 : 0));
  const strong = main && open;
  // The figure large, its unit after it small.
  const [, num, unit] = /^(\S+)\s(.+)$/.exec(short(text, 13, room, true)) ?? [null, text, null];
  const stands = STANDS[v.standing];
  const roomLeft = room - num.length * 8.4 - (unit ? unit.length * 6.9 + 5 : 0);
  return (
    <g data-value={v.id}>
      <g {...button(choose, open)} className="group" aria-expanded={open} aria-label={`${v.label}, ${text}${stands && `, ${stands}`}. ${open ? ends.join(' ') || 'Open.' : 'See what is behind it.'}`}>
        <title>{`${v.label}: ${text}${stands && `, ${stands}`}`}</title>
        <rect
          x={x}
          y={top}
          width={CARD}
          height={CARD_H + (ends.length ? ends.length * 16 + 10 : 0)}
          rx={7}
          fill={strong ? VIOLET : GROUND}
          stroke={open ? VIOLET : LINE}
          strokeWidth={open ? 2 : 1}
          strokeOpacity={open ? 1 : 0.5}
          className="group-hover:[stroke-opacity:1] group-focus-visible:[stroke:rgb(var(--violet))] group-focus-visible:[stroke-width:3px] group-focus-visible:[stroke-opacity:1]"
        />
        <text x={x + 11} y={top + 18} fontSize={12} fill={strong ? ON_VIOLET : SOFT}>
          {label}
          {tag && <tspan dx={6} fontSize={11.5} style={mono}>{tag}</tspan>}
        </text>
        <text x={x + 11} y={top + 38} fontSize={14} fontWeight={600} fill={strong ? ON_VIOLET : INK} style={mono}>{num}{unit && <tspan dx={5} fontSize={11.5} fontWeight={400}>{unit}</tspan>}</text>
        {stands && roomLeft > wide(stands, 11) + 6 && <text x={x + CARD - (v.ref ? 36 : 11)} y={top + 38} textAnchor="end" fontSize={11} fill={strong ? ON_VIOLET : SOFT}>{stands}</text>}
        {ends.length > 0 && (
          <g data-testid="calculation-end">
            <path d={`M${x + 11} ${top + CARD_H - 2}H${x + CARD - 11}`} stroke={strong ? ON_VIOLET : LINE} strokeOpacity={0.35} />
            {ends.map((l, i) => (
              <text key={i} x={x + 11} y={top + CARD_H + 14 + i * 16} fontSize={12} fill={strong ? ON_VIOLET : INK}>{l}</text>
            ))}
          </g>
        )}
      </g>
      {v.ref && (
        <g {...button(() => useScale.getState().show(v.ref!))} className="group" aria-label={`Show ${v.label} on the sheet`}>
          <title>Show it on the sheet</title>
          <rect x={x + CARD - 31} y={y - 14} width={27} height={28} rx={5} fill={strong ? ON_VIOLET : INK} fillOpacity={0} className="group-hover:[fill-opacity:0.12] group-focus-visible:[stroke:rgb(var(--violet))] group-focus-visible:[stroke-width:2.5px]" />
          {/* the sheet's own sign for a place: a ring with four ticks */}
          <g stroke={strong ? ON_VIOLET : INK} strokeWidth={1.4} fill="none" transform={`translate(${x + CARD - 17.5} ${y})`}>
            <circle r={4.4} />
            <path d="M0 -7.6v3.2M0 4.4v3.2M-7.6 0h3.2M4.4 0h3.2" />
          </g>
        </g>
      )}
    </g>
  );
}

function Relation({ x, y, text, told }: { x: number; y: number; text: string | null; told: string | null }) {
  const lines = text ? wrap(text, 11.5, PILL - 20, 5, true) : wrap('What the run read to give it', 12, PILL - 20, 3);
  const h = lines.length * 15 + 16;
  return (
    <g data-testid="relation">
      {told && <title>{told}</title>}
      <rect x={x} y={y - h / 2} width={PILL} height={h} rx={Math.min(17, h / 2)} fill="rgb(var(--sheet))" stroke={LINE} strokeWidth={1.2} strokeDasharray={text ? undefined : '4 3'} />
      {lines.map((l, i) => (
        <text key={i} x={x + PILL / 2} y={y - h / 2 + 19 + i * 15} textAnchor="middle" fontSize={text ? 11.5 : 12} fill={INK} style={text ? mono : undefined}>{l}</text>
      ))}
    </g>
  );
}
