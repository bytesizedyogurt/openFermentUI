// The model's equipment set out to size, area by area. openFerment arranges it so sizes can be read against each other. Where
// enough of a model has a size it stands up, seen from above and to one side (layout25.ts); else it lies flat, as a plan. A
// size the record leaves out and a drawing rule works out is hatched, and a unit with neither is a grey token of one size.
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lengthWords, niceLength } from '@/workspace/scale/ladder';
import { AloneSwitch } from './draw/AloneSwitch';
import { useAlone, type Size } from './draw/alone';
import { useFingers } from './fingers';
import { jobOfArea, placeAt, to, type Way } from './ladder';
import { around, near, outline, pad, path, see, SLOPE, STANDS, type Body, type Box, type Outline } from './layout25';
import type { Give } from './ModelStage';
import { JOB_SHORT } from './models';
import type { Preview } from './previews';

type Sheet = NonNullable<Preview['sheet']>;
interface Token {
  id: string;
  type: string;
  /** How it is drawn, and the ground it takes in metres. */
  as: 'circle' | 'lying' | 'unsure' | 'unsized';
  w: number;
  h: number;
  /** How high it stands. */
  z: number;
  /** A drawing rule worked out a side of it. */
  ruled: boolean;
  says: string;
  x: number;
  y: number;
}
interface Plot {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  tokens: Token[];
}
/** A thing as the glass has it, in metres of the picture. */
interface Item extends Token {
  area: string;
  seen: Outline | null;
}
interface Laid {
  w: number;
  h: number;
  items: Item[];
  /** From the far end to the near one. */
  drawn: Item[];
  pads: { id: string; label: string; at: Box; path?: string; side?: string }[];
}

/** What a unit of unstated size stands as, in metres. */
const TOKEN = 3;
const LOW = 1.1;
const GAP = 1.6;
const PAD = 2;
const MAN = 1.8;
const m = (n: number) => lengthWords(n);

function tokenOf(u: Sheet['units'][number], s: Size | undefined, alone: boolean): Token {
  const own = { id: u.id, type: u.type, x: 0, y: 0, ruled: false };
  const [d, l] = [s?.diameter?.metres, s?.length?.metres];
  if (s && d) {
    if (l && s.lying !== false) {
      const says = `${s.label} ${s.length!.words} long, ${s.diameter!.words} across${s.lying ? '' : ', and the record says nothing of how it stands'}`;
      return { ...own, as: s.lying ? 'lying' : 'unsure', w: l, h: d, z: d, says };
    }
    return { ...own, as: 'circle', w: d, h: d, z: l ?? LOW, says: `${s.label} diameter ${s.diameter!.words}${l ? `, height ${s.length!.words}` : ', height unstated'}` };
  }
  const r = alone ? null : s?.drawing;
  if (r) {
    const says = `${r.lying ? `${m(r.length)} long, ${m(r.diameter)} across` : `${m(r.diameter)} across, ${m(r.length)} high`}. ${r.words}`;
    return { ...own, ruled: true, as: r.lying ? 'lying' : 'circle', w: r.lying ? r.length : r.diameter, h: r.diameter, z: r.lying ? r.diameter : r.length, says };
  }
  return { ...own, as: 'unsized', w: TOKEN, h: TOKEN, z: LOW, says: s?.length ? `${s.label} ${s.length.words}, diameter unstated` : 'size unstated' };
}
/** Rows of tokens no wider than `most`. */
function rows(tokens: Token[], most: number): { w: number; h: number } {
  let [x, y, tall, wide] = [0, 0, 0, 0];
  for (const t of tokens) {
    if (x && x + t.w > most) [x, y, tall] = [0, y + tall + GAP, 0];
    [t.x, t.y] = [x, y];
    x += t.w + GAP;
    tall = Math.max(tall, t.h);
    wide = Math.max(wide, x - GAP);
  }
  return { w: wide, h: y + tall };
}
/** Puts the plots in rows no wider than `most`. */
function row(all: Plot[], most: number, between: number): { w: number; h: number } {
  let [x, y, tall, wide] = [0, 0, 0, 0];
  for (const p of all) {
    if (x && x + p.w > most) [x, y, tall] = [0, y + tall + between, 0];
    [p.x, p.y] = [x, y];
    x += p.w + 3;
    tall = Math.max(tall, p.h);
    wide = Math.max(wide, x - 3);
  }
  return { w: wide, h: y + tall };
}
const bodyOf = (t: Token, p: Plot): Body => ({ as: t.as === 'circle' ? 'up' : t.as === 'unsized' ? 'box' : 'lying', x: p.x + PAD + t.x + t.w / 2, y: p.y + PAD + t.y + t.h / 2, w: t.w, d: t.h, z: t.z });

/** The plant for a glass of a given shape. `k` is how many pixels a metre is thought to take, for the titles. */
function lay(preview: Preview, room: { w: number; h: number }, k: number, tall: boolean, alone: boolean): Laid {
  const sheet = preview.sheet!;
  const size = new Map(preview.sizes.map((s) => [s.unitId, s]));
  const unit = new Map(sheet.units.map((u) => [u.id, u]));
  const strip = tall ? 0 : 20 / k;
  const all = sheet.areas.map((a): Plot => {
    const tokens = a.unitIds.flatMap((id) => unit.get(id) ?? []).map((u) => tokenOf(u, size.get(u.id), alone));
    // What has a size leads: the tallest at the back where things stand, the largest where they lie flat.
    tokens.sort((p, q) => Number(p.as === 'unsized') - Number(q.as === 'unsized') || (tall ? q.z - p.z : q.w * q.h - p.w * p.h));
    const ground = tokens.reduce((s, t) => s + (t.w + GAP) * (t.h + GAP), 0);
    const name = `${a.label}, ${JOB_SHORT[jobOfArea(preview, a)]}`;
    const title = Math.min(name.length, 26) * (7 / k);
    const in_ = rows(tokens, Math.max(title, Math.sqrt(ground * (tall ? 2.6 : 1.7)), ...tokens.map((t) => t.w)));
    return { id: a.id, label: name, x: 0, y: 0, w: Math.max(in_.w, title) + 2 * PAD, h: in_.h + 2 * PAD + strip, tokens };
  });
  // Tall things stand behind low ones, so nothing hides behind a tank.
  const high = (p: Plot) => Math.max(...p.tokens.map((t) => t.z));
  const order = tall ? [...all].sort((p, q) => high(q) - high(p)) : all;
  const between = tall ? 40 / k + 1 : 3;
  // What a plot takes of the picture from its own corner. Moving a plot moves this with it, so it is worked out once.
  const own = new Map(
    all.map((p) => {
      const o = { ...p, x: 0, y: 0 };
      const heads = tall ? p.tokens.flatMap((t) => ((b) => [see(b.x - b.w / 2, b.y, b.z), see(b.x + b.w / 2, b.y - (b.as === 'up' ? b.w / 2 : 0), b.z)])(bodyOf(t, o))) : [];
      return [p, around(tall ? [...pad(0, 0, p.w, p.h).top, see(0, p.h + 40 / k), ...heads] : [{ x: 0, y: 0 }, { x: p.w, y: p.h }])] as const;
    }),
  );
  const bounds = (): Box =>
    around(all.flatMap((p) => ((b, at) => [{ x: at.x + b.x, y: at.y + b.y }, { x: at.x + b.x + b.w, y: at.y + b.y + b.h }])(own.get(p)!, tall ? see(p.x, p.y) : p)));
  // The width of the rows that lets the whole stand largest on the glass.
  const widest = Math.max(...all.map((p) => p.w));
  const sum = all.reduce((s, p) => s + p.w + 3, 0);
  let best = { most: widest, k: 0 };
  for (let i = 0; i <= 24; i++) {
    const most = widest + ((sum - widest) * i) / 24;
    row(order, most, between);
    const d = bounds();
    const fit = Math.min(room.w / d.w, room.h / d.h);
    if (fit > best.k) best = { most, k: fit };
  }
  row(order, best.most, between);
  const o = bounds();
  const items = all.flatMap((p) =>
    p.tokens.map((t): Item => {
      if (!tall) return { ...t, area: p.id, seen: null, x: p.x + PAD + t.x - o.x, y: p.y + strip + PAD + t.y - o.y };
      const seen = outline(bodyOf(t, p), o);
      return { ...t, area: p.id, seen, ...seen.box };
    }),
  );
  const depth = new Map(all.flatMap((p) => p.tokens.map((t) => ((b) => [t.id, near(b.x, b.y)] as const)(bodyOf(t, p)))));
  return {
    w: o.w,
    h: o.h,
    items,
    drawn: tall ? [...items].sort((a, b) => depth.get(a.id)! - depth.get(b.id)!) : items,
    pads: all.map((p) => {
      if (!tall) return { id: p.id, label: p.label, at: { x: p.x - o.x, y: p.y - o.y, w: p.w, h: p.h } };
      const one = pad(p.x, p.y, p.w, p.h, o);
      return { id: p.id, label: p.label, path: path(one.top), side: path(one.side), at: { ...see(p.x, p.y + p.h, 0, o), w: p.w, h: 0 } };
    }),
  };
}

export function Layout({ site, preview, give, sel, onSel, onUnit }: { site: string; preview: Preview; give: Give; sel: string | null; onSel: (id: string | null) => void; onUnit: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const alone = useAlone((s) => s.on);
  const tall = !alone && preview.sizes.filter((s) => s.drawing || (s.diameter && s.length)).length >= STANDS * (preview.sheet?.units.length ?? Infinity);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState<{ x: number; y: number; k: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const eyes = new ResizeObserver(read);
    eyes.observe(el);
    return () => eyes.disconnect();
  }, []);
  const room = useMemo(() => {
    // Standing things carry their tags over their heads.
    const [top, foot] = [(size.w < 640 ? 74 : 56) + (tall ? 20 : 0), size.w < 640 ? 104 : 64];
    return { x: 14, y: top, w: Math.max(80, size.w - 28), h: Math.max(80, size.h - top - foot) };
  }, [size, tall]);
  const laid = useMemo(() => {
    if (!size.w) return null;
    let k = 4;
    let p = lay(preview, room, k, tall, alone);
    for (let i = 0; i < 4; i++) {
      const fit = Math.max(1.6, Math.min(room.w / p.w, room.h / p.h));
      if (Math.abs(fit / k - 1) < 0.02) break;
      k = fit;
      p = lay(preview, room, k, tall, alone);
    }
    return p;
  }, [preview, room, size.w, tall, alone]);
  const whole = useMemo(() => {
    if (!laid) return { x: 0, y: 0, k: 1 };
    const k = Math.min(room.w / laid.w, room.h / laid.h, 14);
    return { k, x: room.x + (room.w - laid.w * k) / 2, y: room.y + (room.h - laid.h * k) / 2 };
  }, [laid, room]);
  useLayoutEffect(() => setCam(null), [whole]);
  const c = cam ?? whole;
  const tokens = laid?.items ?? NONE;
  const way = (t: { id: string; type: string } | null | undefined): Way | null => (t ? { key: t.id, label: `${t.id}, ${t.type.toLowerCase()}`, go: () => onUnit(t.id), to: placeAt(to.unit(site, t.id)) } : null);
  const nearest = (p: { x: number; y: number } | null) => {
    if (!p) return tokens.find((t) => t.id === sel) ?? null;
    const [x, y] = [(p.x - c.x) / c.k, (p.y - c.y) / c.k];
    const far = (t: (typeof tokens)[number]) => Math.hypot(Math.max(t.x - x, 0, x - t.x - t.w), Math.max(t.y - y, 0, y - t.y - t.h));
    const best = tokens.reduce<(typeof tokens)[number] | null>((a, b) => (a && far(a) <= far(b) ? a : b), null);
    return best && far(best) * c.k < 60 ? best : null;
  };
  const mine = (p: { x: number; y: number }) => {
    const [a, b] = [box.current!.closest('.st-root')!.getBoundingClientRect(), box.current!.getBoundingClientRect()];
    return { x: p.x - (b.x - a.x), y: p.y - (b.y - a.y) };
  };
  const held = useCallback(
    (n: { x: number; y: number; k: number }) => {
      const [w, h] = [(laid?.w ?? 1) * n.k, (laid?.h ?? 1) * n.k];
      return { k: n.k, x: Math.min(size.w - 80, Math.max(80 - w, n.x)), y: Math.min(size.h - 80, Math.max(80 - h, n.y)) };
    },
    [laid, size],
  );
  const zoom = (p: { x: number; y: number }, by: number): { left: number; on?: Way | null } => {
    const t = nearest(p);
    const k = Math.max(whole.k, Math.min(90, c.k * by));
    setCam(k === whole.k ? whole : held({ k, x: p.x - ((p.x - c.x) / c.k) * k, y: p.y - ((p.y - c.y) / c.k) * k }));
    if (by > 1 && t && Math.max(t.w, t.h) * c.k > 0.3 * Math.min(size.w, size.h)) return { left: Math.log(by), on: way(t) };
    if (by < 1 && c.k > whole.k * 1.0001) return { left: 0 };
    const left = Math.log(by) - Math.log(k / c.k);
    return { left: Math.abs(left) > 1e-9 ? left : 0, on: by > 1 ? way(t) : undefined };
  };
  const pan = (dx: number, dy: number) => setCam((was) => held({ ...(was ?? whole), x: (was ?? whole).x + dx, y: (was ?? whole).y + dy }));
  give.current = {
    closer: (p) => way(nearest(p && mine(p))),
    zoom: (p, by) => zoom(mine(p), by),
    pan,
    step: (by) => {
      if (by < 1 && c.k <= whole.k * 1.0001) return false;
      const t = tokens.find((x) => x.id === sel);
      if (by > 1 && t && Math.max(t.w, t.h) * c.k > 0.3 * Math.min(size.w, size.h)) return false;
      zoom(t ? { x: c.x + (t.x + t.w / 2) * c.k, y: c.y + (t.y + t.h / 2) * c.k } : { x: size.w / 2, y: size.h / 2 }, by);
      return true;
    },
  };
  const hands = useFingers(box, pan, (el) => onSel(el.closest('[data-unit]')?.getAttribute('data-unit') ?? null));
  const bar = niceLength(140 / c.k);
  /** The five tallest carry their names. Where two would meet, the later one stands higher. */
  const tags = useMemo(() => {
    if (!laid || !tall) return [];
    const five = laid.items.filter((t) => t.as !== 'unsized').sort((a, b) => b.z - a.z).slice(0, 5);
    return five;
  }, [laid, tall]);
  const placed = ((): { t: Item; x: number; y: number; words: string }[] => {
    const out: { t: Item; x: number; y: number; words: string }[] = [];
    for (const t of [...tags].sort((a, b) => a.y - b.y)) {
      const words = `${t.id} ${lengthWords(t.z)}`;
      const at = { t, words, x: c.x + (t.x + t.w / 2) * c.k, y: c.y + t.y * c.k - 7 };
      while (out.some((o) => Math.abs(o.y - at.y) < 15 && Math.abs(o.x - at.x) < (o.words.length + words.length) * 3.6 + 8)) at.y -= 15;
      out.push(at);
    }
    return out;
  })();
  const man = useMemo(() => (laid && tags[0] ? standsBy(tags[0], laid.items) : null), [laid, tags]);
  const scene = useMemo(
    () =>
      tall &&
      laid && (
        <>
          {laid.pads.map((p) => (
            <g key={p.id} data-testid="plot" data-area={p.id}>
              <path d={p.side} className="st-pad-side" />
              <path d={p.path} className="st-pad" />
            </g>
          ))}
          <path d={laid.drawn.map((t) => t.seen!.shadow).join('')} className="st-shadow" />
          {laid.drawn.map((t) => (
            <g key={t.id} className="st-token" data-testid="token" data-unit={t.id} data-as={t.as} data-ruled={t.ruled || undefined} data-area={t.area} data-seat={to.unit(site, t.id)} data-on={sel === t.id || undefined} data-metres={t.w} data-high={t.z}>
              <title>{`${t.id}, ${t.type}: ${t.says}`}</title>
              <path d={t.seen!.body} className="st-side" data-body="" />
              {t.as !== 'unsized' && <path d={t.seen!.body} className="st-shade" />}
              <path d={t.seen!.top} className="st-top" />
              {t.ruled || t.as === 'unsized' ? <path d={t.seen!.top} className="st-top-hatch" /> : null}
            </g>
          ))}
          <Man at={man} />
        </>
      ),
    [laid, tall, site, sel, man],
  );
  return (
    <div
      ref={box}
      className="of-sheet st-glass"
      tabIndex={0}
      role="application"
      data-heading
      aria-label="The model's equipment to size. The arrows go from unit to unit, Enter opens one, plus and minus zoom."
      data-testid="layout"
      data-k={c.k}
      data-stands={tall}
      {...hands}
      onDoubleClick={(e) => ((u) => u && onUnit(u))((e.target as Element).closest('[data-unit]')?.getAttribute('data-unit'))}
      onKeyDown={(e) => {
        const i = tokens.findIndex((t) => t.id === sel);
        if (e.key === 'Enter' && i >= 0) {
          e.preventDefault();
          return onUnit(tokens[i].id);
        }
        const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!by || !tokens.length) return;
        e.preventDefault();
        onSel(tokens[(i + by + tokens.length) % tokens.length].id);
      }}
    >
      <svg width="100%" height="100%" className="block select-none">
        <defs>
          <pattern id="st-hatch" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0V6" stroke="rgb(var(--ink-soft) / 0.5)" strokeWidth={1.4} />
          </pattern>
          <pattern id="st-hatch-ruled" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0V6" stroke="rgb(var(--violet) / 0.6)" strokeWidth={1.4} />
          </pattern>
          {/* The same inside the scene, which is drawn in metres. */}
          <pattern id="st-hatch-m" width={5} height={5} patternUnits="userSpaceOnUse" patternTransform={`scale(${1 / c.k}) rotate(45)`}>
            <path d="M0 0V5" stroke="rgb(var(--ink-soft) / 0.6)" strokeWidth={1.4} />
          </pattern>
          <pattern id="st-hatch-ruled-m" width={5} height={5} patternUnits="userSpaceOnUse" patternTransform={`scale(${1 / c.k}) rotate(45)`}>
            <path d="M0 0V5" stroke="rgb(var(--violet) / 0.7)" strokeWidth={1.4} />
          </pattern>
          <linearGradient id="st-round">
            <stop offset="0" stopColor="rgb(var(--sheet))" stopOpacity={0.5} />
            <stop offset="0.35" stopColor="rgb(var(--sheet))" stopOpacity={0.15} />
            <stop offset="1" stopColor="rgb(var(--ink))" stopOpacity={0.16} />
          </linearGradient>
        </defs>
        {tall ? (
          <>
            <g transform={`translate(${c.x} ${c.y}) scale(${c.k})`} className="st-stands">
              {scene}
            </g>
            {laid?.pads.map((p) => (
              <text key={p.id} transform={`translate(${c.x + p.at.x * c.k + 3} ${c.y + p.at.y * c.k + 16}) rotate(${SLOPE})`} className="st-plot-name">
                {fits(p.label, p.at.w * c.k)}
                <title>{p.label}</title>
              </text>
            ))}
            {tokens.map((t) => {
              const [x, y, w, h] = [c.x + t.x * c.k, c.y + t.y * c.k, t.w * c.k, t.h * c.k];
              const tagged = tags.some((g) => g.id === t.id);
              if (x > size.w || y > size.h || x + w < 0 || y + h < 0 || tagged) return null;
              const named = sel === t.id || (w > t.id.length * 7 + 6 && h > 20);
              return named ? (
                <text key={t.id} x={x + w / 2} y={sel === t.id && h <= 20 ? y - 5 : y + h / 2 + 4} textAnchor="middle" className="st-tag" data-on={sel === t.id || undefined}>
                  {t.id}
                </text>
              ) : null;
            })}
            {placed.map(({ t, x, y, words }) => (
              <g key={t.id} className="st-tag" data-testid="layout-tag" data-unit={t.id} data-on={sel === t.id || undefined}>
                <path d={`M${x} ${y + 3}V${c.y + t.y * c.k + 2}`} />
                <text x={x} y={y} textAnchor="middle">
                  {words}
                </text>
              </g>
            ))}
            {man && c.k > 6 && (
              <text x={c.x + (man.x + 0.45) * c.k} y={c.y + man.y * c.k} className="st-tag">
                {lengthWords(MAN)}
              </text>
            )}
            {/* A thing drawn smaller than a finger still takes a press. */}
            {tokens.map((t) => {
              const [w, h] = [t.w * c.k, t.h * c.k];
              const [bw, bh] = [Math.max(w, 24), Math.max(h, 24)];
              return Math.min(w, h) < 24 ? (
                <rect key={t.id} x={c.x + t.x * c.k + (w - bw) / 2} y={c.y + t.y * c.k + (h - bh) / 2} width={bw} height={bh} className="st-hit" data-unit={t.id}>
                  <title>{`${t.id}, ${t.type}: ${t.says}`}</title>
                </rect>
              ) : null;
            })}
          </>
        ) : (
          <>
            {laid?.pads.map((p) => (
              <g key={p.id} data-testid="plot" data-area={p.id}>
                <rect x={c.x + p.at.x * c.k} y={c.y + p.at.y * c.k} width={p.at.w * c.k} height={p.at.h * c.k} rx={8} className="st-plot" />
                <text x={c.x + p.at.x * c.k + 9} y={c.y + p.at.y * c.k + 17} className="st-plot-name">
                  {fits(p.label, p.at.w * c.k - 14)}
                  <title>{p.label}</title>
                </text>
              </g>
            ))}
            {tokens.map((t) => {
              const [x, y, w, h] = [c.x + t.x * c.k, c.y + t.y * c.k, t.w * c.k, t.h * c.k];
              if (x > size.w || y > size.h || x + w < 0 || y + h < 0) return null;
              return (
                <g key={t.id} className="st-token" data-testid="token" data-unit={t.id} data-as={t.as} data-ruled={t.ruled || undefined} data-area={t.area} data-seat={to.unit(site, t.id)} data-on={sel === t.id || undefined} data-metres={t.w} data-high={t.z}>
                  <title>{`${t.id}, ${t.type}: ${t.says}`}</title>
                  {t.as === 'circle' ? <circle cx={x + w / 2} cy={y + h / 2} r={w / 2} data-body="" /> : <rect x={x} y={y} width={w} height={h} rx={t.as === 'unsized' ? 3 : h / 2} data-body="" />}
                  {Math.min(w, h) < 24 && <rect x={x - 6} y={y - 6} width={w + 12} height={h + 12} className="st-hit" />}
                  {(w > t.id.length * 6.6 || sel === t.id) && (
                    <text x={x + w / 2} y={y + h / 2 + 4} textAnchor="middle">
                      {t.id}
                    </text>
                  )}
                  {t.as !== 'unsized' && w > 92 && h > 46 && (
                    <text x={x + w / 2} y={y + h / 2 + 19} textAnchor="middle" className="st-token-size">
                      {t.as === 'circle' ? `ø ${lengthWords(t.w)}` : `${lengthWords(t.w)} × ${lengthWords(t.h)}`}
                    </text>
                  )}
                </g>
              );
            })}
          </>
        )}
      </svg>
      <p className="st-arranged of-float" data-testid="layout-note">
        Arranged by openFerment so sizes can be read. No plot plan of this plant is published.
      </p>
      <div className="st-key of-float" data-testid="layout-key">
        <span>
          <i data-as="circle" /> recorded size
        </span>
        {!alone && (
          <span>
            <i data-as="ruled" /> drawn by a rule from its record
          </span>
        )}
        <span>
          <i data-as="unsized" /> size unstated
        </span>
        <AloneSwitch />
        <span className="font-num st-key-bar" data-testid="layout-bar" data-metres={bar}>
          <b style={{ width: bar * c.k }} /> {lengthWords(bar)}
        </span>
      </div>
    </div>
  );
}
const NONE: Item[] = [];
/** Where a person stands clear beside the tallest unit. */
function standsBy(by: Item, items: Item[]): { x: number; y: number } {
  const foot = by.y + by.h - 0.1;
  const spots = [by.x + by.w + 0.9, by.x - 0.9, by.x + by.w + 2.4, by.x - 2.4, by.x + by.w + 5, by.x - 5].flatMap((x) => [foot, foot - 1.5, foot + 1.5].map((y) => ({ x, y })));
  const clear = (p: { x: number; y: number }) => items.every((t) => p.x + 0.5 < t.x || p.x - 0.5 > t.x + t.w || p.y < t.y || p.y - MAN > t.y + t.h);
  return spots.find(clear) ?? spots[0];
}
/** A person, 1.8 m from head to foot. */
export const Man = ({ at }: { at: { x: number; y: number } | null }) =>
  at && (
    <g className="st-man" data-testid="layout-man" data-metres={MAN} transform={`translate(${at.x} ${at.y})`}>
      <title>A person 1.8 m tall</title>
      <circle cx={0} cy={-MAN + 0.13} r={0.13} />
      <path d={`M-0.24 ${-MAN + 0.34}H0.24L0.19 -0.85L0.15 0H0.03V-0.8H-0.03V0H-0.15L-0.19 -0.85Z`} />
    </g>
  );
const fits = (s: string, px: number) => (s.length * 6.8 <= px ? s : px < 40 ? '' : `${s.slice(0, Math.max(1, Math.floor(px / 6.8) - 1))}…`);
