// Making a study at a place: a private project, then the site it is at, as one record in it (ADR-021). The two go to the
// service one after the other. Both ids are chosen before the first press, so a press again after a lost answer goes on
// with the same project.
import { useStore } from '@/store';
import type { components } from '@/api/types.gen';
import type { LatLon } from '@/atlas/contract';
import type { ReferenceSite } from '@/atlas/sites/types';
import type { ContextRecord } from './contexts';
import { ServiceRefused, call } from './http';
import { PROJECT_HEADER, type Project } from './project';
import { placeName, placeOf } from './studyPlaces';

const nowStamp = () => `${new Date().toISOString().slice(0, 19)}Z`;

/** What a study's site is taken from: a site of the directory with its edition, or a point a person chose. */
export type Ground = { site: ReferenceSite; edition: string } | { at: LatLon; name: string };

export interface StudyPlan {
  /** The project it is made in: a new one, by an id chosen here, or one that stands already. */
  project: { id: string; name: string; description: string; made: boolean };
  recordId: string;
  ground: Ground;
  /** Notes for a project that stands already; a new one carries them as its description. */
  note: string;
  /** The record of the place the study has now, when it is moved: the same record is saved at the new one. */
  moves?: ContextRecord;
}

/** A project's id from its name: readable, and unlike any other. */
export function projectId(name: string, tail: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  return slug ? `${slug}-${tail}` : `study-${tail}`;
}

/** The record of the study's site. A site of the directory gives its position with the document it is read in; a point a person chose names them as its source. */
export function siteRecord(plan: Pick<StudyPlan, 'recordId' | 'ground' | 'note'>, by: string, at: string): ContextRecord {
  const { ground } = plan;
  const common = { id: plan.recordId, kind: 'site' as const, span: null, readings: [], note: plan.note.trim() || null, standing: 'assumed' as const, by, at };
  if ('at' in ground)
    return { ...common, name: ground.name, latitude: ground.at.latitude, longitude: ground.at.longitude, source: `Chosen on the map by ${by}`, sourceUrl: null, date: null, scope: null, reference: null };
  const { site, edition } = ground;
  const from = site.sources.find((s) => s.id === site.position.source);
  return {
    ...common,
    name: site.name,
    latitude: site.position.latitude,
    longitude: site.position.longitude,
    source: from ? `${from.title}, ${from.publisher}` : site.position.locator,
    sourceUrl: from?.url ?? null,
    date: from?.date ?? null,
    scope: site.position.pointIs,
    reference: { site: site.id, edition },
  };
}

type Kept = components['schemas']['StateKept'];

/** Makes what is left of the plan to make. `made` is called once the project stands, so a failure after it can say so. */
export async function makeStudy(plan: StudyPlan, by: string, made: (p: Project) => void): Promise<void> {
  const { project } = plan;
  const own = { [PROJECT_HEADER]: project.id };
  if (!project.made) made(await newProject(project, by));
  else if (!plan.moves) {
    // A project that stands may have been given its place in another window since this one read it.
    const place = placeOf((await call<components['schemas']['ProjectState']>('/api/state', { headers: own })).contexts ?? []);
    if (place && place.id !== plan.recordId) {
      await seen(project.id);
      throw new ServiceRefused(409, `This study already has a location: ${placeName(place)}, saved by ${place.by}. Close this window to see it. You can move it from there.`);
    }
  }
  const at = nowStamp();
  await call<Kept>(`/api/state/contexts/${encodeURIComponent(plan.recordId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...own },
    body: JSON.stringify({ value: { ...siteRecord(plan, by, at), ...(plan.moves ? { note: plan.moves.note } : {}) }, by }),
  });
  await seen(project.id);
}

/** The open project's own rows are held by the page, so it reads them again. */
async function seen(project: string): Promise<void> {
  if (useStore.getState().projectId === project) await useStore.getState().hydrateProjectState();
}

/** Whether a place can be moved as a whole: it was assumed, and nothing was read at it. */
export const mayMove = (r: ContextRecord): boolean => r.kind === 'site' && r.standing === 'assumed' && !r.span && !r.readings?.length;

async function newProject(p: StudyPlan['project'], by: string): Promise<Project> {
  try {
    return await call<Project>('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, name: p.name.trim(), description: p.description.trim(), by }),
    });
  } catch (e) {
    // An answer lost on the way leaves the project made, and its id says it is this one.
    if (!(e instanceof ServiceRefused) || e.status !== 409) throw e;
    const mine = (await call<Project[]>('/api/projects')).find((x) => x.id === p.id && x.createdBy === by);
    if (!mine) throw e;
    return mine;
  }
}
