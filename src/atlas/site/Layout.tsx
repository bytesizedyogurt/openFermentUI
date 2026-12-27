// The model's equipment set out to its recorded size, area by area. openFerment arranges it so sizes can be read against
// each other. A unit whose record states no size stands as a hatched token, all of one size.
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lengthWords, niceLength } from '@/workspace/scale/ladder';
import { useFingers } from './fingers';
import { jobOfArea, placeAt, to, type Way } from './ladder';
import type { Give } from './ModelStage';
import { JOB_SHORT } from './models';
import type { Preview } from './previews';

type Sheet = NonNullable<Preview['sheet']>;
type Size = Preview['sizes'][number];
interface Token {
  id: string;
  type: string;
  /** How it is drawn, and the ground it takes in metres. */
  as: 'circle' | 'lying' | 'unsure' | 'unsized';
  w: number;
  h: number;
  n: number;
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

/** What a unit of unstated size stands as, in metres. */
const TOKEN = 3;
const GAP = 1.6;
const PAD = 2;

function tokenOf(u: Sheet['units'][number], s: Size | undefined): Token {
  const [d, l] = [s?.diameter?.metres, s?.length?.metres];
  const own = { id: u.id, type: u.type, n: 1, x: 0, y: 0 };
  if (!s || !d) return { ...own, as: 'unsized', w: TOKEN, h: TOKEN };
  if (l && s.lying !== false) return { ...own, as: s.lying ? 'lying' : 'unsure', w: l, h: d };
  return { ...own, as: 'circle', w: d, h: d };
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

/** The plots for a glass of a given shape, in metres. `k` is how many pixels a metre is thought to take, for the titles. */
function plots(preview: Preview, room: { w: number; h: number }, k: number): { all: Plot[]; w: number; h: number } {
  const sheet = preview.sheet!;
  const size = new Map(preview.sizes.map((s) => [s.unitId, s]));
  const unit = new Map(sheet.units.map((u) => [u.id, u]));
  const all = sheet.areas.map((a): Plot => {
    const tokens = a.unitIds.flatMap((id) => unit.get(id) ?? []).map((u) => tokenOf(u, size.get(u.id)));
    // What has a size leads, the largest first.
    tokens.sort((p, q) => Number(p.as === 'unsized') - Number(q.as === 'unsized') || q.w * q.h - p.w * p.h);
    const ground = tokens.reduce((s, t) => s + (t.w + GAP) * (t.h + GAP), 0);
    const name = `${a.label}, ${JOB_SHORT[jobOfArea(preview, a)]}`;
    const title = Math.min(name.length, 26) * (7 / k);
    const in_ = rows(tokens, Math.max(title, Math.sqrt(ground * 1.7), ...tokens.map((t) => t.w)));
    return { id: a.id, label: name, x: 0, y: 0, w: Math.max(in_.w, title) + 2 * PAD, h: in_.h + 2 * PAD + 20 / k, tokens };
  });
  // The width of the rows that lets the whole stand largest on the glass.
  const widest = Math.max(...all.map((p) => p.w));
  const sum = all.reduce((s, p) => s + p.w + 3, 0);
  let best = { most: widest, k: 0 };
  for (let i = 0; i <= 24; i++) {
    const most = widest + ((sum - widest) * i) / 24;
    const d = row(all, most);
    const fit = Math.min(room.w / d.w, room.h / d.h);
    if (fit > best.k) best = { most, k: fit };
  }
  return { all, ...row(all, best.most) };
}
/** Puts the plots in rows no wider than `most`. */
function row(all: Plot[], most: number): { w: number; h: number } {
  let [x, y, tall, wide] = [0, 0, 0, 0];
  for (const p of all) {
    if (x && x + p.w > most) [x, y, tall] = [0, y + tall + 3, 0];
    [p.x, p.y] = [x, y];
    x += p.w + 3;
    tall = Math.max(tall, p.h);
    wide = Math.max(wide, x - 3);
  }
  return { w: wide, h: y + tall };
}

export function Layout({ site, preview, give, sel, onSel, onUnit }: { site: string; preview: Preview; give: Give; sel: string | null; onSel: (id: string | null) => void; onUnit: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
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
  const room = useMemo(() => ({ x: 14, y: size.w < 640 ? 74 : 56, w: Math.max(80, size.w - 28), h: Math.max(80, size.h - (size.w < 640 ? 140 : 120)) }), [size]);
  const laid = useMemo(() => {
    if (!size.w) return null;
    let k = 4;
    let p = plots(preview, room, k);
    for (let i = 0; i < 4; i++) {
      k = Math.max(1.6, Math.min(room.w / p.w, room.h / p.h));
      p = plots(preview, room, k);
    }
    return p;
  }, [preview, room, size.w]);
  const whole = useMemo(() => {
    if (!laid) return { x: 0, y: 0, k: 1 };
    const k = Math.min(room.w / laid.w, room.h / laid.h, 14);
    return { k, x: room.x + (room.w - laid.w * k) / 2, y: room.y + (room.h - laid.h * k) / 2 };
  }, [laid, room]);
  useLayoutEffect(() => setCam(null), [whole]);
  const c = cam ?? whole;

  const tokens = useMemo(() => laid?.all.flatMap((p) => p.tokens.map((t) => ({ ...t, area: p.id, x: p.x + PAD + t.x, y: p.y + p.h - PAD - Math.max(...p.tokens.map((o) => o.y + o.h)) + t.y }))) ?? [], [laid]);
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
  return (
    <div
      ref={box}
      className="of-sheet st-glass"
      tabIndex={0}
      role="application"
      data-heading
      aria-label="The model's equipment at its recorded size. The arrows go from unit to unit, Enter opens one, plus and minus zoom."
      data-testid="layout"
      data-k={c.k}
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
        </defs>
        {laid?.all.map((p) => (
          <g key={p.id} data-testid="plot" data-area={p.id}>
            <rect x={c.x + p.x * c.k} y={c.y + p.y * c.k} width={p.w * c.k} height={p.h * c.k} rx={8} className="st-plot" />
            <text x={c.x + p.x * c.k + 9} y={c.y + p.y * c.k + 17} className="st-plot-name">
              {fits(p.label, p.w * c.k - 14)}
              <title>{p.label}</title>
            </text>
          </g>
        ))}
        {tokens.map((t) => {
          const [x, y, w, h] = [c.x + t.x * c.k, c.y + t.y * c.k, t.w * c.k, t.h * c.k];
          if (x > size.w || y > size.h || x + w < 0 || y + h < 0) return null;
          const s = preview.sizes.find((v) => v.unitId === t.id);
          const said = t.as === 'unsized' ? (s?.length ? `${s.label} ${s.length.words}, diameter unstated` : 'size unstated') : t.as === 'circle' ? `${s!.label} diameter ${s!.diameter!.words}` : `${s!.label} ${s!.length!.words} long, ${s!.diameter!.words} across${t.as === 'unsure' ? ', and the record says nothing of how it stands' : ''}`;
          return (
            <g key={t.id} className="st-token" data-testid="token" data-unit={t.id} data-as={t.as} data-area={t.area} data-seat={to.unit(site, t.id)} data-on={sel === t.id || undefined} data-px={w} data-metres={t.w}>
              <title>{`${t.id}, ${t.type}: ${said}`}</title>
              {t.as === 'circle' ? <circle cx={x + w / 2} cy={y + h / 2} r={w / 2} /> : <rect x={x} y={y} width={w} height={h} rx={t.as === 'unsized' ? 3 : h / 2} />}
              {/* A thing drawn smaller than a finger still takes a press. */}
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
      </svg>
      <p className="st-arranged of-float" data-testid="layout-note">
        Arranged by openFerment so sizes can be read. No plot plan of this plant is published.
      </p>
      <p className="st-key of-float" data-testid="layout-key">
        <span>
          <i data-as="circle" /> to its recorded diameter
        </span>
        <span>
          <i data-as="unsized" /> size unstated
        </span>
        <span className="font-num st-key-bar" data-testid="layout-bar" data-metres={bar}>
          <b style={{ width: bar * c.k }} /> {lengthWords(bar)}
        </span>
      </p>
    </div>
  );
}
const fits = (s: string, px: number) => (s.length * 6.8 <= px ? s : px < 40 ? '' : `${s.slice(0, Math.max(1, Math.floor(px / 6.8) - 1))}…`);
