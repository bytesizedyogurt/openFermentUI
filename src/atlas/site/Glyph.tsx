// One plain line drawing for each job a step does. It is a sign for the job, in the ink of what is published, and shows no
// equipment of any plant.
import type { Job } from '../sites';

const LINES: Record<Job, string> = {
  feed: 'M8 40V24M8 28c-4-1-5-4-5-7 4 0 5 3 5 7zM8 28c4-1 5-4 5-7-4 0-5 3-5 7zM8 21c-3-2-3-6 0-9 3 3 3 7 0 9zM18 40h26M22 40c1-9 5-14 9-14s8 5 9 14M31 19v-7M27.500 15.500 31 19l3.500-3.500',
  prepare: 'M8 8h32l-9 14H17zM24 22v6M17 34a7 7 0 1 0 14 0 7 7 0 1 0-14 0zM24 30v8M20 34h8',
  pretreat: 'M12 14a12 5 0 0 1 24 0v20a12 5 0 0 1-24 0zM12 14a12 5 0 0 0 24 0M24 23c-3 4-4 5-4 7a4 4 0 0 0 8 0c0-2-1-3-4-7z',
  hydrolyse: 'M6 18h8M18 18h8M30 18h8M10 12v12M22 12v12M34 12v12M10 36a3 3 0 1 0 .1 0M24 38a3 3 0 1 0 .1 0M38 34a3 3 0 1 0 .1 0M16 27l-3 5M23 27v7M30 27l4 5',
  ferment: 'M13 12a11 4 0 0 1 22 0v25a11 4 0 0 1-22 0zM13 12a11 4 0 0 0 22 0M13 21c4 2 7-2 11 0s7 2 11 0M20 32a1.800 1.800 0 1 0 .1 0M26 27a1.800 1.800 0 1 0 .1 0M29 34a1.800 1.800 0 1 0 .1 0',
  separate: 'M18 9a6 3 0 0 1 12 0v31a6 3 0 0 1-12 0zM18 16h9M30 21h-9M18 26h9M30 31h-9M30 11h7v7M30 38h8M10 24h8M15 21l3 3-3 3',
  product: 'M8 18l16-8 16 8v22H8zM8 18h32M24 24c-4 5-5 6-5 9a5 5 0 0 0 10 0c0-3-1-4-5-9z',
  coproduct: 'M4 40h40M8 40c3-11 8-15 12-15s6 3 8 7c2-3 4-4 6-4 4 0 6 4 8 12M14 14h8M26 10v9M31 15h5',
  supply: 'M27 6 13 26h10l-3 16 15-21H25z',
};

export function Glyph({ job, size = 48 }: { job: Job; size?: number }) {
  return (
    <svg className="st-glyph" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false">
      <path d={LINES[job]} fill="none" stroke="currentColor" strokeWidth={48 / size > 1.4 ? 2.6 : 1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
