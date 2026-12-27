// Which view of a plant's chain the map shows: the one a person opened, else the one the height belongs to. A press on a view
// takes the map there; a hand that zooms from one height to the next takes the address along, and the map stays under the hand.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useChain } from '../chain';
import { drawn, kmOf, placesIn, viewAt } from '../chain/layers';
import type { Opens, ViewId } from '../chain/types';
import type { AtlasMapHandle, MapCam } from '../contract';
import type { ReferenceSite } from '../sites';
import { across, to } from '../site/ladder';
import { usePair } from '../site/passage';
import { useDay } from './day';
import type { Deep } from './props';

/** How far a hand zooms from where a view opened before another may take its place. */
const GOES = 1.25;
type Viewing = Extract<Deep, { at: 'view' }>;
/** A flight waits until the closer view it was asked from has folded into its mark. */
function onceFolded(go: () => void) {
  const begins = setTimeout(() => !usePair.getState().pair && done(), 60);
  const off = usePair.subscribe(({ pair }) => !pair && done());
  const stop = () => {
    clearTimeout(begins);
    off();
  };
  const done = () => {
    stop();
    go();
  };
  return stop;
}
export function useChainView({ map, site, viewing, covered, folded, hears }: { map: RefObject<AtlasMapHandle>; site: ReferenceSite | null; viewing: Viewing | null; covered: boolean; folded: boolean; hears: (tell: () => void) => () => void }) {
  const book = useChain(site);
  const [height, setHeight] = useState<ViewId | null>(null);
  /** The view the map was last taken to, or came to by hand. */
  const stands = useRef<string | null>(null);
  const flying = useRef(false);
  /** The ground across the map as the view was arrived at. */
  const came = useRef<number | null>(null);
  const fly = useCallback(
    (site: string, opens: Opens, glide: boolean) => {
      flying.current = true;
      if ('km' in opens) map.current?.frame(site, { km: opens.km, glide });
      else map.current?.around(placesIn(opens.box), { glide });
    },
    [map],
  );
  const first = useRef(true);
  /** Where the map stood as the first view was opened from the plant's card, given back with the card. */
  const card = useRef<{ site: string; cam: MapCam } | null>(null);
  /** A closer view stood over the map until now. */
  const over = useRef(covered);
  if (covered) over.current = true;
  const view = book && viewing ? book.chain.views.find((v) => v.id === viewing.view) : undefined;
  const tab = view?.tabs?.find((t) => t.id === viewing?.tab) ?? view?.tabs?.[0];
  const key = viewing && site && view ? `${site.id}/${view.id}/${tab?.opens ? tab.id : ''}` : null;
  useEffect(() => {
    if (viewing) return void (card.current ??= site && !first.current && map.current ? { site: site.id, cam: map.current.camera() } : null);
    const back = card.current;
    card.current = null;
    if (back && back.site === site?.id && !covered) map.current?.go(back.cam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site?.id, !viewing]);
  useEffect(() => {
    if (!viewing) stands.current = null;
    if (!key || covered || stands.current === key) return;
    stands.current = key;
    const go = () => fly(site!.id, tab?.opens ?? view!.opens, !first.current);
    if (!over.current) return go();
    over.current = false;
    flying.current = true;
    return onceFolded(go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, covered, !viewing]);
  // On a phone the panel folds to its head for the map, which then has other room for the same ground.
  useEffect(() => {
    if (!folded || !key || covered) return;
    const room = requestAnimationFrame(() => fly(site!.id, tab?.opens ?? view!.opens, true));
    return () => cancelAnimationFrame(room);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folded]);
  useEffect(() => void (first.current = false), []);

  const live = useRef({ book, viewing, site, covered });
  live.current = { book, viewing, site, covered };
  useEffect(() => {
    let was: ViewId | null = null;
    return hears(() => {
      const { book: b, viewing: v, site: s, covered: c } = live.current;
      if (!b || !s || c) return;
      const wide = map.current?.across() ?? Infinity;
      const now = viewAt(b.chain.views, wide, v?.view ?? was);
      if (now !== was) setHeight((was = now));
      // What is opened over a view keeps it: a hand that looks round the map loses no place in the reading.
      // A view asked for by its address is taken to its ground first.
      if (!v || v.figure || flying.current || !stands.current?.startsWith(`${s.id}/${v.view}/`) || !now || now === v.view) return;
      const next = b.chain.views.find((x) => x.id === now)!;
      // A page may open closer or further than its view's own height, so a hand has to go towards the next view's to reach it.
      const way = Math.sign(kmOf(next.opens) - kmOf(b.chain.views.find((x) => x.id === v.view)!.opens));
      if (came.current === null || way * Math.log(wide / came.current) < Math.log(GOES)) return;
      came.current = wide;
      stands.current = `${s.id}/${now}/${next.tabs?.[0].opens ? next.tabs[0].id : ''}`;
      across(to.view(s.id, now));
    });
  }, [hears, map]);
  const rests = useCallback(() => {
    if (flying.current) came.current = map.current?.across() ?? null;
    flying.current = false;
  }, [map]);

  const active = !book ? null : (viewing?.view ?? height ?? viewAt(book.chain.views, map.current?.across() ?? Infinity, null));
  const day = useDay((s) => s.day);
  const shows = useMemo(() => {
    const of = book && active ? book.chain.views.find((v) => v.id === active) : undefined;
    return book && of ? { of, ...drawn(book, of, viewing?.view === active ? viewing.tab : undefined, day) } : null;
  }, [book, active, viewing?.view, viewing?.tab, day]);
  return { book, active, layers: shows?.layers, keys: shows?.keys ?? [], rests };
}
