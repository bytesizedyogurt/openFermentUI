// What the app hands the first screen: the address it is at, and what a person has of their own.
import type { ReactNode } from 'react';
import type { ViewId } from '../chain/types';
import type { MapPoint, MapRegion } from '../contract';

/** What stands closer than the map at a site (src/atlas/site/). `ground` is the map itself, which then opens nothing. */
export type Deep =
  | { at: 'ground' }
  /** The chain round the site on the map: where its feedstock comes from, its industry, where its products go. A product's tab
   *  and what is opened over the view stand in the address too. */
  | { at: 'view'; view: ViewId; tab?: string; figure?: string }
  /** The way down at the site, played (site/Tour.tsx). It stands at the address of each stop as it goes. */
  | { at: 'tour' }
  | { at: 'board' }
  | { at: 'step'; step: string }
  | { at: 'model'; lens: 'process' | 'layout'; job?: string; area?: string; unit?: string };
export interface AtlasRoute {
  /** A good and a country are the map's too: who grows it, who trades it, and what a country does of each. */
  view: 'map' | 'site' | 'case' | 'compare' | 'good' | 'country';
  a?: string;
  b?: string;
  deep?: Deep;
  /** What is opened over a good or a country. */
  figure?: string;
  /** The processes of two sites, lane over lane, and the job looked at closely. */
  lanes?: { job?: string };
}
/** The map opened from inside a project: its own places, and the way back to where the person was in it. */
export interface OwnPlace {
  id: string;
  name: string;
  points: MapPoint[];
  regions: MapRegion[];
  back: () => void;
  backLabel: string;
  /** What lies closer than the map's last scale at one of its points. */
  enter?: { id: string; label: string; go: () => void } | null;
  /** What there is to say or do about the project's place. It stands in the place's panel, or at the foot of the map while the project has none. */
  note?: ReactNode;
}
/** A study kept from one of the sites. Left out until the list has been read. */
export interface LinkedStudy {
  id: string;
  name: string;
  /** The site it was started from. */
  site: string;
  href: string;
}
export interface AtlasProps {
  route: AtlasRoute;
  project?: OwnPlace | null;
  /** The project this browser had open last. Left out, the page reads it from the store. */
  resume?: { id: string; name: string } | null;
  studies?: LinkedStudy[];
  /** A person's studies that stand away from every site, on the map outside a project. A press opens one. */
  mine?: (MapPoint & { href: string })[];
  /** Choose a point on the map for a new study. */
  onPlace?: () => void;
}
