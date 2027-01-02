// Hash-based router — self-contained, no history API, so deep links survive
// inside an embedded artifact frame.
//
// A PROJECT'S VIEWS. `/p/:project` is a project's home, and
// `/p/:project/<path>` a module screen as a view inside that project. The
// prefix is read off here: `project` names it, and `path` and `segments` are
// the module's own, so every screen reads the path it always read. A link or a
// navigation to a plain path from inside a project stays inside it.
//
// THE MAP (ADR-021). The bare address, a site, its case and a comparison of two
// are the map's, and belong to no project; nor do the Directory, with its
// planned rows, and the list of projects (ADR-025).
// `/p/:project/map` is the map with that project's own place on it.
import { createContext, useContext, useEffect, useState } from 'react';
import type { AtlasRoute, Deep } from '@/atlas/pages/props';
import { outside } from '@/lib/project';

export interface Route {
  path: string; // "/biorepo/paper/SP-004", the project's prefix read off
  segments: string[];
  query: URLSearchParams;
  hash: string; // full raw hash
  /** The project the address names (`/p/:project/...`), or null. */
  project: string | null;
}

/** An id as an address writes it. One with a stray per cent sign is taken as it is, and no project answers to it. */
const idIn = (written: string): string => {
  try {
    return decodeURIComponent(written);
  } catch {
    return written;
  }
};

const PREFIX = /^\/p\/([^/?]+)(\/[^?]*)?$/;

export function parseHash(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = raw.split('?');
  const whole = pathPart || '/';
  const named = PREFIX.exec(whole);
  const path = named ? named[2] || '/' : whole;
  return {
    path,
    segments: path.split('/').filter(Boolean),
    query: new URLSearchParams(queryPart ?? ''),
    hash: raw,
    project: named ? idIn(named[1]) : null,
  };
}

/** The project the current address names, or null. */
function addressedProject(): string | null {
  if (typeof window === 'undefined') return null;
  return parseHash().project;
}

/** `to` inside the project the address names, when it is a plain app path. */
function inProject(to: string, project: string | null = addressedProject()): string {
  if (!project || !to.startsWith('/') || to.startsWith('/p/') || outside(to)) return to;
  return `/p/${encodeURIComponent(project)}${to === '/' ? '' : to}`;
}

let listeners: (() => void)[] = [];
// Guarded so this module can be imported outside a browser. The check scripts
// pull in components that transitively reach the router, and a bare
// addEventListener at module scope makes the whole graph unimportable in Node
// for no benefit — the listener is useless there anyway.
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => listeners.forEach((l) => l()));
}

/** What stands closer than the map at a site: its board, one step, the example model and one unit of it. */
function deepOf(route: Route): Deep | undefined {
  const [, , c, d, e] = route.segments.map(idIn);
  const asked = (k: string) => route.query.get(k) || undefined;
  if (c === 'ground' || c === 'board' || c === 'tour') return { at: c };
  if (c === 'supply' || c === 'industry' || c === 'markets' || c === 'water') return { at: 'view', view: c, tab: d, figure: asked('figure') };
  if (c === 'step' && d) return { at: 'step', step: d };
  if (c === 'model') return { at: 'model', lens: asked('lens') === 'layout' ? 'layout' : 'process', job: asked('job'), area: asked('area'), unit: d === 'unit' ? e : undefined };
  return undefined;
}

/** What the map shows at an address, or null where the address is another screen's. */
export function atlasOf(route: Route): AtlasRoute | null {
  const [a, b, c] = route.segments;
  if (route.project) return a === 'map' && !b ? { view: 'map' } : null;
  if (!a || a === 'map') return { view: 'map' };
  if (a === 'site') return b ? { view: a, a: b, deep: deepOf(route) } : { view: 'map' };
  if (a === 'case') return b ? { view: a, a: b } : { view: 'map' };
  if (a === 'good') return { view: a, a: b && idIn(b), figure: route.query.get('figure') || undefined };
  if (a === 'country') return b ? { view: a, a: idIn(b), b: c === 'make' && route.segments[3] ? idIn(route.segments[3]) : undefined, figure: route.query.get('figure') || undefined } : { view: 'good' };
  if (a === 'compare') return { view: 'compare', a: b, b: c, lanes: route.segments[3] === 'boards' ? { job: route.segments[4] } : undefined };
  return null;
}

/** The screen under the map keeps the address it was left at. */
export const StandingRoute = createContext<Route | null>(null);

export function useRoute(): Route {
  const standing = useContext(StandingRoute);
  const [route, setRoute] = useState<Route>(parseHash);
  useEffect(() => {
    const l = () => setRoute(parseHash());
    listeners.push(l);
    return () => {
      listeners = listeners.filter((x) => x !== l);
    };
  }, []);
  return standing ?? route;
}

/** `still` leaves the page scrolled where it is, for an address that changes what is open on the same page. */
export function navigate(to: string, opts?: { replace?: boolean; still?: boolean }) {
  const target = to.startsWith('#') ? `#${inProject(to.slice(1))}` : `#${inProject(to)}`;
  if (opts?.replace) {
    window.location.replace(target);
  } else {
    window.location.hash = target.slice(1);
  }
  // Scroll the main region to top on navigation, but keep anchored deep links.
  if (!opts?.still && !target.includes('?span=') && !target.includes('?record=')) {
    requestAnimationFrame(() => {
      document.getElementById('of-main')?.scrollTo({ top: 0 });
    });
  }
}

/** <a href> that routes internally; keeps middle-click / cmd-click semantics. */
export function href(path: string): string {
  return `#${inProject(path)}`;
}
