// The units of the model on their way between its two pictures: from the flowsheet to the ground they stand on, area by
// area, and back. Each is drawn as a plain shape between where one picture has it and where the other does.
export interface Carried {
  /** 0 on the flowsheet, 1 on the layout, or the other way about: as the two views were given. */
  draw: (q: number) => void;
  clear: () => void;
}
type R = { x: number; y: number; w: number; h: number };

/** Where each unit stands in a view. A flowsheet with its areas closed gives a unit the place of its area. */
function seats(view: HTMLElement, o: DOMRect): { units: Map<string, R & { round: boolean; area: string }>; areas: Map<string, R> } {
  const read = (e: Element): R => {
    const r = e.getBoundingClientRect();
    return { x: r.x - o.x, y: r.y - o.y, w: r.width, h: r.height };
  };
  const units = new Map<string, R & { round: boolean; area: string }>();
  view.querySelectorAll<SVGGElement>('[data-testid=sheet-unit], [data-testid=token]').forEach((e) => {
    const shape = e.dataset.testid === 'token' ? (e.querySelector('circle, rect') ?? e) : e;
    units.set(e.dataset.unit!, { ...read(shape), round: shape.tagName === 'circle', area: e.dataset.area ?? '' });
  });
  const areas = new Map<string, R>();
  view.querySelectorAll<SVGGElement>('[data-testid=sheet-area], [data-testid=plot]').forEach((e) => areas.set(e.dataset.area!, read(e)));
  return { units, areas };
}

export function carries(host: HTMLElement, wide: HTMLElement, close: HTMLElement): Carried {
  const o = host.getBoundingClientRect();
  const [a, b] = [seats(wide, o), seats(close, o)];
  const all = [...new Set([...a.units.keys(), ...b.units.keys()])].flatMap((id) => {
    const area = a.units.get(id)?.area || b.units.get(id)?.area || '';
    const from = a.units.get(id) ?? a.areas.get(area);
    const to = b.units.get(id) ?? b.areas.get(area);
    // A unit whose area is closed on one side leaves from the middle of it.
    const small = (r: R): R => ({ x: r.x + r.w / 2 - 8, y: r.y + r.h / 2 - 8, w: 16, h: 16 });
    return from && to ? [{ area, from: a.units.has(id) ? from : small(from), to: b.units.has(id) ? to : small(to), round: !!(a.units.get(id)?.round || b.units.get(id)?.round) }] : [];
  });
  const order = [...new Set(all.map((u) => u.area))];
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(o.width * dpr);
  canvas.height = Math.round(o.height * dpr);
  canvas.dataset.carry = '';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '34', pointerEvents: 'none' });
  host.append(canvas);
  const g = canvas.getContext('2d')!;
  const ink = getComputedStyle(host).getPropertyValue('--violet').trim();
  return {
    draw: (q) => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, o.width, o.height);
      // Solid while they travel, and gone as the picture they came to takes over.
      g.globalAlpha = Math.max(0, Math.min(1, q / 0.15, (1 - q) / 0.15));
      g.lineWidth = 1.5;
      g.strokeStyle = `rgb(${ink})`;
      g.fillStyle = `rgb(${ink} / 0.16)`;
      for (const u of all) {
        const late = order.length > 1 ? (order.indexOf(u.area) / (order.length - 1)) * 0.3 : 0;
        const t = Math.max(0, Math.min(1, (q - late) / 0.7));
        const s = t * t * (3 - 2 * t);
        const at = (k: keyof R) => u.from[k] + (u.to[k] - u.from[k]) * s;
        const [x, y, w, h] = [at('x'), at('y'), at('w'), at('h')];
        g.beginPath();
        g.roundRect(x, y, w, h, u.round ? (Math.min(w, h) / 2) * s + 3 * (1 - s) : 3);
        g.fill();
        g.stroke();
      }
    },
    clear: () => canvas.remove(),
  };
}
