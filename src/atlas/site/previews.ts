// A library plant as the service draws it before any project (GET /api/library/{plant}/preview). One is asked for at a time,
// as soon as the map has been still for a moment, so a model is usually built before a person comes to it.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { components } from '@/api/types.gen';
import { call, ServiceDown } from '@/lib/http';
import type { ScaleLadder } from '@/lib/scales';
import { readable } from '@/lib/sheet';

export type Preview = components['schemas']['LibraryPreview'];
export interface Held {
  status: 'asking' | 'building' | 'ready' | 'unavailable' | 'silent';
  /** Why it is not here, with the reason. */
  words: string;
  /** When the build began, by this page's clock, and how long one may take, in ms. */
  since: number;
  takes: number;
  preview: Preview | null;
}
interface Store {
  held: Record<string, Held>;
}
const usePreviews = create<Store>(() => ({ held: {} }));
const asking = new Map<string, Promise<void>>();

const AGAIN = 1500;
const LATER = 5000;
const fresh = (): Held => ({ status: 'asking', words: '', since: performance.now(), takes: 60_000, preview: null });
const put = (plant: string, h: Partial<Held>) => usePreviews.setState((s) => ({ held: { ...s.held, [plant]: { ...(s.held[plant] ?? fresh()), ...h } } }));
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function follow(plant: string) {
  for (;;) {
    try {
      const p = await call<Preview>(`/api/library/${encodeURIComponent(plant)}/preview`);
      if (p.status === 'ready' && p.sheet) return put(plant, { status: 'ready', words: p.words, preview: { ...p, sheet: readable(p.sheet) } });
      if (p.status === 'unavailable') return put(plant, { status: 'unavailable', words: p.words });
      put(plant, { status: 'building', words: p.words, since: performance.now() - (p.forSeconds ?? 0) * 1000, takes: (p.mayTakeSeconds ?? 60) * 1000 });
      await rest(AGAIN);
    } catch (e) {
      const silent = e instanceof ServiceDown && e.kind !== 'error';
      put(plant, { status: silent ? 'silent' : 'unavailable', words: e instanceof Error ? e.message : String(e) });
      if (!silent) return;
      await rest(LATER);
    }
  }
}
/** Ask for a plant until it stands here or cannot. Two who ask wait for one answer. */
export function ask(plant: string): Promise<void> {
  const held = usePreviews.getState().held[plant];
  if (held?.status === 'ready') return Promise.resolve();
  let on = asking.get(plant);
  if (!on) {
    if (!held || held.status === 'unavailable') put(plant, { status: 'asking', words: '' });
    on = follow(plant).finally(() => asking.delete(plant));
    asking.set(plant, on);
  }
  return on;
}
/** A plant as it is here now, where it has come. */
export const previewHeld = (plant: string): Preview | null => usePreviews.getState().held[plant]?.preview ?? null;
export function usePreview(plant: string | null): Held | null {
  const held = usePreviews((s) => (plant ? (s.held[plant] ?? null) : null));
  useEffect(() => {
    if (plant) void ask(plant);
  }, [plant]);
  return held;
}

const ladders = new Map<string, Promise<ScaleLadder>>();
const here = new Map<string, ScaleLadder>();
/** The same where it has already come, so that a view can open on it. */
export const ladderHeld = (plant: string, ref: string): ScaleLadder | null => here.get(`${plant} ${ref}`) ?? null;
/** One unit of a plant, wider and closer. */
export function ladderOf(plant: string, ref: string): Promise<ScaleLadder> {
  const key = `${plant} ${ref}`;
  let l = ladders.get(key);
  if (!l) {
    l = call<ScaleLadder>(`/api/library/${encodeURIComponent(plant)}/preview/scales?ref=${encodeURIComponent(ref)}`);
    l.then((v) => here.set(key, v)).catch(() => ladders.delete(key));
    ladders.set(key, l);
  }
  return l;
}

/** How long a hand stays on a unit before its record is asked for, and how many are asked for at once. */
const DWELL = 150;
const MOST = 2;
let dwell: ReturnType<typeof setTimeout> | undefined;
let near = '';
let on = 0;
/** Reads a unit's record before a person goes in, once the hand has stayed on it. */
export function ahead(plant: string, unit: string | null) {
  const key = unit ? `${plant} unit:${unit}` : '';
  if (key === near) return;
  near = key;
  clearTimeout(dwell);
  if (!unit || ladders.has(key)) return;
  dwell = setTimeout(() => {
    if (on >= MOST) return;
    on += 1;
    void ladderOf(plant, `unit:${unit}`).then(
      () => (on -= 1),
      () => (on -= 1),
    );
  }, DWELL);
}
