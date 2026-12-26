// The Sun and Earth at their true distance and their true sizes. Both are too small to see from here, so a ring marks each.
import { Dim, FootNote, LINE } from '../inward/ink';
import { glassOf } from '../inward/glass';
import { lengthWords } from '../ladder';
import type { Metric } from '../types';
import { circle, cutTo, pathOf } from './geo';
import { Mark, onGlass } from './Mark';

export function Sun(p: Metric) {
  const { stop, size, px, at, picked, pick } = p;
  const { w, h } = size;
  const far = stop.span?.metres ?? 0;
  const radius = (key: string) => stop.features.find((f) => f.key === key);
  const [sun, earth] = [radius('sun-radius'), radius('earth-radius')];
  const [ex, ey] = at(0, 0);
  const [sx, sy] = at(-far, 0);
  const g = glassOf(p);
  const orbit = pathOf(cutTo(circle(sx, sy, px(far), w, h), -40, -40, w + 40, h + 40));
  // The words stand over the two places, lower where the glass is low.
  const up = Math.min(104, p.clear.h / 2 - 20);
  const on = (x: number, y: number, r = 0) => x + r > -20 && x - r < w + 20 && y + r > -20 && y - r < h + 20;
  const disc = (x: number, y: number, r: number, fill: string) => {
    const d = pathOf(cutTo(circle(x, y, Math.max(0.6, r), w, h), -40, -40, w + 40, h + 40));
    return d && <path d={d} fill={fill} stroke={LINE} strokeWidth={r > 4 ? 1.6 : 0} />;
  };
  return (
    <g data-testid="sun">
      <path d={orbit} fill="none" stroke="rgb(var(--ink) / 0.3)" strokeWidth={1.2} strokeDasharray="6 5" />
      {disc(sx, sy, px(sun?.metres ?? 0), 'rgb(var(--heat-3))')}
      {disc(ex, ey, px(earth?.metres ?? 0), 'rgb(var(--pipe))')}
      {sun && on(sx, sy, px(sun.metres)) && <Mark x={sx} y={sy} r={Math.max(12, Math.min(px(sun.metres) + 7, 400))} w={w} to={[sx + 26, sy - up + 40]} first="The Sun" second={`${lengthWords(sun.metres * 2, 4)} across, ${onGlass(px(sun.metres * 2))}`} />}
      {earth && on(ex, ey, px(earth.metres)) && <Mark x={ex} y={ey} r={Math.max(9, Math.min(px(earth.metres) + 6, 400))} w={w} to={[ex + 26 + 280 < w ? ex + 26 : ex - 20, ey - up]} first="Earth" second={`${lengthWords(earth.metres * 2, 5)} across, ${onGlass(px(earth.metres * 2))}`} />}
      <Dim g={g} dir="h" a={sx} b={ex} at={ey + 58} edge={[sy + 12, ey + 9]} first={lengthWords(far, 4)} name="From the Sun to Earth" on={picked === 'span'} pick={() => pick('span')} />
      <FootNote g={g} lines={['Distance and sizes are drawn at one scale. The dashed curve is a circle at that distance, by custom.']} />
    </g>
  );
}
