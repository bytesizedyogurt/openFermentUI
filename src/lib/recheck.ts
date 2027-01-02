// The records corrected or rejected after a result used them (GET /api/studies/recheck, core's
// studies/recheck.py), read for the open project and again after a review decision.
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import type { components } from '@/api/types.gen';
import { useStore } from '@/store';
import { call } from './http';

export type RecheckRow = components['schemas']['RecheckRow'];
export type RecheckRunbook = components['schemas']['RecheckRunbook'];

interface Held {
  state: 'loading' | 'ready' | 'failed';
  rows: RecheckRow[];
  /** The number of records listed; null until a read succeeds. */
  count: number | null;
  /** The service's message where the read failed. */
  error: string | null;
}

const UNREAD: Held = { state: 'loading', rows: [], count: null, error: null };
const useHeld = create<Held>(() => UNREAD);

// What the last read was asked for: the project and its decisions (`decided`). Empty after a failed read.
let asked: (string | null)[] = [];
// The last ask has no answer yet.
let pending = false;

/** The decisions made here and those the service holds, as text. An overlay refresh with the same ones gives the same text. */
function decided(made: Record<string, string>, served: Record<string, { at: string }> = {}): string {
  return JSON.stringify([Object.entries(made).sort(), Object.entries(served).map(([id, d]) => [id, d.at]).sort()]);
}

function read(key: (string | null)[]) {
  if (key.every((k, i) => k === asked[i])) return;
  if (key[0] !== asked[0]) useHeld.setState(UNREAD);
  asked = key;
  pending = true;
  // An answer to an earlier ask is left out: it may predate a decision.
  call<components['schemas']['Recheck']>('/api/studies/recheck').then(
    ({ rows, records }) => {
      if (asked !== key) return;
      pending = false;
      useHeld.setState({ state: 'ready', rows, count: records, error: null });
    },
    (e: unknown) => {
      if (asked !== key) return;
      pending = false;
      // The next component to mount reads again.
      asked = [];
      useHeld.setState({ state: 'failed', rows: [], count: null, error: e instanceof Error ? e.message : String(e) });
    },
  );
}

/**
 * What happened, after the run, to a record the run used: a rejection, a correction, or null. A decision counts when
 * it is later than the run, made at `at`.
 */
function sourceChange(rows: RecheckRow[], runId: string, at: string): 'corrected' | 'rejected' | null {
  const later = rows.filter((r) => r.runs.includes(runId) && Date.parse(r.decidedAt) > Date.parse(at));
  if (later.length === 0) return null;
  return later.some((r) => r.rejected) ? 'rejected' : 'corrected';
}

/** The recheck list of the open project. Every component that calls it shares one read. */
export function useRecheck() {
  const held = useHeld();
  const project = useStore((s) => s.projectId);
  const decisionAt = useStore((s) => s.decisionAt);
  // A decision made here moves `decisionAt` before the service has it, and the service's copy once it does.
  const served = useStore((s) => s.overlay?.records);
  const decisions = useMemo(() => decided(decisionAt, served), [decisionAt, served]);
  useEffect(() => {
    if (project) read([project, decisions]);
  }, [project, decisions]);
  return {
    ...held,
    sourceOf: (runId: string, at: string) => sourceChange(held.rows, runId, at),
    retry: () => {
      // A request still in flight for these decisions serves as the new read.
      if (!pending) asked = [];
      read([project, decisions]);
    },
  };
}
