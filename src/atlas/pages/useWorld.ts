// The page of a good or of a country on the map: its ground, its shapes and its book, as an address asks for them.
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useWorldBook } from '../chain';
import { drawn, placesIn } from '../chain/layers';
import { askKey, type Ask } from '../chain/world';
import type { AtlasMapHandle } from '../contract';
import { useDay } from './day';
import type { AtlasRoute } from './props';

export function askOf(route: AtlasRoute): Ask | null {
  if (route.view === 'good') return route.a ? { good: route.a } : { goods: true };
  return route.view === 'country' && route.a ? { country: route.a, make: route.b } : null;
}
export function useWorld(map: RefObject<AtlasMapHandle>, route: AtlasRoute, folded: boolean) {
  const found = askOf(route);
  const key = found && askKey(found);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ask = useMemo(() => found, [key]);
  const book = useWorldBook(ask);
  const view = book ? book.chain.views[0] : null;
  const first = useRef(true);
  const goes = (glide: boolean) => {
    if (!view || !book) return;
    if ('box' in view.opens) map.current?.around(placesIn(view.opens.box), { glide });
    else {
      const { longitude, latitude } = book.site.position;
      map.current?.around([-1, 1].flatMap((s) => [{ longitude: longitude + s * 12, latitude }, { longitude, latitude: Math.max(-60, Math.min(75, latitude + s * 9)) }]), { glide });
    }
  };
  useEffect(() => {
    if (!view) return;
    const glide = !first.current;
    first.current = false;
    // The panel takes its room first.
    const room = requestAnimationFrame(() => goes(glide));
    return () => cancelAnimationFrame(room);
    // The list of goods leaves the map as it stands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  useEffect(() => {
    if (!folded || !view) return;
    const room = requestAnimationFrame(() => goes(true));
    return () => cancelAnimationFrame(room);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folded]);
  useEffect(() => {
    if (book) document.title = `${view!.title} · openFerment`;
  }, [book, view]);
  const day = useDay((s) => s.day);
  const shows = useMemo(() => (book && view ? drawn(book, view, undefined, day) : null), [book, view, day]);
  return { ask, key, book, layers: shows?.layers, keys: shows?.keys ?? [] };
}
