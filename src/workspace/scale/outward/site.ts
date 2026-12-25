// The plant's site, given to every map of a ladder, so all of them are drawn on one ground: the camera stays where it is
// from one map to the next, and what stands south of the plant stands south of it on each.
import type { ContextData, ReferenceData, ScaleLadder, ScalePlace, ScaleStop } from '@/lib/scales';

const isMap = (s: ScaleStop) => s.view === 'map' || s.view === 'context';

/** The service places the globe on the site and on nothing else, so the globe's place is the site's. */
const siteOf = (ladder: ScaleLadder): ScalePlace | null => {
  const earth = ladder.stops.find((s) => s.view === 'earth');
  return (earth?.data as ReferenceData | undefined)?.place ?? null;
};

export function withSite(ladder: ScaleLadder): ScaleLadder {
  const site = siteOf(ladder);
  return { ...ladder, stops: ladder.stops.map((s) => (isMap(s) ? { ...s, data: { ...(s.data as ContextData), site } } : s)) };
}
