// A hand that pushes on at the end of a view. Towards another view it moves the passage between them (passage.ts). Towards
// something closer inside the same view, such as the next stop of a unit, it fills the chip that names it.
import { opened, Pressure, type Turn } from '@/lib/gesture';
import type { Place, Way } from './ladder';
import { LEVEL, passage } from './passage';

export class Push {
  private pressure = new Pressure();
  constructor(
    private chip: (way: 1 | -1) => HTMLElement | null,
    private here: () => Place,
  ) {}
  private show = (way: 1 | -1, p: number) => this.chip(way)?.style.setProperty('--push', String(p));
  hears = () => passage.hears(this.show);

  /** What of a turn is left once the passage under the hand has had its part, as a natural logarithm. */
  takes(ln: number, turn: Turn): number {
    const held = passage.held;
    if (!held) return ln;
    const by = Math.abs(ln) / LEVEL();
    if (Math.sign(ln) === held) {
      passage.further(by, turn);
      return 0;
    }
    return Math.sign(ln) * passage.back(by, turn) * LEVEL();
  }
  add(way: 1 | -1, on: Way | null, ln: number, turn: Turn) {
    if (!on) return this.rest();
    if (on.to) {
      this.pressure.clear();
      return passage.push(this.here(), on.to, on.go, Math.abs(ln) / LEVEL(), turn);
    }
    const through = this.pressure.add(`${way}${on.key}`, ln, turn);
    this.show(way, this.pressure.near);
    this.show(way === 1 ? -1 : 1, 0);
    if (!through) return;
    this.rest();
    opened();
    on.go();
  }
  /** The hand has left the glass. */
  lift() {
    passage.lift();
    this.rest();
  }
  rest() {
    if (passage.held) return;
    this.pressure.clear();
    this.show(1, 0);
    this.show(-1, 0);
  }
}
