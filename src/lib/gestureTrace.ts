// A log of what a hand did and what it moved, for finding out why a gesture felt wrong. It is built in only where
// VITE_TRACE is set (`VITE_TRACE=1 pnpm build`); elsewhere every call here is nothing.
export interface Traced {
  at: number;
  /** The surface or the step that wrote it. */
  by: string;
  [what: string]: unknown;
}
const ON = !!(import.meta as { env?: Record<string, string> }).env?.VITE_TRACE;
export const traced: (line: Traced) => void = ON
  ? (line) => {
      const w = window as unknown as { __gestures?: Traced[] };
      (w.__gestures ??= []).push(line);
      if (w.__gestures.length > 20000) w.__gestures.splice(0, 10000);
    }
  : () => {};
