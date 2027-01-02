// The ladder from the map into a plant: where each view opens, what its address is, and how two views take each other's
// place. One push of a hand goes one level. A view opens from what it was asked for on, and closes back into it.
import type { ViewId } from '../chain/types';
import type { Deep } from '../pages/props';
import { at as pages, go } from '../pages/words';
import type { Job, PathwayStep, ReferenceSite } from '../sites';
import type { Preview } from './previews';
import { JOBS, type BesideModel } from './models';

/** The ground seen across the free map, in km. A card opens and closes at one pair, a board at the other. */
export const CARD = { opens: 2500, closes: 3500 };
/** Where a card gains the names of its steps, and then their figures. */
export const UNFOLDS: [number, number] = [900, 300];
export const BOARD = { opens: 120, closes: 180 };

const id = encodeURIComponent;
export const to = {
  ground: (site: string) => `#/site/${id(site)}/ground`,
  view: (site: string, view: ViewId, on: { tab?: string; figure?: string } = {}) => `#/site/${id(site)}/${view}${on.tab ? `/${id(on.tab)}` : ''}${on.figure ? `?figure=${id(on.figure)}` : ''}`,
  board: (site: string) => `#/site/${id(site)}/board`,
  step: (site: string, step: string) => `#/site/${id(site)}/step/${id(step)}`,
  model: (site: string, on: { job?: string; area?: string; lens?: 'process' | 'layout' } = {}) => {
    const q = [on.lens === 'layout' && 'lens=layout', on.job && `job=${id(on.job)}`, on.area && `area=${id(on.area)}`].filter(Boolean).join('&');
    return `#/site/${id(site)}/model${q ? `?${q}` : ''}`;
  },
  unit: (site: string, unit: string) => `#/site/${id(site)}/model/unit/${id(unit)}`,
  lanes: (a: string, b: string, job?: string) => `#/compare/${id(a)}/${id(b)}/boards${job ? `/${id(job)}` : ''}`,
};
export const addressOf = (site: string, d: Deep): string =>
  d.at === 'ground' || d.at === 'tour' ? to.ground(site) : d.at === 'view' ? to.view(site, d.view, d) : d.at === 'board' ? to.board(site) : d.at === 'step' ? to.step(site, d.step) : d.unit ? to.unit(site, d.unit) : to.model(site, d);

// ── the way in and the way out ───────────────────────────────────────
/** The addresses that lie beneath this one in the browser's history, the last on top. Each entry keeps its own, so they hold
 *  through the browser's Back and Forward and through a reload.
 *  The browser hands out the same `history.state` on each read, so a change to this list would shorten the way back. */
const came = (): readonly string[] => (window.history.state as { came?: string[] } | null)?.came ?? [];
/** The address one press back along the way in leads to, if there is one. */
export const beneathThis = (): string | null => came().slice(-1)[0] ?? null;
const keeps = (beneath: readonly string[]) => window.history.replaceState({ ...window.history.state, came: beneath }, '');
/** Whether the board was opened from the site's own panel. A page loaded at a board was opened from neither. */
let from: 'map' | 'site' = 'map';
export const openedFrom = () => from;
export const opensFrom = (what: 'map' | 'site') => (from = what);

/** The step of a site a closer view was opened from, if it was. */
export const cameByStep = (site: string): string | null => {
  const head = `#/site/${id(site)}/step/`;
  const last = came().filter((c) => c.startsWith(head)).pop();
  return last ? decodeURIComponent(last.slice(head.length)) : null;
};
/** The view of the model a unit was opened from, if it was. */
export const cameByModel = (site: string): string | null => {
  const last = came().slice(-1)[0];
  return last?.startsWith(`#/site/${id(site)}/model`) && !last.includes('/unit/') ? last : null;
};
const here = () => window.location.hash || '#/';
/** One level in. */
export function into(hash: string) {
  if (here() === hash) return;
  const beneath = [...came(), here()];
  go(hash);
  keeps(beneath);
}
/** Out to a wider view: back along the way in where it leads there, so the browser's own Back finds the same steps. */
export function out(hash: string) {
  const beneath = came();
  const i = beneath.lastIndexOf(hash);
  if (i >= 0) window.history.go(i - beneath.length);
  else across(hash);
}
/** The same level, another thing: it takes this one's place in the way back. */
export function across(hash: string) {
  const beneath = came();
  window.location.replace(hash);
  keeps(beneath);
}
/** What the map showed as a closer view opened: a view of the plant's chain, its panel, or neither. */
export const mapUnder = (site: string) => {
  const chain = came().filter((c) => VIEWED.test(c) && c.startsWith(`#/site/${id(site)}/`)).pop();
  return from !== 'site' ? pages.map : (chain ?? pages.site(site));
};
const VIEWED = /^#\/site\/[^/]+\/(supply|industry|markets|water)\b/;
/** One press back along the way in, or to a page where this one was opened by its address. */
export function back(otherwise: string) {
  if (came().length) window.history.back();
  else across(otherwise);
}

// ── what is at a place on the ladder ─────────────────────────────
export interface Place {
  /** The address of a view, or `map`. */
  key: string;
  site: string;
  deep: Deep | null;
  /** How close it is: 0 for the map. */
  depth: number;
}
export const MAP: Place = { key: 'map', site: '', deep: null, depth: 0 };
export function placeOf(site: string, deep: Deep): Place {
  const depth = deep.at === 'model' ? (deep.unit ? 6 : deep.area || deep.job ? 5 : 4) : deep.at === 'step' ? 3 : 2;
  return { key: addressOf(site, deep), site, deep, depth };
}
/** The place an address of the ladder names. */
export function placeAt(hash: string): Place {
  const [path, query] = hash.replace(/^#/, '').split('?');
  const [, site = '', at, a, b] = path.split('/').filter(Boolean).map(decodeURIComponent);
  const q = new URLSearchParams(query);
  if (at === 'step' && a) return placeOf(site, { at, step: a });
  if (at === 'model') return placeOf(site, { at, lens: q.get('lens') === 'layout' ? 'layout' : 'process', job: q.get('job') ?? undefined, area: q.get('area') ?? undefined, unit: a === 'unit' ? b : undefined });
  return at === 'board' ? placeOf(site, { at }) : MAP;
}

export interface Way {
  key: string;
  label: string;
  go: () => void;
  /** The view it opens, which then comes under the hand. Left out for a way that stays inside this view. */
  to?: Place;
}
export const wayIn = (hash: string, label: string): Way => ({ key: hash, label, go: () => into(hash), to: placeAt(hash) });
export const wayOut = (hash: string, label: string): Way => ({ key: hash, label, go: () => out(hash), to: placeAt(hash) });

// ── the two lanes ────────────────────────────────────────────────────
type Unit = NonNullable<Preview['sheet']>['units'][number];
export interface Cell {
  jobs: Job[];
  units: Unit[];
}
/** What a unit is told by before the pumps, mixers and exchangers round it. */
const PLAIN = new Set(['pump', 'mixer', 'splitter', 'exchanger', 'heater', 'condenser', 'tank', 'agitated-tank', 'conveyor', 'unknown', 'separator']);
export const telling = (units: Unit[]): Unit[] => [...units].sort((a, b) => Number(PLAIN.has(a.symbol)) - Number(PLAIN.has(b.symbol)));

export const jobsUnder = (model: BesideModel, step: PathwayStep): Job[] => model.under?.[step.id] ?? [step.does];
export const unitsFor = (preview: Preview, jobs: Job[]): Unit[] => telling((preview.sheet?.units ?? []).filter((u) => jobs.includes(preview.jobs[u.id])));
/** What most of an area's units do. */
export function jobOfArea(preview: Preview, area: { unitIds: string[] }): Job {
  const n = new Map<Job, number>();
  for (const u of area.unitIds) n.set(preview.jobs[u], (n.get(preview.jobs[u]) ?? 0) + 1);
  return [...n].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
/** Under each published step, the model's units that do its job; and the jobs the model has that no step was published for. */
export function cellsOf(site: ReferenceSite, model: BesideModel, preview: Preview): { under: Map<string, Cell>; rest: (Cell & { job: Job })[] } {
  const under = new Map<string, Cell>();
  const taken = new Set<Job>();
  for (const s of site.pathway) {
    if (s.role === 'aside') continue;
    const jobs = jobsUnder(model, s);
    jobs.forEach((j) => taken.add(j));
    under.set(s.id, { jobs, units: unitsFor(preview, jobs) });
  }
  const rest = JOBS.filter((j) => !taken.has(j)).map((job) => ({ job, jobs: [job], units: unitsFor(preview, [job]) }));
  return { under, rest: rest.filter((c) => c.units.length > 0) };
}
