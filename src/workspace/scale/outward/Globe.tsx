// Earth from far above, its land from a public outline. It is centred on the plant where a person has verified the site;
// otherwise it keeps a general view, and says the project names no place on it.
import { useEffect, useMemo, useState } from 'react';
import type { ReferenceData, ScaleStop } from '@/lib/scales';
import { useSheet } from '../../state';
import { Dim, FootNote, LINE, MID, VIOLET } from '../inward/ink';
import { glassOf } from '../inward/glass';
import { lengthWords } from '../ladder';
import type { Metric } from '../types';
import { circle, cutTo, earthRadius, lookingDown, pathOf, ringOnGlobe, type LatLon, type Pt } from './geo';
import { Mark } from './Mark';

/** Over the Atlantic, between the Americas, Europe and Africa: the globe's view when nothing says where to look. */
const OPEN: LatLon = { latitude: 18, longitude: -35 };

/** The site the globe may stand over: one a person has verified. A site assumed for a study leaves it general. */
export const globeSite = (stop: ScaleStop) => {
  const p = (stop.data as ReferenceData).place;
  return p?.standing === 'verified' ? p : null;
};

let land: Promise<Pt[][][]> | null = null;
const readLand = () =>
  (land ??= import('../land.json').then((m) => (m.default as unknown as { polygons: Pt[][][] }).polygons).catch((e) => {
    land = null;
    throw e;
  }));

export function Globe(p: Metric) {
  const { stop, size, clear, cam, px, at, picked, pick } = p;
  const { w, h } = size;
  const [polygons, setPolygons] = useState<Pt[][][] | null>(null);
  const [gone, setGone] = useState(false);
  const project = useSheet((s) => s.project);
  useEffect(() => {
    let live = true;
    readLand().then((x) => live && setPolygons(x), () => live && setGone(true));
    return () => {
      live = false;
    };
  }, []);
  const site = globeSite(stop);
  const kept = (stop.data as ReferenceData).place;
  const R = earthRadius(stop);
  const centre = site ?? OPEN;
  const look = useMemo(() => lookingDown(centre, R), [centre.latitude, centre.longitude, R]); // eslint-disable-line react-hooks/exhaustive-deps
  const rings = useMemo(() => polygons?.map((rs) => rs.map((r) => ringOnGlobe(r, look, R))) ?? [], [polygons, look, R]);
  const lines = useMemo(() => {
    const out: Pt[][] = [];
    const run = (n: number, at_: (i: number) => [number, number]) => {
      let now: Pt[] = [];
      for (let i = 0; i <= n; i++) {
        const q = look(...at_(i));
        if (q.depth > 0) now.push([q.x, q.y]);
        else if (now.length) {
          out.push(now);
          now = [];
        }
      }
      if (now.length > 1) out.push(now);
    };
    for (let lon = -180; lon < 180; lon += 30) run(90, (i) => [lon, -90 + i * 2]);
    for (let lat = -60; lat <= 60; lat += 30) run(180, (i) => [-180 + i * 2, lat]);
    return out;
  }, [look]);

  const [cx, cy] = at(0, 0);
  const r = px(R);
  const cut = (ring: Pt[]) => pathOf(cutTo(ring.map(([x, y]) => at(x, y)), -40, -40, w + 40, h + 40));
  const globe = pathOf(cutTo(circle(cx, cy, r, w, h), -40, -40, w + 40, h + 40));
  const near = px(1) > 0.00035;
  const g = glassOf(p);
  const width = stop.features.find((f) => f.key === 'equatorial-radius');
  return (
    <g data-testid="globe" data-centre={`${centre.latitude},${centre.longitude}`}>
      <path d={globe} fill="rgb(var(--pipe) / 0.1)" stroke="none" />
      {!near && <path d={lines.map((l) => `M${l.map((q) => at(q[0], q[1]).map((v) => v.toFixed(1)).join(' ')).join('L')}`).join('')} fill="none" stroke="rgb(var(--ink) / 0.13)" strokeWidth={1} />}
      {rings.map((rs, i) => {
        const d = rs.map(cut).join('');
        return d ? <path key={i} d={d} fill={MID} stroke={LINE} strokeWidth={0.9} strokeOpacity={0.75} strokeLinejoin="round" fillRule="evenodd" /> : null;
      })}
      <path d={globe} fill="none" stroke={LINE} strokeWidth={1.8} />
      {width && r < Math.max(w, h) && (
        <Dim
          g={g}
          dir="h"
          a={cx - r}
          b={cx + r}
          // Over the globe while its top is in sight, clear of the line at the foot of the glass.
          at={cy - r - 18 >= clear.y ? cy - r - 18 : clear.y + clear.h - 16}
          edge={null}
          first={lengthWords(width.metres * 2, 5)}
          name="Earth across its equator"
          on={picked === width.key}
          pick={() => pick(width.key)}
        />
      )}
      {site && <Mark x={cx} y={cy} r={9} w={w} asked to={[cx + 40, cy - 46]} first={site.name} second="The plant’s site, verified" />}
      <FootNote
        g={g}
        lines={[
          ...(gone ? ['The outline of the land could not be loaded.'] : !polygons ? ['Drawing the land'] : []),
          ...(site ? [] : kept ? [`${kept.name} is assumed for a study, so the globe keeps a general view.`] : [`${project ? 'This project' : 'The project'} names no site, so the globe keeps a general view.`]),
          ...(cam.span < 1.2e6 && polygons ? ['The outline is drawn for a map of the whole world and is coarse at this magnification.'] : []),
        ]}
      />
      {site && <circle cx={cx} cy={cy} r={2.4} fill={VIOLET} />}
    </g>
  );
}
