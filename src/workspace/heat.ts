// The heat of a unit as the plant's drawing and a comparison read it: what a utility gives it, what it gives a utility,
// and what it hands from one process stream to another, each by itself. A column does the first two at once.
import type { FlowsheetSheet, SheetUnit, SheetValue } from '@/lib/sheet';
import { changed } from './loopCompare';

export type Heat = NonNullable<SheetUnit['heat']>;
export type Way = 'taken' | 'given' | 'passed';
/** The sign a way of going is drawn with, how it is said of a unit, and what an amount of it is called. */
export const WAYS: Record<Way, { sign: string; does: string; kind: string }> = {
  taken: { sign: '+', does: 'takes', kind: 'heating' },
  given: { sign: '−', does: 'gives', kind: 'cooling' },
  passed: { sign: '⇄ ', does: 'passes', kind: 'passed on' },
};
const ORDER: Way[] = ['taken', 'given', 'passed'];

/** The ways heat goes at a unit or in an area, each with its amount; one under `least` is left out. */
export const waysOf = (h: Partial<Heat> | null | undefined, least = 0) => ORDER.map((way) => ({ way, size: h?.[way] ?? 0 })).filter((x) => x.size > least);

/** What the units of an area take and give, added up apart. Heat passed between two of its streams reaches no utility. */
export function heatIn(units: SheetUnit[]): Partial<Heat> {
  const sum = (way: Way) => units.reduce((n, u) => n + (u.heat?.[way] ?? 0), 0);
  return { taken: sum('taken'), given: sum('given') };
}

/** The way a unit's heat moved the most between two runs, with its amount in each; null where every way holds. An amount
 *  under `least` is nothing. */
export function heatMoved(a: SheetUnit['heat'], b: SheetUnit['heat'], least = 0): { way: Way; from: number; to: number } | null {
  const moved = ORDER.map((way) => ({ way, from: a?.[way] ?? 0, to: b?.[way] ?? 0 })).filter((x) => Math.max(x.from, x.to) > least && changed(x.from, x.to));
  return moved.sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from))[0] ?? null;
}
/** The most heat a unit of the plant exchanges, against which an amount counts as none. */
export const mostHeat = (...sheets: Pick<FlowsheetSheet, 'units'>[]) => Math.max(0, ...sheets.flatMap((s) => s.units.flatMap((u) => waysOf(u.heat).map((x) => x.size))));

export const HEAT = /^[kMG]?J\/(h|hr|s)$/;
/** The readings a unit's heat is made of, as the record writes them: its use of each utility, or the heat it passes. What
 *  it supplies to the site, and what heat integration spares, belong to the loops. */
export function heatsOf(sheet: Pick<FlowsheetSheet, 'loops'>, u: SheetUnit): SheetValue[] {
  if (u.heat?.passed && !u.heat.taken && !u.heat.given) return u.duty ? [u.duty] : [];
  return u.values.filter((v) => {
    const agent = /^unit:.*?:utility\.(.+)$/.exec(v.ref)?.[1];
    if (!agent || typeof v.value !== 'number' || v.value === 0) return false;
    const loop = sheet.loops.find((l) => l.id === agent);
    return loop ? loop.users.some((x) => x.unitId === u.id && !x.saves) : HEAT.test(v.unit) && !agent.endsWith(' (produced)');
  });
}
/** What the utility of such a reading is called: “cooling water”. */
export const agentOf = (v: SheetValue) => (/:utility\./.test(v.ref) ? v.label.replace(/ used$/, '').toLowerCase() : 'between its streams');
