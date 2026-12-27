// Whether a person asked for recorded sizes alone: then nothing is drawn to a size that a drawing rule worked out.
import { create } from 'zustand';
import type { Preview } from '../previews';

export type Size = Preview['sizes'][number];
export type Drawing = NonNullable<Size['drawing']>;
export const useAlone = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({ on: false, set: (on) => set({ on }) }));
/** The drawing a rule gives a unit, where the person lets rules draw. */
export const drawingOf = (preview: Preview, unit: string, alone: boolean): Drawing | null => (alone ? null : (preview.sizes.find((s) => s.unitId === unit)?.drawing ?? null));
