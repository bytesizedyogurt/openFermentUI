// A plant run on its package's own values, asked for on a project's empty sheet or on Runs and studies, and followed to
// its end whichever screen is open.
//
// The service computes one run once: an ask of a run that is under way joins it, and an ask of one it keeps is answered
// from its row (engine/runs.py `_once`). So an answer lost on the way, a service that went quiet and a page that was
// loaded again are each met by the same ask, which this browser keeps until the run has ended.
import { useLayoutEffect } from 'react';
import { create } from 'zustand';
import { useSheet } from '@/workspace/state';
import { postdocHealth } from './postdoc';
import { StudiesDown, StudiesRefused, runPlant, type RunReport } from './studies';

/** A run as a person asked for it. */
export interface AskedRun {
  project: string;
  plant: string;
  configuration: string | null;
  by: string;
  /** When it was asked for, in milliseconds since 1970. */
  at: number;
  /** The thing on its sheet to open on, where the person was looking at one as they asked. */
  opens?: string;
}

/** Why no run came of it. `refused`: the engine's words on these values. `failed`: the service could not run it, and saved nothing. */
export interface RunProblem {
  kind: 'refused' | 'failed';
  plant: string;
  words: string;
}

interface PlantRunState {
  /** The run being waited for. */
  asked: AskedRun | null;
  /** The service does not answer, so the ask waits for it. */
  silent: boolean;
  report: RunReport | null;
  /** The thing the finished run opens on. */
  opens: string | null;
  problem: RunProblem | null;
  ask: (run: Omit<AskedRun, 'at'>) => void;
  /** Go on waiting for the run this browser asked for in the project before the page was loaded, if there is one. */
  resume: (project: string) => void;
  /** Put away what the last run came to. */
  clear: () => void;
}

/** An ask older than this is over: a run takes a minute or two, so what it was for has passed. */
const STANDS_MS = 15 * 60_000;
/** How long until a service that went quiet is looked for again, and how long it has to say that it is up. */
const AGAIN_MS = 2000;
const HEALTH_MS = 4000;
const up = () => postdocHealth(AbortSignal.timeout(HEALTH_MS)).then(() => true, () => false);

const keyOf = (project: string) => `openferment-plant-run:${project}`;
function keep(run: AskedRun): void {
  try {
    localStorage.setItem(keyOf(run.project), JSON.stringify(run));
  } catch {
    /* a full or closed store saves nothing, and the page follows the run while it is open */
  }
}
function forget(project: string): void {
  try {
    localStorage.removeItem(keyOf(project));
  } catch {
    /* as above */
  }
}
/** Keep an ask for the page that opens next in its project. */
export const keepRun = (asked: Omit<AskedRun, 'at'>): void => keep({ ...asked, at: Date.now() });
/** The ask this browser saved for the project, while it stands. */
export function keptRun(project: string, now = Date.now()): AskedRun | null {
  try {
    const run = JSON.parse(localStorage.getItem(keyOf(project)) ?? 'null') as AskedRun | null;
    if (run?.project === project && run.plant && run.by && now - run.at < STANDS_MS) return run;
  } catch {
    /* read as none */
  }
  forget(project);
  return null;
}

export const usePlantRun = create<PlantRunState>((set, get) => {
  const follow = async (run: AskedRun) => {
    const mine = () => get().asked === run;
    const end = (came: Partial<PlantRunState>) => {
      forget(run.project);
      if (mine()) set({ asked: null, silent: false, ...came });
    };
    while (mine()) {
      try {
        end({ opens: run.opens ?? null, report: await runPlant(run.plant, run.configuration, run.by, run.project) });
        // The rail and the header open the places that wait for a first flowsheet, whichever screen is open.
        if (useSheet.getState().project === run.project) void useSheet.getState().refreshLists();
        return;
      } catch (e) {
        if (e instanceof StudiesDown && e.kind !== 'error' && Date.now() - run.at < STANDS_MS) {
          set({ silent: e.kind === 'silent' });
          do await new Promise((r) => setTimeout(r, AGAIN_MS));
          while (mine() && Date.now() - run.at < STANDS_MS && !(await up()));
          if (mine()) set({ silent: false });
          continue;
        }
        const words = e instanceof StudiesDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e);
        return end({ problem: { kind: e instanceof StudiesRefused && e.status === 422 ? 'refused' : 'failed', plant: run.plant, words } });
      }
    }
  };
  const start = (run: AskedRun) => {
    set({ asked: run, silent: false, report: null, problem: null });
    void follow(run);
  };
  return {
    asked: null,
    silent: false,
    report: null,
    opens: null,
    problem: null,
    ask: (asked) => {
      if (get().asked) return;
      const run = { ...asked, at: Date.now() };
      keep(run);
      start(run);
    },
    resume: (project) => {
      const run = get().asked ? null : keptRun(project);
      if (run) start(run);
    },
    clear: () => set({ report: null, problem: null }),
  };
});

/** Wait for the run this browser asked for in the project: before the page was loaded, or since then in another window. */
export function useKeptRun(project: string | null): void {
  const resume = usePlantRun((s) => s.resume);
  useLayoutEffect(() => {
    if (!project) return;
    resume(project);
    const look = (e: StorageEvent) => {
      if (e.key === keyOf(project) && e.newValue) resume(project);
    };
    window.addEventListener('storage', look);
    return () => window.removeEventListener('storage', look);
  }, [project, resume]);
}
