// Packed areas: each part a rectangle as large as its share, laid in rows so none grows thin (Bruls, Huizing and
// van Wijk's squarified treemap).
interface Tile<T> {
  part: T;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `parts` largest first, each with its share; the shares are scaled to fill the box. */
export function pack<T extends { share: number }>(parts: T[], x: number, y: number, w: number, h: number): Tile<T>[] {
  const total = parts.reduce((s, p) => s + p.share, 0);
  if (!(total > 0) || w <= 0 || h <= 0) return [];
  const area = (w * h) / total;
  const out: Tile<T>[] = [];
  let i = 0;
  while (i < parts.length) {
    const side = Math.min(w, h);
    // A row grows while its worst rectangle gets squarer.
    const worst = (row: T[]) => {
      const sum = row.reduce((s, p) => s + p.share, 0) * area;
      const deep = sum / side;
      return Math.max(...row.map((p) => {
        const long = (p.share * area) / deep;
        return Math.max(deep / long, long / deep);
      }));
    };
    let n = 1;
    while (i + n < parts.length && worst(parts.slice(i, i + n + 1)) <= worst(parts.slice(i, i + n))) n++;
    const row = parts.slice(i, i + n);
    const deep = (row.reduce((s, p) => s + p.share, 0) * area) / side;
    let at = 0;
    for (const part of row) {
      const long = (part.share * area) / deep;
      out.push(w >= h ? { part, x, y: y + at, w: deep, h: long } : { part, x: x + at, y, w: long, h: deep });
      at += long;
    }
    if (w >= h) [x, w] = [x + deep, w - deep];
    else [y, h] = [y + deep, h - deep];
    i += n;
  }
  return out;
}
