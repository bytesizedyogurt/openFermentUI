// Walking the sheet's connections: neighbours, the way up or down from a stream or a unit, a recycle, a constituent.
// Each walk reads the record's own streams and answers what to light on the drawing, with words for where it stopped.
import { loopOf, loopRef, parseRef, streamName, streamRef, unitRef, type FlowsheetSheet, type SheetStream } from '@/lib/sheet';
import { plural } from './format';

export interface Walk {
  kind: 'neighbours' | 'recycle' | 'upstream' | 'downstream' | 'constituent' | 'route';
  title: string;
  words: string;
  unitIds: string[];
  streamKeys: string[];
  /** Streams the walk stopped at and can go on through. */
  open: string[];
  /** What it started from. */
  from: string;
}

/** The ref when it names something in the record; null for a way of drawing, such as streams drawn as one. */
export const realRef = (ref: string | null): string | null => (ref && parseRef(ref) ? ref : null);

export const streamByKey = (sheet: FlowsheetSheet, key: string) => sheet.streams.find((s) => s.key === key);
export const inletsOf = (sheet: FlowsheetSheet, unitId: string) => sheet.streams.filter((s) => s.to === unitId);
export const outletsOf = (sheet: FlowsheetSheet, unitId: string) => sheet.streams.filter((s) => s.from === unitId);

/** The areas an object is in: a unit's own, and those at a stream's two ends. */
export function areasAt(sheet: FlowsheetSheet, ref: string | null): string[] {
  const [kind, id] = ref ? ref.split(':') : [];
  if (kind === 'area') return [id];
  const st = kind === 'stream' ? streamByKey(sheet, id) : undefined;
  const units = kind === 'unit' ? [id] : [st?.from, st?.to];
  return [...new Set(units.map((u) => sheet.units.find((x) => x.id === u)?.area).filter((a): a is string => !!a))];
}

/** Whether a loop's drawing has an object: the loop itself, its supplier and its users. */
export function onLoop(sheet: FlowsheetSheet, loop: string | null | undefined, ref: string): boolean {
  const l = loopOf(sheet, loop);
  return !!l && (ref === loopRef(l.id) || ref === unitRef(l.supplier ?? '') || l.users.some((u) => ref === unitRef(u.unitId)));
}

/** Where an object stands when the open view leaves it out; empty when it is on the drawing. A closed area stands for its units, and hides the streams that stay inside it. */
export function outside(sheet: FlowsheetSheet, open: { area: string | null; grouped: boolean; loop?: string | null }, ref: string | null): string[] {
  const at = areasAt(sheet, ref);
  if (open.loop) return ref && onLoop(sheet, open.loop, ref) ? [] : at;
  if (open.area !== null) return at.includes(open.area) ? [] : at;
  if (!open.grouped || !ref?.startsWith('stream:')) return [];
  const st = streamByKey(sheet, ref.slice(7));
  return st?.from && st.to && at.length === 1 ? at : [];
}

/** The whole plant with every one of these on it: its areas stay closed when nothing among them is hidden inside one. */
export const wholeFor = (sheet: FlowsheetSheet, refs: (string | null)[], grouped = true) => ({ area: null, grouped: grouped && !refs.some((r) => outside(sheet, { area: null, grouped: true }, r).length > 0) });

export function neighbours(sheet: FlowsheetSheet, unitIds: string[], from: string): Walk {
  const core = new Set(unitIds);
  const streams = sheet.streams.filter((s) => (s.from && core.has(s.from)) || (s.to && core.has(s.to)));
  const units = new Set(core);
  for (const s of streams) for (const u of [s.from, s.to]) if (u) units.add(u);
  const more = sheet.streams.filter((s) => !streams.includes(s) && ((s.from && units.has(s.from)) || (s.to && units.has(s.to))));
  return {
    kind: 'neighbours',
    title: unitIds.length === 1 ? `Around ${unitIds[0]}` : `Around ${plural(unitIds.length, 'unit')}`,
    words: `${plural(units.size - core.size, 'neighbour')} by ${plural(streams.length, 'stream')}.`,
    unitIds: [...units],
    streamKeys: streams.map((s) => s.key),
    open: more.map((s) => s.key),
    from,
  };
}

/** From a stream (or a unit's streams) to the next split or boundary; `through` names the units to go on past. */
export function follow(sheet: FlowsheetSheet, start: string, way: 'upstream' | 'downstream', through: string[] = []): Walk {
  const up = way === 'upstream';
  const passed = new Set(through);
  const units = new Set<string>();
  const streams = new Set<string>();
  const open: string[] = [];
  const stops: string[] = [];
  let first: SheetStream[];
  if (start.startsWith('unit:')) {
    const u = start.slice(5);
    units.add(u);
    first = up ? inletsOf(sheet, u) : outletsOf(sheet, u);
  } else first = sheet.streams.filter((s) => streamRef(s.key) === start);
  const todo = [...first];
  let looped = false;
  while (todo.length) {
    const s = todo.shift()!;
    if (streams.has(s.key)) continue;
    streams.add(s.key);
    const u = up ? s.from : s.to;
    if (!u) {
      stops.push(`${streamName(s)} ${s.unresolved ? 'ends at an unresolved connection' : up && s.suppliedBy ? `is a utility from ${s.suppliedBy}` : up ? 'enters from outside the plant' : 'leaves the plant'}`);
      continue;
    }
    if (units.has(u)) {
      looped = true;
      continue;
    }
    units.add(u);
    const next = up ? inletsOf(sheet, u) : outletsOf(sheet, u);
    if (next.length === 0) stops.push(`${u} has no recorded ${up ? 'inlet' : 'outlet'}`);
    else if (next.length === 1 || passed.has(u)) todo.push(...next);
    else {
      open.push(u);
      stops.push(`${u} ${up ? 'joins' : 'splits into'} ${plural(next.length, 'stream')}`);
    }
  }
  const name = start.startsWith('unit:') ? start.slice(5) : streamName(first[0]);
  return {
    kind: way,
    title: `${up ? 'Upstream' : 'Downstream'} of ${name}`,
    words: `${stops.length ? `Stops where ${stops.slice(0, 3).join('; ')}${stops.length > 3 ? `; and ${plural(stops.length - 3, 'more place')}` : ''}.` : ''}${looped ? ' It stops where a recycle returns to a unit already included.' : ''}`.trim(),
    unitIds: [...units],
    streamKeys: [...streams],
    open,
    from: start,
  };
}

export function recycleOf(sheet: FlowsheetSheet, ref: string) {
  const isUnit = ref.startsWith('unit:');
  const id = ref.slice(isUnit ? 5 : 7);
  return sheet.recycles.find((r) => (isUnit ? r.unitIds.includes(id) : r.streamKeys.includes(id)));
}

export function recycleWalk(sheet: FlowsheetSheet, ref: string): Walk | null {
  const r = recycleOf(sheet, ref);
  if (!r) return null;
  const names = r.closing.map((k) => streamName(streamByKey(sheet, k)!));
  return {
    kind: 'recycle',
    title: `Recycle through ${plural(r.unitIds.length, 'unit')}`,
    words: `${r.unitIds.join(' → ')} → ${r.unitIds[0]}. ${names.join(', ')} ${names.length === 1 ? 'returns' : 'return'} material to the start.`,
    unitIds: r.unitIds,
    streamKeys: r.streamKeys,
    open: [],
    from: ref,
  };
}

/** Every stream whose composition states a component, and the units between them. */
export function constituentWalk(sheet: FlowsheetSheet, component: string, from: string): Walk {
  const reports = (s: SheetStream) => s.composition.some((c) => c.component === component && ((c.massFraction ?? 0) > 0 || (c.molFraction ?? 0) > 0));
  const list = sheet.streams.filter(reports);
  const units = new Set(list.flatMap((s) => [s.from, s.to]).filter((u): u is string => !!u));
  const silent = sheet.streams.filter((s) => s.composition.length === 0).length;
  return {
    kind: 'constituent',
    title: component,
    words: `Reported in ${plural(list.length, 'stream')} of ${sheet.streams.length}.${silent ? ` ${plural(silent, 'stream')} ${silent === 1 ? 'states' : 'state'} no composition.` : ''} The run calculated each fraction.`,
    unitIds: [...units],
    streamKeys: list.map((s) => s.key),
    open: [],
    from,
  };
}

export function routeWalk(sheet: FlowsheetSheet): Walk | null {
  const m = sheet.mainRoute;
  return m && { kind: 'route', title: 'Feedstock to product', words: m.words, unitIds: m.unitIds, streamKeys: m.streamKeys, open: [], from: unitRef(m.unitIds[0]) };
}

/** The shortest way that material takes between two units or streams, whichever of them it reaches first: the units and streams along it, the two ends among them. Empty where no way joins them. */
export function wayBetween(sheet: FlowsheetSheet, a: string, b: string): string[] {
  const from = (ref: string) => (ref.startsWith('stream:') ? sheet.streams.filter((s) => streamRef(s.key) === ref) : outletsOf(sheet, ref.slice(5)));
  const walk = (start: string, goal: string): string[] | null => {
    const todo: string[][] = [[start]];
    const seen = new Set([start]);
    for (let way = todo.shift(); way; way = todo.shift()) {
      const at = way[way.length - 1];
      if (at === goal) return way;
      const next = at.startsWith('stream:') ? from(at).flatMap((s) => (s.to ? [unitRef(s.to)] : [])) : from(at).map((s) => streamRef(s.key));
      for (const n of next)
        if (!seen.has(n)) {
          seen.add(n);
          todo.push([...way, n]);
        }
    }
    return null;
  };
  return [walk(a, b), walk(b, a)].filter((w): w is string[] => !!w).sort((x, y) => x.length - y.length)[0] ?? [];
}
