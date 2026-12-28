// The map: the whole Earth down to a few hundred metres, drawn from files this application carries, with the points the
// pages give it. Two fingers up and down, a wheel or a pinch magnify round the pointer; a drag and two fingers sideways
// move. It knows no point by name, and no drawing of a plant ever stands on it.
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as Press } from 'react';
import { begins, Fingers, listen } from '@/lib/gesture';
import type { AtlasMapProps } from './contract';
import { FAMILY, Mark } from './map/Mark';
import { accuracy, type Pt } from './map/project';
import { MapView, SILENT, type Said } from './map/view';
import './map/map.css';

/** One press of a key, or one double click. */
const STEP = 2;
/** How far a press goes before it is a drag, in px. */
const DRAG = { mouse: 4, touch: 8 };
/** A press on open ground waits this long for its second half, in ms. */
const TWICE = 240;

export function AtlasMap(props: AtlasMapProps) {
  const { points, regions, reach, grows, trade, layers, read, onShape, legend, reachWords, selected, other, room, onSelect, onRest, onFrame, onMoved, onCard, next, onEnter, door, handle } = props;
  const root = useRef<HTMLDivElement>(null);
  const plates = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const barWords = useRef<HTMLElement>(null);
  const push = useRef<HTMLButtonElement>(null);
  const marks = useRef(new Map<string, HTMLButtonElement>());
  const foot = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = foot.current!;
    view.current?.footed(w, h);
    // What floats over a narrow map is above the words at its foot.
    root.current!.parentElement?.style.setProperty('--foot', `${h}px`);
  });
  const fars = useRef(new Map<string, HTMLDivElement>());
  const view = useRef<MapView | null>(null);
  const live = useRef(props);
  live.current = props;
  const [said, setSaid] = useState<Said>(SILENT);

  useLayoutEffect(() => {
    const el = root.current!;
    const v = new MapView({ root: el, plates: plates.current!, canvas: canvas.current!, words: words.current!, bar: bar.current!, barWords: barWords.current!, push: () => push.current, mark: (id) => marks.current.get(id) ?? null, far: (id) => fars.current.get(id) ?? null }, live.current, live.current.opens, setSaid);
    view.current = v;
    const off = listen(el, { zoom: (at, by, turn) => v.zoomAt(at, by, turn), pan: (dx, dy) => v.pan(dx, dy), begin: () => v.begin() }, { name: 'map' });
    const sized = new ResizeObserver(() => v.size());
    sized.observe(el);
    // Another screen may hold more pixels in the same window.
    const again = () => v.size();
    window.addEventListener('resize', again);
    const theme = new MutationObserver(() => {
      v.readInks();
      v.draw();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      off();
      sized.disconnect();
      theme.disconnect();
      window.removeEventListener('resize', again);
      v.stop();
      words.current?.replaceChildren();
      plates.current?.replaceChildren();
      view.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    view.current?.update({ points, regions, reach, grows, trade, layers, read, selected, other, room, next, door, onRest, onFrame, onMoved, onEnter, onCard });
  }, [points, regions, reach, grows, trade, layers, read, selected, other, room, next, door, onRest, onFrame, onMoved, onEnter, onCard]);

  useEffect(() => door?.hears((p) => push.current?.style.setProperty('--push', String(p))), [door, said.closer?.id]);

  // How much room each point's words take, as they are set.
  useLayoutEffect(() => {
    const measure = () => marks.current.forEach((el, id) => {
      const w = el.querySelector<HTMLElement>('.of-point-words');
      if (w) view.current?.measure(id, w.offsetWidth, w.offsetHeight);
    });
    measure();
    let on = true;
    void document.fonts?.ready.then(() => on && measure());
    return () => {
      on = false;
    };
  }, [points, said.near, said.card, said.unfolds, selected, other]);

  useImperativeHandle(
    handle,
    () => ({
      zoom: (by) => view.current?.step(by),
      showAll: () => view.current?.showAll(),
      frame: (id, opts) => view.current?.frame(id, opts?.glide === false ? 0 : undefined, opts?.km),
      holds: (id) => !!view.current?.holds(id),
      go: (cam, opts) => view.current?.go(cam, opts?.glide !== false),
      around: (places, opts) => view.current?.around(places, opts?.glide !== false),
      camera: () => view.current!.cam,
      across: () => view.current?.across() ?? Infinity,
      near: (id, km, ms) => view.current?.near(id, km, ms),
      focus: () => root.current?.focus({ preventScroll: true }),
    }),
    [],
  );

  // ── fingers and the pointer ────────────────────────────────────────
  const down = useRef(new Fingers());
  const press = useRef<{ at: Pt; dragging: boolean } | null>(null);
  const dragged = useRef(false);
  const waits = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(waits.current), []);
  const placeOf = (e: { clientX: number; clientY: number }): Pt => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** What a page laid under the pointer says its number alongside it. */
  const hovers = (on: Element | null, at: Pt) => {
    const el = tip.current;
    if (!el) return;
    const hit = onShape && on && !on.closest('button, a, .of-far-words, .at-legend') ? view.current?.shapeAt(at) : null;
    root.current!.toggleAttribute('data-over', !!hit);
    el.hidden = !hit;
    if (!hit) return;
    if (el.textContent !== hit.says) el.textContent = hit.says;
    const { w } = view.current!.glass;
    const wide = el.offsetWidth;
    el.style.transform = `translate(${Math.max(8, Math.min(at.x + 14, w - wide - 8))}px, ${at.y > 70 ? at.y - 14 - el.offsetHeight : at.y + 20}px)`;
  };
  const onDown = (e: Press) => {
    if (e.button !== 0 || (e.target as Element).closest('.of-atlas-closer, .of-far-words, .at-legend')) return;
    if (e.isPrimary) {
      down.current.clear();
      dragged.current = false;
    }
    down.current.press(e.pointerId, placeOf(e));
    view.current?.begin();
    view.current?.hold(down.current.count);
    if (down.current.count === 1) {
      begins();
      press.current = { at: placeOf(e), dragging: false };
    } else {
      // A second finger: no press is meant any more, and both are followed wherever they go.
      dragged.current = true;
      if (press.current) press.current.dragging = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };
  const onMove = (e: Press) => {
    // On the way in itself the pointer is over no ground, and the way keeps the name it has.
    if (e.pointerType !== 'touch' && !press.current && !(e.target as Element).closest('.of-atlas-closer')) {
      view.current?.points(placeOf(e));
      hovers(e.target as Element, placeOf(e));
    }
    const p = press.current;
    if (!p || !down.current.has(e.pointerId)) return;
    const to = placeOf(e);
    if (!p.dragging) {
      if (Math.hypot(to.x - p.at.x, to.y - p.at.y) < (e.pointerType === 'touch' ? DRAG.touch : DRAG.mouse)) return;
      p.dragging = true;
      dragged.current = true;
      hovers(null, to);
      root.current!.dataset.dragging = '';
    }
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
    const move = down.current.move(e.pointerId, to);
    if (move) view.current?.pinch(move.from, move.to, move.by);
  };
  const onUp = (e: Press) => {
    if (!down.current.has(e.pointerId)) return;
    down.current.lift(e.pointerId);
    view.current?.hold(down.current.count);
    if (down.current.count) return;
    press.current = null;
    delete root.current!.dataset.dragging;
  };
  const onClick = (e: React.MouseEvent) => {
    if (dragged.current) {
      // The end of a drag that began on a point presses nothing.
      dragged.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const at = e.target as Element;
    if (at.closest('button, .of-far-words')) return;
    setTold(null);
    clearTimeout(waits.current);
    const hit = onShape && !at.closest('a, .at-legend') ? view.current?.shapeAt(placeOf(e), e.detail && 'pointerType' in e.nativeEvent && (e.nativeEvent as PointerEvent).pointerType === 'touch' ? 14 : undefined) : null;
    if (hit) {
      hovers(null, placeOf(e));
      if (e.detail < 2) waits.current = setTimeout(() => live.current.onShape?.(hit.id), TWICE);
      return;
    }
    if (e.detail < 2) waits.current = setTimeout(() => live.current.onSelect(null), TWICE);
  };
  const onDouble = (e: React.MouseEvent) => {
    if ((e.target as Element).closest('button, .of-far-words')) return;
    clearTimeout(waits.current);
    view.current?.step(STEP, placeOf(e));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const v = view.current;
    if (!v) return;
    const far = e.shiftKey ? 240 : 80;
    const does: Record<string, () => void> = {
      '+': () => v.step(STEP),
      '=': () => v.step(STEP),
      '-': () => v.step(1 / STEP),
      _: () => v.step(1 / STEP),
      '0': () => v.showAll(),
      ArrowLeft: () => v.nudge(far, 0),
      ArrowRight: () => v.nudge(-far, 0),
      ArrowUp: () => v.nudge(0, far),
      ArrowDown: () => v.nudge(0, -far),
    };
    if (!does[e.key]) return;
    e.preventDefault();
    does[e.key]();
  };

  // A far end says what it depends on under a pointer that depends on it, to a press and to Enter.
  const [told, setTold] = useState<{ id: string; pressed: boolean } | null>(null);
  const tells = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(tells.current), []);
  useEffect(() => setTold(null), [selected]);
  const over = (id: string, on: boolean) => {
    clearTimeout(tells.current);
    tells.current = setTimeout(() => setTold((t) => (on ? (t?.pressed ? t : { id, pressed: false }) : t?.pressed ? t : null)), on ? 120 : 220);
  };

  const free = { top: room.top, right: room.right, bottom: room.bottom, left: room.left };
  return (
    <div
      ref={root}
      className="of-atlas"
      data-testid="atlas-map"
      role="application"
      aria-roledescription="map"
      aria-label="Map. Plus and minus zoom, the arrows move, 0 shows every place."
      tabIndex={0}
      onKeyDown={onKey}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={(e) => hovers(null, placeOf(e))}
      // A finger's own hold passes from what it touched to the map, which is no end of it.
      onLostPointerCapture={(e) => e.target === e.currentTarget && onUp(e)}
      onClickCapture={onClick}
      onDoubleClick={onDouble}
      onDragStart={(e) => e.preventDefault()}
    >
      <div ref={plates} className="of-atlas-plates" aria-hidden="true" />
      <canvas ref={canvas} className="of-atlas-ground" aria-hidden="true" />
      <div ref={words} className="of-atlas-words" aria-hidden="true" />
      {reach?.map((r) => (
        <div
          key={r.id}
          ref={(el) => {
            if (el) fars.current.set(r.id, el);
            else fars.current.delete(r.id);
          }}
          className="of-far"
          data-testid="reach-end"
          data-id={r.id}
          data-way={r.way}
          data-side="right"
          data-opens="down"
          onPointerEnter={(e) => e.pointerType === 'mouse' && over(r.id, true)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && over(r.id, false)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || told?.id !== r.id) return;
            e.preventDefault();
            e.stopPropagation();
            setTold(null);
            e.currentTarget.querySelector('button')?.focus();
          }}
        >
          <button type="button" aria-expanded={told?.id === r.id} aria-label={`${r.name}. ${r.says}. What this rests on`} onClick={() => setTold((t) => (t?.id === r.id && t.pressed ? null : { id: r.id, pressed: true }))}>
            <b>{r.name}</b>
            <span>{r.says}</span>
          </button>
          {told?.id === r.id && (
            <div className="of-far-words of-float" data-testid="reach-words" onWheel={(e) => e.stopPropagation()}>
              {reachWords?.(r.id)}
            </div>
          )}
        </div>
      ))}
      {points.map((p) => (
        <button
          key={p.id}
          ref={(el) => {
            if (el) marks.current.set(p.id, el);
            else marks.current.delete(p.id);
          }}
          type="button"
          className="of-point"
          data-testid="map-point"
          data-id={p.id}
          data-side="none"
          data-family={p.family}
          data-held={p.id === selected ? 'selected' : p.id === other ? 'other' : undefined}
          data-dim={p.dim ? '' : undefined}
          data-card={said.card === p.id ? '' : undefined}
          aria-pressed={p.id === selected}
          aria-label={`${p.name}, ${p.tag}, ${FAMILY[p.family]}, ${accuracy(p)}`}
          // The card is the way into the site, and the mark the way to what its documents say.
          onClick={(e) => (door && (e.target as Element).closest('[data-testid=site-card]') ? view.current?.enter(p.id) : onSelect(p.id))}
          onFocus={(e) => e.currentTarget.matches(':focus-visible') && view.current?.focusPoint(p.id)}
        >
          <span data-twin="mark">
            <Mark family={p.family} />
          </span>
          <span className="of-point-words" aria-hidden="true">
            <span className="of-point-name"><span data-twin="title">{p.name}</span></span>
            {door && said.card === p.id ? door.words(p.id, said.unfolds) : <span className="of-point-tag">{p.tag}</span>}
            {said.near[p.id] && <span className="of-point-near">{said.near[p.id]}</span>}
          </span>
        </button>
      ))}
      {/* After the places, so Tab goes from the map to a place first. */}
      <div ref={foot} className="of-atlas-foot" style={{ left: Math.max(12, free.left), bottom: free.bottom, maxWidth: `min(760px, calc(100% - ${Math.max(12, free.left) + Math.max(12, free.right)}px))` }}>
        {legend?.(said.grows, said.trades, said.layers)}
        {said.cover && <span data-testid="map-cover">{said.cover}</span>}
        <span className="of-atlas-bar" data-testid="map-scale">
          <i ref={bar} aria-hidden="true" />
          <b ref={barWords} className="font-num" />
          <span data-testid="map-credit">{said.credit}</span>
        </span>
      </div>
      <div ref={tip} className="of-float of-shape-says" hidden aria-hidden="true" data-testid="shape-says" />
      <div className="of-atlas-over" style={free}>
        <span role="status">{said.end && <span className="of-float of-atlas-end block" data-testid="map-end">{said.end}</span>}</span>
        {said.closer && (
          <button ref={push} type="button" className="of-float of-atlas-closer" data-testid="map-closer" onClick={() => view.current?.enter(said.closer!.id)}>
            <span>Closer: {said.closer.label}</span>
          </button>
        )}
      </div>
    </div>
  );
}
