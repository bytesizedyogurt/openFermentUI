// The inward views: a vessel down to the metal of its wall, a stream down to a molecule, and a value down to what it
// was worked out from. The stage (ScaleStage.tsx) puts them on the glass.
import { createElement } from 'react';
import type { CalculationData } from '@/lib/scales';
import type { Part, ScaleStop, ScaleViews, ScaleViewSpec } from '../types';
import { Calculation } from './Calculation';
import { ConstituentCard } from './Constituent';
import { CrystalWorld, crystalHome, MaterialEnd } from './Crystal';
import { moleculeHome, MoleculeSketch, MoleculeWorld } from './Molecule';
import { VesselSketch } from './Sketch';
import { StreamCut } from './Stream';
import { VesselWorld } from './Vessel';
import { frameInside, frameWall, frameWhole, mainShell, meets, nearestWall, wallSpot, worldOf, type World } from './world';

/** The shell, its trays and its wall are one world, so the camera goes from one to the next without a break. */
const shell = (home: (w: World, glass: { w: number; h: number } | null) => ReturnType<typeof frameWhole>, draws: 'inside' | 'wall' | null = null): ScaleViewSpec => ({
  ...(draws && {
    within: (stop: ScaleStop, p: Part) => {
      const w = worldOf(stop);
      return !!w && meets(w, draws, { x0: p.x0, x1: p.x1, up0: -p.y1, up1: -p.y0 });
    },
  }),
  world: 'vessel',
  metric: (p) => createElement(VesselWorld, p),
  home: (stop: ScaleStop, glass) => {
    const w = worldOf(stop);
    return w ? home(w, glass) : { cx: 0, cy: 0, span: stop.span?.metres ?? 1 };
  },
  focusFor: (stop: ScaleStop) => {
    const w = worldOf(stop);
    const at = w && wallSpot(mainShell(w));
    return at ? { x: at.x, y: -at.up } : { x: 0, y: 0 };
  },
  nearFor: (stop: ScaleStop, from) => {
    const w = worldOf(stop);
    const at = w && nearestWall(w, { x: from.x, up: -from.y });
    return at ? { x: at.x, y: -at.up, beyond: at.beyond } : null;
  },
});

export const INWARD: ScaleViews = {
  vessel: { ...shell(frameWhole), schematic: (p) => createElement(VesselSketch, p) },
  internals: shell(frameInside, 'inside'),
  wall: shell(frameWall, 'wall'),
  material: { metric: (p) => createElement(CrystalWorld, p), schematic: (p) => createElement(MaterialEnd, p), home: crystalHome },
  stream: { schematic: (p) => createElement(StreamCut, p) },
  constituent: { schematic: (p) => createElement(ConstituentCard, p) },
  molecule: { metric: (p) => createElement(MoleculeWorld, p), schematic: (p) => createElement(MoleculeSketch, p), home: moleculeHome },
  // Another value is another graph, opened at its own first level.
  calculation: { schematic: (p) => createElement(Calculation, { ...p, key: (p.stop.data as CalculationData).ref }) },
};
