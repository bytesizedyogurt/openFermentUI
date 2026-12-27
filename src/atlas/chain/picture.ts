// One view of a chain as a still picture: the map's own shapes on its own ground, at the scale the view opens on. For the file
// a person takes away, where nothing moves and nothing is asked of a service.
import { unpack, type Ground } from '../map/ground';
import { EQUATOR, toMap, type Pt } from '../map/project';
import type { LatLon, MapLayer } from '../contract';
import { drawn } from './layers';
import type { View } from './types';
import type { Book } from './work';

const [W, H] = [784, 440];
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function picture(book: Book, view: View, tab: string | undefined, day: string | null, grounds: Ground[]): string {
  const { layers, keys } = drawn(book, view, tab, day);
  const own = book.site.position;
  const opens = view.tabs?.find((t) => t.id === tab)?.opens ?? view.opens;
  const at = toMap(own.longitude, own.latitude);
  let [cx, cy, k] = [at.x, at.y, 0];
  if ('km' in opens) k = (EQUATOR * Math.cos((own.latitude * Math.PI) / 180) * W) / (opens.km * 1000);
  else {
    const [w, s, e, n] = opens.box;
    const [a, b] = [toMap(w, n), toMap(e > w ? e : e + 360, s)];
    [cx, cy, k] = [(a.x + b.x) / 2, (a.y + b.y) / 2, Math.min(W / Math.min(1, b.x - a.x), H / (b.y - a.y))];
  }
  /** The world comes round again, and each thing is drawn at its copy nearest the middle. */
  const put = (longitude: number, latitude: number): Pt => {
    const p = toMap(longitude, latitude);
    const dx = p.x - cx;
    return { x: W / 2 + (dx - Math.round(dx)) * k, y: H / 2 + (p.y - cy) * k };
  };
  const of = (p: LatLon) => put(p.longitude, p.latitude);
  const near = (p: Pt, room = 60) => p.x > -room && p.y > -room && p.x < W + room && p.y < H + room;
  const n = (v: number) => (Math.round(v * 10) / 10).toString();
  /** A packed line on the picture, its corners closer than a pixel left out. Null where it lies outside. */
  const line = (text: string, step: number, close: boolean): string => {
    const xy = unpack(text, step);
    if (xy.length < 4) return '';
    const first = toMap(xy[0], xy[1]).x - cx;
    const turn = Math.round(first);
    const out: string[] = [];
    let [last, seen]: [Pt, boolean] = [{ x: Infinity, y: 0 }, false];
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < xy.length; i += 2) {
      const m = toMap(xy[i], xy[i + 1]);
      const p = { x: W / 2 + (m.x - cx - turn) * k, y: H / 2 + (m.y - cy) * k };
      [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
      if (Math.hypot(p.x - last.x, p.y - last.y) < 1.1 && i < xy.length - 2) continue;
      if (near(p)) seen = true;
      out.push(`${out.length ? 'L' : 'M'}${n(Math.max(-9999, Math.min(9999, p.x)))} ${n(Math.max(-9999, Math.min(9999, p.y)))}`);
      last = p;
    }
    if (!(seen || (x1 > 0 && x0 < W && y1 > 0 && y0 < H)) || out.length < (close ? 3 : 2)) return '';
    return out.join('') + (close ? 'Z' : '');
  };
  const wide = 'box' in opens || (EQUATOR / k) * W > 1_500_000;
  const ground = wide ? grounds[0] : (grounds.find((g) => g !== grounds[0] && own.longitude > g.box[0] && own.longitude < g.box[2] && own.latitude > g.box[1] && own.latitude < g.box[3]) ?? grounds[0]);
  const base = ground
    ? `<path d="${(ground.land ?? []).flat().map((r) => line(r, ground.step, true)).join('')}" fill="var(--land)" fill-rule="evenodd"/><path d="${[...(ground.borders ?? []).flatMap((b) => b.lines), ...(wide ? [] : (ground.states ?? []))].map((l) => line(l, ground.step, false)).join('')}" fill="none" stroke="var(--soft)" stroke-opacity=".4" stroke-width=".7"/>`
    : '';

  const taken: { x: number; y: number; w: number; h: number }[] = [];
  const label = (p: Pt, words: string, off: number, strong = false): string => {
    if (!words || !near(p, 0)) return '';
    const w = words.length * 6.1 + 4;
    for (const [x, y] of [[p.x + off, p.y + 4], [p.x - off - w, p.y + 4], [p.x - w / 2, p.y - off - 3], [p.x - w / 2, p.y + off + 11]]) {
      const box = { x, y: y - 11, w, h: 14 };
      if (x < 2 || x + w > W - 2 || y < 12 || y > H - 4 || taken.some((t) => t.x < box.x + box.w && box.x < t.x + t.w && t.y < box.y + box.h && box.y < t.y + t.h)) continue;
      taken.push(box);
      return `<text x="${n(x)}" y="${n(y)}"${strong ? ' font-weight="600"' : ''}>${esc(words)}</text>`;
    }
    return '';
  };
  const here = of(own);
  taken.push({ x: here.x - 9, y: here.y - 9, w: 18, h: 18 });
  const mine = label(here, book.site.name, 11, true);
  const [under, over, words]: string[][] = [[], [], []];
  const draw = (l: MapLayer) => {
    if (l.as === 'areas')
      for (const t of l.things) {
        const d = t.rings.map((r) => line(r, l.step, true)).join('');
        if (d) under.push(`<path d="${d}" fill="${t.level === null ? 'none' : l.ink === 'drawn' ? 'var(--drawn)' : 'var(--record)'}" fill-opacity="${t.level === null ? 1 : (0.12 + 0.17 * t.level).toFixed(2)}" stroke="var(--soft)" stroke-opacity=".35" stroke-width=".6"${t.level === null ? ' stroke-dasharray="2 2"' : ''}><title>${esc(t.says)}</title></path>`);
        if (d) words.push(label(of(t.at), [t.name, t.short].filter(Boolean).join(' '), 0));
      }
    if (l.as === 'outline') over.push(`<path d="${l.rings.map((r) => line(r, l.step, true)).join('')}" fill="none" stroke="var(--ink)" stroke-width="${l.strong ? 1.8 : 0.9}"/>`);
    if (l.as === 'lines') under.push(`<path d="${l.packed.map((r) => line(r, l.step, false)).join('')}" fill="none" stroke="var(--ink)" stroke-opacity=".45" stroke-width="1"/>`);
    if (l.as === 'rings') {
      const c = of(l.about);
      const metres = (EQUATOR * Math.cos((l.about.latitude * Math.PI) / 180)) / k;
      for (const r of l.rings) {
        const px = (r.km * 1000) / metres;
        over.push(`<circle cx="${n(c.x)}" cy="${n(c.y)}" r="${n(px)}" fill="none" stroke="var(--ink)" stroke-opacity=".6"/>`);
        words.unshift(label({ x: c.x, y: c.y - px }, `${r.km} km ${r.short}`, 0, true));
      }
    }
    if (l.as === 'dots' || l.as === 'rounds')
      for (const t of [...l.things].sort((a, b) => (b.share ?? 0) - (a.share ?? 0))) {
        const p = of(t.at);
        const r = Math.max(2, Math.sqrt(t.share ?? 0) * (l.as === 'dots' ? 9 : 18));
        if (!near(p, 0)) continue;
        over.push(`<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(r)}" fill="var(--soft)" fill-opacity=".45" stroke="var(--ink)" stroke-opacity=".6" stroke-width=".8"><title>${esc(t.says)}</title></circle>`);
        words.push(label(p, t.name, r + 3));
      }
    if (l.as === 'bands')
      for (const t of l.things) {
        const [a, b] = [of(t.from ?? l.from), of(t.at)];
        if (t.home) words.push(label(b, [t.name, t.short].filter(Boolean).join(' '), 0, true));
        else {
          const lift = Math.min(90, Math.hypot(b.x - a.x, b.y - a.y) * 0.22);
          over.push(`<path d="M${n(a.x)} ${n(a.y)}Q${n((a.x + b.x) / 2)} ${n((a.y + b.y) / 2 - lift)} ${n(b.x)} ${n(b.y)}" fill="none" stroke="var(--drawn)" stroke-opacity=".6" stroke-linecap="round" stroke-width="${n(Math.max(1, (t.share ?? 0) * 16))}"><title>${esc(t.says)}</title></path>`);
          words.push(label(b, [t.name, t.short].filter(Boolean).join(' '), 6, true));
        }
      }
    if (l.as === 'places')
      for (const t of l.things) {
        const p = of(t.at);
        over.push(`<path d="M${n(p.x)} ${n(p.y - 4.5)}l4.5 4.5-4.5 4.5-4.5-4.5z" fill="var(${l.ink ? '--record' : '--if'})"><title>${esc(t.says)}</title></path>`);
        words.push(label(p, t.name, 8, true));
      }
  };
  layers.forEach(draw);
  const credit = [...new Set(keys.flatMap((x) => (x.by ? [x.by.name] : [])))];
  const says = keys.map((x) => [x.says, x.steps && `in steps of ${x.steps.join(', ')}`].filter(Boolean).join(', '));
  return `<figure><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(says.join('. ') || view.title)}" font-family="IBM Plex Sans,system-ui,sans-serif" font-size="11.5" fill="var(--ink)" paint-order="stroke" stroke-linejoin="round">${base}${under.join('')}${over.join('')}<circle cx="${n(here.x)}" cy="${n(here.y)}" r="6" fill="var(--model)" stroke="var(--paper)" stroke-width="2"/><g stroke="var(--land)" stroke-width="3" paint-order="stroke">${mine}${words.join('')}</g></svg><figcaption>${esc(says.join('. '))}${says.length ? '. ' : ''}${credit.length ? `From ${esc(credit.join(', '))}. ` : ''}Ground: Natural Earth.</figcaption></figure>`;
}
