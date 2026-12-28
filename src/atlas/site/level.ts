// The ladder as one line from the markets of a plant to the inside of a unit: which stops it has, where a view stands on it, and what
// lies one stop closer or wider. The rail draws it (Rail.tsx) and the tour goes along it.
import { create } from 'zustand';
import type { ReferenceSite } from '../sites';
import { cameByModel, cameByStep, MAP, mapUnder, out, placeAt, to, wayIn, type Place, type Way } from './ladder';
import type { Preview } from './previews';
import { regionOf, sourcesOf } from './says';

export const STOPS = ['Markets', 'Industry', 'Supply', 'Plant', 'Step', 'Model', 'Unit', 'Inside'] as const;
export const AT = { markets: 0, industry: 1, supply: 2, plant: 3, step: 4, model: 5, unit: 6, inside: 7 };

/** The ground across the free map at the first three stops, in km. */
export const KM = [6000, 2400, 300];
export function levelOfKm(km: number): number {
  const [markets, industry, supply] = KM;
  const v = km > industry ? 1 - Math.log(km / industry) / Math.log(markets / industry) : 1 + Math.log(industry / km) / Math.log(industry / supply);
  return Math.max(0, Math.min(AT.supply, v));
}
export function kmOfLevel(v: number): number {
  const i = v < 1 ? 0 : 1;
  return KM[i] * Math.pow(KM[i + 1] / KM[i], v - i);
}
/** Where a closer view stands, by its place on the ladder. The map stands where its ground says. */
export const levelOf = (p: Place, km: number): number => (p.depth === 0 ? levelOfKm(km) : p.depth <= 3 ? p.depth + 1 : p.depth <= 5 ? AT.model : AT.unit);

// ── the inside of the unit in hand ───────────────────────────────────
/** The stops of the unit that is open, as its view gives them. */
export const useInside = create<{ n: number; i: number; open: ((i: number) => void) | null }>(() => ({ n: 0, i: 0, open: null }));

// ── what lies one stop on ────────────────────────────────────────────
/** The step to open where none was named: the one that depends on the most sources. */
export const chiefStep = (site: ReferenceSite) => site.pathway.filter((s) => s.role === 'step').reduce((a, b) => (sourcesOf(site, b) > sourcesOf(site, a) ? b : a));
/** The unit to open where none was named: the first column drawn to its recorded height and width, else the first with any size. */
export function chiefUnit(preview: Preview): string | null {
  const all = new Map(preview.sizes.map((s) => [s.unitId, s]));
  const units = preview.sheet?.units ?? [];
  const has = (one: (s: Preview['sizes'][number]) => unknown) => units.find((u) => ((s) => s && one(s))(all.get(u.id)))?.id;
  return has((s) => s.diameter && s.length && s.lying === false) ?? has((s) => s.diameter) ?? units[0]?.id ?? null;
}
export function closerOf(at: Place, site: ReferenceSite, preview: Preview | null, skip = false): Way | null {
  if (at.deep?.at === 'board' && !skip) {
    const s = chiefStep(site);
    return wayIn(to.step(site.id, s.id), s.label);
  }
  // A plant the library has no model for ends at its steps.
  if (!site.model) return null;
  if (at.deep?.at === 'board') return wayIn(to.model(site.id), 'the example model');
  if (at.deep?.at === 'step') {
    const step = at.deep.step;
    const does = site.pathway.find((s) => s.id === step)?.does;
    return wayIn(to.model(site.id, { job: does }), 'the example model');
  }
  if (at.deep?.at === 'model' && !at.deep.unit && preview) {
    const u = chiefUnit(preview);
    return u ? wayIn(to.unit(site.id, u), u) : null;
  }
  return null;
}
export function widerOf(at: Place, site: ReferenceSite, skip = false): Way | null {
  const back = (hash: string, label: string): Way => ({ key: hash, label, go: () => out(hash), to: placeAt(hash) });
  if (at.deep?.at === 'board') return { key: 'map', label: `the map of ${regionOf(site)}`, go: () => out(mapUnder(site.id)), to: MAP };
  if (at.deep?.at === 'step') return back(to.board(site.id), site.name);
  if (at.deep?.at === 'model' && at.deep.unit) return back(cameByModel(site.id) ?? to.model(site.id), 'the example model');
  if (at.deep?.at === 'model') {
    const step = site.pathway.find((s) => s.id === cameByStep(site.id)) ?? chiefStep(site);
    return skip ? back(to.board(site.id), site.name) : back(to.step(site.id, step.id), step.label);
  }
  return null;
}
