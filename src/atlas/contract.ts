// What the map and the pages round it agree on. The map draws points and moves; it knows no site by name. The pages choose
// what the points are and what a press on one opens.
import type { ReactNode, Ref } from 'react';
import type { Turn } from '@/lib/gesture';
import type { Land } from './land';

export interface LatLon {
  latitude: number;
  longitude: number;
}
/** What a coordinate stands for, the closest first. */
export type Precision = 'entrance' | 'facility point' | 'approximate locality' | 'vicinity' | 'assumed';
/** The family of process at a point, which gives its shape. */
export type Family = 'grain' | 'cellulosic' | 'molasses' | 'study';

export interface MapPoint extends LatLon {
  id: string;
  kind: 'site' | 'study';
  name: string;
  /** The second line of its label: the feedstock of a site, "Study" for a study. */
  tag: string;
  family: Family;
  precision: Precision;
  /** The circle the thing may stand in, where its source allows one. */
  uncertaintyKm: number | null;
  /** Left out by a search or a filter: it keeps its place, drawn faint, and takes no press. */
  dim?: boolean;
}
/** A place a person keeps round a study, drawn to its own size. */
export interface MapRegion extends LatLon {
  id: string;
  name: string;
  metres: number;
}

/** One statement of where something comes from or goes to, drawn from place to place (map/reach.ts). */
export interface MapReach {
  id: string;
  /** The point it belongs to. */
  point: string;
  way: 'in' | 'out';
  /** Its far end, as a person would say it: "To Melbourne". */
  name: string;
  /** What travels, how, and when: "Ethanol, by sea". */
  says: string;
  /** From where to where, over any place the statement goes by. */
  path: LatLon[];
  /** Its far end. */
  at: LatLon;
  /** Ground named by its two ends, drawn as a wide stretch. */
  band?: boolean;
  /** It tells of a time that has ended, or of one day's report: a broken line. */
  past?: boolean;
}

/** One country's trade with others, from one source, in one unit and for one year. */
export interface MapTrade {
  from: LatLon;
  /** The line's width in px, in three steps by volume. */
  to: { name: string; at: LatLon; wide: number }[];
}
/** What floats over the map at each edge, in pixels. The free part of the map is what these leave. */
export interface Room {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
/** The centre in Web Mercator, 0 to 1 each way from the top left of the world, and how many pixels the world is wide. */
export interface MapCam {
  x: number;
  y: number;
  k: number;
}

export interface AtlasMapHandle {
  /** Magnify in steps, round the selected point while it is in sight, else round the middle of the free map. */
  zoom: (by: number) => void;
  /** Every point in the free map. */
  showAll: () => void;
  /** Bring one point into the free map at the scale its precision allows; at once with `glide: false`. */
  frame: (id: string, opts?: { glide?: boolean }) => void;
  /** Whether a point stands in the free map. */
  holds: (id: string) => boolean;
  /** Move there; at once with `glide: false`. */
  go: (cam: MapCam, opts?: { glide?: boolean }) => void;
  /** Show a point together with places round it. */
  around: (places: LatLon[]) => void;
  camera: () => MapCam;
  /** The ground across the free map, in km. */
  across: () => number;
  /** Bring a point near at a width of ground, in km, over `ms`; at once with 0, the point keeping its place on the glass. */
  near: (id: string, km: number, ms: number) => void;
  focus: () => void;
}
export interface AtlasMapProps {
  points: MapPoint[];
  regions?: MapRegion[];
  /** Where things come from and go to. Those of the point in hand stand at full ink. */
  reach?: MapReach[];
  /** The land each crop grows on, laid under the roads and the words. */
  grows?: Land | null;
  trade?: MapTrade | null;
  /** What the ground is coloured by, said at the foot of the map: the crop whose land lies there, and whether trade is drawn. */
  legend?: (grows: string | null, trades: boolean) => ReactNode;
  /** What a far end rests on, opened beside it. */
  reachWords?: (id: string) => ReactNode;
  selected: string | null;
  /** A second point in hand, while two places are compared. */
  other?: string | null;
  room: Room;
  /** Where to open. Left out, every point is shown. */
  opens?: MapCam | null;
  /** A click, a tap or Enter on a point. Null for a click on open ground. */
  onSelect: (id: string | null) => void;
  /** The camera has come to rest. */
  onRest?: (cam: MapCam) => void;
  /** A frame has been drawn. */
  onFrame?: () => void;
  /** The first zoom or drag a person makes. */
  onMoved?: () => void;
  /** What lies closer than the map's last scale at a point: pushing on there, or its button, opens it. */
  next?: { id: string; label: string } | null;
  onEnter?: (id: string) => void;
  /** What stands closer than the map at a site: where a hand that comes near one goes in, and what is said of it on the way. */
  door?: Door | null;
  handle?: Ref<AtlasMapHandle>;
}
export interface Door {
  /** The ground across the free map, in km, at which each opens, and the wider one at which it closes. */
  card: { opens: number; closes: number };
  board: { opens: number; closes: number };
  /** What the way in is called. */
  label: (id: string) => string;
  /** The words of a site from the height of its region. */
  words: (id: string, unfolds: 0 | 1 | 2) => ReactNode;
  /** The ground across the free map, in km, at which those words unfold, once and again. */
  unfolds: [number, number];
  /** Opens it at once: a key, a button. */
  onOpen: (id: string) => void;
  /** A hand's way through the door from inside its band, as a natural logarithm of zoom. */
  travel: () => number;
  /** The site a hand is on its way into, if one. */
  going: () => string | null;
  /** The hand goes further into a site by a share of the way, or back out of it. `coasts` where the ground itself moves with
   *  what is left of a flick. */
  onPush: (id: string, by: number, turn: Turn, coasts: boolean) => void;
  /** The fingers have left the glass. */
  onLift: () => void;
  /** Hears how far the hand has come, 0 to 1. Returns the way to stop. */
  hears: (tell: (p: number) => void) => () => void;
}
