// What a person asks beside a figure on the map (ADR-024). A question is kept in this browser as it is raised, and moves into a
// study of theirs when they say so: a row of the study's own project, which the map reads back with the study's place from any
// browser. It leaves as a message the person sends themselves.
import { useMemo } from 'react';
import { create } from 'zustand';
import type { components } from '@/api/types.gen';
import { reviewerName } from '@/store';
import { call } from './http';
import { PROJECT_HEADER } from './project';
import { readStudyPlaces, useStudies } from './studyPlaces';

export type FigureQuestion = components['schemas']['FigureQuestion'];
export interface Raised extends FigureQuestion {
  /** The study it is kept in. Left out while it is this browser's alone. */
  study?: { id: string; name: string };
}

const KEPT = 'openferment-map-questions';
const read = (): FigureQuestion[] => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEPT) ?? '[]');
    return Array.isArray(all) ? all.filter((q): q is FigureQuestion => !!q && ['id', 'subject', 'figure', 'address', 'about', 'words'].every((k) => typeof (q as Record<string, unknown>)[k] === 'string')) : [];
  } catch {
    return [];
  }
};
const useOwn = create<{ all: FigureQuestion[] }>(() => ({ all: typeof localStorage === 'undefined' ? [] : read() }));
/** False where this browser keeps nothing: the question then stands until the page goes. */
function keep(all: FigureQuestion[]): boolean {
  useOwn.setState({ all });
  try {
    localStorage.setItem(KEPT, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => e.key === KEPT && useOwn.setState({ all: read() }));

/** Every question raised on one page of the map, this browser's own and those its studies keep, the oldest first. */
export function useQuestions(subject: string): Raised[] {
  const own = useOwn((s) => s.all);
  const places = useStudies((s) => s.places);
  return useMemo(() => {
    const kept = (places ?? []).flatMap((p) => p.questions.map((q): Raised => ({ ...q, study: { id: p.projectId, name: p.projectName } })));
    return [...own.filter((q) => !kept.some((k) => k.id === q.id)), ...kept].filter((q) => q.subject === subject).sort((a, b) => a.at.localeCompare(b.at));
  }, [own, places, subject]);
}
/** A question is signed with the name this browser holds, or as unnamed: it reaches nobody until its writer sends it. */
export const raise = (q: Omit<FigureQuestion, 'id' | 'by' | 'at'>): boolean => keep([...useOwn.getState().all, { ...q, id: `q-${crypto.randomUUID()}`, by: reviewerName() || 'unnamed', at: new Date().toISOString() }]);

export async function keepInStudy(q: FigureQuestion, project: string, by: string): Promise<void> {
  const { id, subject, figure, address, about, words, at } = q;
  await call(`/api/state/questions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', [PROJECT_HEADER]: project },
    body: JSON.stringify({ value: { id, subject, figure, address, about, words, by, at }, by }),
  });
  await readStudyPlaces();
  keep(useOwn.getState().all.filter((x) => x.id !== id));
}
export async function takeBack(q: Raised, by: string): Promise<void> {
  if (!q.study) return void keep(useOwn.getState().all.filter((x) => x.id !== q.id));
  await call(`/api/state/questions/${encodeURIComponent(q.id)}?by=${encodeURIComponent(by)}`, { method: 'DELETE', headers: { [PROJECT_HEADER]: q.study.id } });
  await readStudyPlaces();
}

// ── a message to send ────────────────────────────────────────────────
/** The question as a message: what it asks, what it asks it of, and the address the figure stands at. Its writer's name stays out. */
export const messageOf = (q: FigureQuestion, page: string, evidence: string[]): { title: string; body: string } => ({
  title: `${page}: ${q.words.split('\n')[0].slice(0, 90)}`,
  body: [q.words, '', `Asked of: ${q.about}`, `Page: ${page}`, `Address in openFerment: ${q.address}`, ...(evidence.length ? ['', 'It rests on:', ...evidence.map((e) => `- ${e}`)] : []), '', `Raised on ${q.at.slice(0, 10)}.`].join('\n'),
});
const ISSUES = 'https://github.com/bytesizedyogurt/openFermentUI/issues/new';
export const issueLink = (m: { title: string; body: string }) => `${ISSUES}?title=${encodeURIComponent(m.title)}&body=${encodeURIComponent(m.body.slice(0, 5000))}`;
