// One plain line drawing for each job a step does, and for the ways to and from a plant. It is a sign for the job, in the
// ink of what is published, and shows no equipment of any plant. Each is drawn twice on one grid: for a row of small signs,
// and for a block of a board, with one weight of line at each size.
import type { Job } from '../sites';

export type Sign = Job | 'land' | 'rail' | 'ship' | 'destination';

const LARGE: Record<Sign, string> = {
  feed: 'M8 40V24M8 28c-4-1-5-4-5-7 4 0 5 3 5 7zM8 28c4-1 5-4 5-7-4 0-5 3-5 7zM8 21c-3-2-3-6 0-9 3 3 3 7 0 9zM18 40h26M22 40c1-9 5-14 9-14s8 5 9 14M31 19v-7M27.500 15.500 31 19l3.500-3.500',
  prepare: 'M8 8h32l-9 14H17zM24 22v6M17 34a7 7 0 1 0 14 0 7 7 0 1 0-14 0zM24 30v8M20 34h8',
  pretreat: 'M12 14a12 5 0 0 1 24 0v20a12 5 0 0 1-24 0zM12 14a12 5 0 0 0 24 0M24 23c-3 4-4 5-4 7a4 4 0 0 0 8 0c0-2-1-3-4-7z',
  hydrolyse: 'M6 18h8M18 18h8M30 18h8M10 12v12M22 12v12M34 12v12M10 36a3 3 0 1 0 .1 0M24 38a3 3 0 1 0 .1 0M38 34a3 3 0 1 0 .1 0M16 27l-3 5M23 27v7M30 27l4 5',
  ferment: 'M13 12a11 4 0 0 1 22 0v25a11 4 0 0 1-22 0zM13 12a11 4 0 0 0 22 0M13 21c4 2 7-2 11 0s7 2 11 0M20 32a1.800 1.800 0 1 0 .1 0M26 27a1.800 1.800 0 1 0 .1 0M29 34a1.800 1.800 0 1 0 .1 0',
  separate: 'M18 9a6 3 0 0 1 12 0v31a6 3 0 0 1-12 0zM18 16h9M30 21h-9M18 26h9M30 31h-9M30 11h7v7M30 38h8M10 24h8M15 21l3 3-3 3',
  product: 'M8 18l16-8 16 8v22H8zM8 18h32M24 24c-4 5-5 6-5 9a5 5 0 0 0 10 0c0-3-1-4-5-9z',
  coproduct: 'M4 40h40M8 40c3-11 8-15 12-15s6 3 8 7c2-3 4-4 6-4 4 0 6 4 8 12M14 14h8M26 10v9M31 15h5',
  supply: 'M27 6 13 26h10l-3 16 15-21H25z',
  land: 'M4 40 13 20h22l9 20zM24 20v20M18.500 20 14 40M29.500 20 34 40M36 8a4 4 0 1 0 .1 0',
  rail: 'M17 6 9 42M31 6l8 36M15.500 13h17M14 20h20M12.500 27h23M11 34h26',
  ship: 'M6 27h36l-6 12H12zM14 27V17h20v10M20 17v-7h6v7M4 43c3-2 5-2 8 0s5 2 8 0 5-2 8 0 5 2 8 0 5-2 8 0',
  destination: 'M24 43C15 32 11 25 11 19a13 13 0 0 1 26 0c0 6-4 13-13 24zM24 14a5 5 0 1 0 .1 0',
};
const SMALL: Record<Sign, string> = {
  feed: 'M4.500 14V6.500M4.500 9.500C2.800 9.200 2 8 2 6.300c1.700.1 2.500 1.300 2.500 3.200zM4.500 9.500C6.200 9.200 7 8 7 6.300 5.300 6.400 4.500 7.600 4.500 9.500zM4.500 5.300C3.500 4.300 3.500 3 4.500 1.800c1 1.200 1 2.500 0 3.500zM8.500 14c.5-3.200 1.800-4.800 3-4.800s2.500 1.600 3 4.800z',
  prepare: 'M2.500 2.500h11L10 7H6zM8 7v2M5.500 11.500a2.500 2.500 0 1 0 5 0 2.500 2.500 0 1 0-5 0z',
  pretreat: 'M3.500 4c0-1 2-1.800 4.500-1.800s4.500.8 4.500 1.800v8c0 1-2 1.800-4.500 1.800S3.500 13 3.500 12zM3.500 4c0 1 2 1.800 4.500 1.800s4.500-.8 4.500-1.800M8 8c-1 1.300-1.300 1.700-1.300 2.300a1.300 1.300 0 0 0 2.600 0C9.300 9.700 9 9.300 8 8z',
  hydrolyse: 'M1.800 4.500h3.400M6.300 4.500h3.400M10.800 4.500h3.400M3.500 2.300v4.400M8 2.300v4.400M12.500 2.300v4.400M3.500 10a1.500 1.500 0 1 0 .01 0M8 11a1.500 1.500 0 1 0 .01 0M12.500 10a1.500 1.500 0 1 0 .01 0',
  ferment: 'M3.500 4c0-1 2-1.800 4.500-1.800s4.500.8 4.500 1.800v8c0 1-2 1.800-4.500 1.800S3.500 13 3.500 12zM3.500 4c0 1 2 1.800 4.500 1.800s4.500-.8 4.500-1.800M6.300 10.300a.7.7 0 1 0 .01 0M9.700 8.500a.7.7 0 1 0 .01 0',
  separate: 'M5.500 3.300C5.500 2.500 6.600 2 8 2s2.500.5 2.500 1.300v9.400c0 .8-1.100 1.300-2.500 1.300s-2.500-.5-2.500-1.300zM5.500 6h3M10.500 8.500h-3M5.500 11h3M2 8.500h3.500M10.500 4h3v2.500',
  product: 'M2.500 6.500 8 3l5.500 3.500v7h-11zM8 7.500c-1.300 1.600-1.700 2.100-1.700 3a1.700 1.700 0 0 0 3.400 0c0-.9-.4-1.400-1.700-3z',
  coproduct: 'M1.500 13.500h13M2.500 13.500c.9-3.800 2.300-5.200 3.700-5.200s2.200 1.200 2.800 2.600c.6-1 1.200-1.400 2-1.400 1.300 0 2.100 1.400 2.600 4M4.500 4h3M10.500 2.500v3.500',
  supply: 'M9 1.800 3.800 9h3.600l-.9 5.200L12.200 7H8.400z',
  land: 'M1.500 13.500 4.500 6.500h7l3 7zM8 6.500v7M6.300 6.500 5 13.500M9.700 6.500 11 13.500M12.500 1.800a1.300 1.300 0 1 0 .01 0',
  rail: 'M5.700 2 3 14M10.300 2 13 14M5 5.200h6M4.300 8.500h7.400M3.500 11.800h9',
  ship: 'M2 8.500h12l-2 4H4zM5 8.500v-3h6v3M8 5.500v-3',
  destination: 'M8 14.300C5 10.800 3.600 8.500 3.600 6.400a4.400 4.400 0 0 1 8.800 0c0 2.100-1.400 4.400-4.400 7.900zM8 5a1.500 1.500 0 1 0 .01 0',
};

export function Glyph({ job, size = 48 }: { job: Sign; size?: number }) {
  const small = size < 32;
  const grid = small ? 16 : 48;
  return (
    <svg className="st-glyph" viewBox={`0 0 ${grid} ${grid}`} width={size} height={size} aria-hidden="true" focusable="false">
      <path d={(small ? SMALL : LARGE)[job]} fill="none" stroke="currentColor" strokeWidth={small ? 1.25 : 2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
