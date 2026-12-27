// The map under a hand, in a real Chromium: what a gesture does to the ground beneath it, read from the camera the map
// writes on itself (data-cam) at every frame it draws. Every sum here is worked out apart from the map's own code.
import type { Locator, Page } from 'playwright';
import { SITES } from '../../src/atlas/sites';

type Cam = { x: number; y: number; k: number };
type P = { x: number; y: number };
const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
const map = (page: Page): Locator => page.getByTestId('atlas-map');
const read = (s: string | null): Cam => {
  const [x, y, k] = (s ?? '').split(',').map(Number);
  return { x, y, k };
};
const cam = async (page: Page): Promise<Cam> => read(await map(page).getAttribute('data-cam'));
const point = (page: Page, id: string): Locator => page.locator(`[data-testid=map-point][data-id="${id}"]`);
const mercator = (lat: number, lon: number): P => ({ x: (lon + 180) / 360, y: 0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI) });

async function still(page: Page): Promise<Cam> {
  await page.evaluate(() => delete (window as unknown as { __cam?: string }).__cam);
  await page.waitForFunction(() => {
    const w = window as unknown as { __cam?: string; __since?: number };
    const now = document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.cam;
    if (!now || now !== w.__cam) [w.__cam, w.__since] = [now, performance.now()];
    return !!now && performance.now() - w.__since! > 260;
  });
  return cam(page);
}
async function open(page: Page, w = 1280, h = 800): Promise<{ box: { x: number; y: number; width: number; height: number }; at: Cam }> {
  // tsx names the functions it hands to the page by a helper the page has to have.
  await page.addInitScript('window.__name = (f) => f');
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/#/');
  await map(page).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.of-ground').length > 0 || window.innerWidth < 500);
  const at = await still(page);
  return { box: (await map(page).boundingBox())!, at };
}
/** Where a ground place stands under a camera, on the map's own glass. */
const glass = (g: P, c: Cam, box: { width: number; height: number }): P => {
  const dx = g.x - c.x;
  return { x: box.width / 2 + (dx - Math.round(dx)) * c.k, y: box.height / 2 + (g.y - c.y) * c.k };
};
const ground = (p: P, c: Cam, box: { width: number; height: number }): P => ({ x: c.x + (p.x - box.width / 2) / c.k, y: c.y + (p.y - box.height / 2) / c.k });
const apart = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

type Turn = { dy: number; dx?: number; mode?: number; ctrl?: boolean };
/** One wheel event a frame at one place, and the camera after each frame. */
const wheels = (page: Page, at: P, turns: Turn[], rest = 10): Promise<Cam[]> =>
  page.evaluate(
    async ([p, list, idle]) => {
      const el = document.querySelector<HTMLElement>('[data-testid=atlas-map]')!;
      const r = el.getBoundingClientRect();
      const out: { x: number; y: number; k: number }[] = [];
      const note = () => {
        const [x, y, k] = el.dataset.cam!.split(',').map(Number);
        out.push({ x, y, k });
      };
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      for (const t of list) {
        el.dispatchEvent(new WheelEvent('wheel', { clientX: r.x + p.x, clientY: r.y + p.y, deltaY: t.dy, deltaX: t.dx ?? 0, deltaMode: t.mode ?? 0, ctrlKey: !!t.ctrl, bubbles: true, cancelable: true }));
        await frame();
        await new Promise((done) => setTimeout(done));
        note();
      }
      for (let i = 0; i < idle; i++) await frame();
      note();
      return out;
    },
    [at, turns, rest] as const,
  );
/** In towards Iowa until the map has room to go both ways. */
async function near(page: Page, box: { width: number; height: number }): Promise<P> {
  const at = glass(mercator(42.33, -93.66), await cam(page), box);
  await wheels(page, at, Array.from({ length: 9 }, () => ({ dy: -120 })), 20);
  await still(page);
  return at;
}

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'map-anchor': async (page) => {
    const { box } = await open(page);
    await near(page, box);
    const at = { x: 517, y: 333 };
    const g = ground(at, await cam(page), box);
    const turns: Turn[] = Array.from({ length: 40 }, (_, i) => [{ dy: -100 }, { dy: -3.5 }, { dy: 60 }, { dy: -2.25, ctrl: true }, { dy: -3, mode: 1 }, { dy: 41.7 }, { dy: 1.5, ctrl: true }, { dy: -0.4 }][i % 8]);
    const seen = await wheels(page, at, turns);
    const worst = Math.max(...seen.map((c) => apart(glass(g, c, box), at)));
    const moved = Math.max(...seen.map((c) => c.k)) / Math.min(...seen.map((c) => c.k));
    say(moved > 1.5, `the map hardly magnified: ${moved.toFixed(2)}`);
    say(worst < 1, `the ground under the pointer strayed ${worst.toFixed(3)} px`);
    return `40 mixed wheel events, magnified ×${moved.toFixed(1)}, the ground under the pointer strayed ${worst.toExponential(1)} px at most`;
  },
  'map-cycles': async (page) => {
    const { box } = await open(page);
    const at = await near(page, box);
    const from = await still(page);
    const g = [ground({ x: 200, y: 150 }, from, box), ground({ x: 1000, y: 700 }, from, box)];
    for (let i = 0; i < 10; i++) {
      await wheels(page, { x: at.x + 40 * i, y: at.y + 11 * i }, Array.from({ length: 6 }, () => ({ dy: -53 })), 12);
      await page.waitForTimeout(210);
      await wheels(page, { x: at.x + 40 * i, y: at.y + 11 * i }, Array.from({ length: 6 }, () => ({ dy: 53 })), 12);
      await page.waitForTimeout(210);
    }
    const to = await still(page);
    const drift = Math.max(...g.map((p) => apart(glass(p, from, box), glass(p, to, box))));
    say(drift < 1, `ten times in and out left the map ${drift.toFixed(2)} px off`);
    return `ten times in and out came back within ${drift.toExponential(1)} px`;
  },
  'map-reversal': async (page) => {
    const { box } = await open(page);
    const at = await near(page, box);
    const seen = await wheels(page, at, [...Array.from({ length: 12 }, () => ({ dy: -100 })), { dy: 30 }], 10);
    const [last, turned] = [seen[11].k, seen[12].k];
    say(turned < last, `after a turn back the next frame still went closer: ${last} to ${turned}`);
    const end = seen[13].k;
    // What the push inward still owed is settled out of the steps that follow, half of each at most (src/lib/gesture.ts).
    const part = -Math.log(end / last) / (30 * 0.0024);
    say(part > 0.5 - 1e-9 && part < 1 + 1e-9, `the turn back went ${part.toFixed(3)} of the hand's own step`);
    return `a turn back acts on the next frame, by ${part.toFixed(2)} of the hand's own step`;
  },
  'map-drag': async (page) => {
    const { box } = await open(page);
    await near(page, box);
    const from = await still(page);
    const a = { x: 700, y: 250 };
    const g = ground(a, from, box);
    await page.mouse.move(box.x + a.x, box.y + a.y);
    await page.mouse.down();
    let worst = 0;
    for (const [x, y] of [[712, 259], [760, 300], [655, 410], [500, 377]]) {
      await page.mouse.move(box.x + x, box.y + y, { steps: 4 });
      await page.waitForTimeout(40);
      worst = Math.max(worst, apart(glass(g, await cam(page), box), { x, y }));
    }
    // A hand that rests before it lets go leaves the ground where it is.
    await page.waitForTimeout(260);
    const held = await cam(page);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await cam(page);
    say(worst < 0.5, `the ground left the hand by ${worst.toFixed(2)} px`);
    say(apart(held, after) * held.k < 0.01, 'the map went on after a hand at rest let go');
    say(held.k === from.k, 'a drag changed the scale');
    return `the ground stays under the hand within ${worst.toExponential(1)} px, and stays where a hand at rest lets go`;
  },
  'map-hand-over': async (page) => {
    const { box } = await open(page);
    await point(page, 'panipat').click();
    await page.waitForFunction((k0) => Number(document.querySelector<HTMLElement>('[data-testid=atlas-map]')!.dataset.cam!.split(',')[2]) > k0 * 1.6, (await cam(page)).k);
    const at = { x: 400, y: 420 };
    const [, , , end] = await wheels(page, at, [{ dy: 10 }, { dy: 10 }, { dy: 10 }], 6);
    await page.waitForTimeout(700);
    const later = await cam(page);
    // Whatever the panel does as it settles, the flight itself is over at the first event.
    say(Math.abs(Math.log(later.k / end.k)) < 1e-9, `the flight went on after a hand took the map: ${end.k} to ${later.k}`);
    say(box.width > 0, '');
    return 'a wheel stops a flight at the frame on the glass, and the flight does not come back';
  },
  'map-shows-all': async (page) => {
    const told: string[] = [];
    for (const [w, h] of [[1280, 800], [1440, 900], [1024, 640], [390, 844]]) {
      await open(page, w, h);
      const free = (await map(page).getAttribute('data-free'))!.split(',').map(Number);
      const box = (await map(page).boundingBox())!;
      const tags = await page.locator('[data-testid=map-point]').evaluateAll((els) =>
        els.map((el) => {
          const [m, t] = [el.querySelector('svg')!.getBoundingClientRect(), el.querySelector('.of-point-words')!.getBoundingClientRect()];
          return { id: el.getAttribute('data-id')!, side: el.getAttribute('data-side'), m: { x: m.x, y: m.y, w: m.width, h: m.height }, t: { x: t.x, y: t.y, w: t.width, h: t.height } };
        }),
      );
      say(tags.length >= 4, `${tags.length} points at ${w}×${h}`);
      const out = tags.filter(({ m }) => m.x - box.x < free[0] || m.y - box.y < free[1] || m.x + m.w - box.x > free[0] + free[2] || m.y + m.h - box.y > free[1] + free[3]);
      say(!out.length, `outside the free map at ${w}×${h}: ${out.map((t) => t.id).join(', ')}`);
      const meets = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      // Two marks stand clear of each other when their middles are a mark's width apart; words take up their whole box.
      const boxes = tags.flatMap((t) => [{ id: t.id, b: t.m, mark: true }, ...(t.side === 'none' ? [] : [{ id: t.id, b: t.t, mark: false }])]);
      const middles = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);
      const on = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.id !== b.id && (a.mark && b.mark ? middles(a.b, b.b) < Math.max(a.b.w, b.b.w) - 0.1 : meets(a.b, b.b))).map((b) => `${a.id} on ${b.id}`));
      say(!on.length, `at ${w}×${h}: ${on.join(', ')}`);
      if (w > 760) say(tags.every((t) => t.side !== 'none' || t.id.startsWith('study-')), `without words at ${w}×${h}: ${tags.filter((t) => t.side === 'none').map((t) => t.id).join(', ')}`);
      told.push(`${w}×${h}`);
    }
    return `every point stands clear in the free map at ${told.join(', ')}`;
  },
  'map-second-plant': async (page) => {
    const told: string[] = [];
    for (const [w, h] of [[1280, 800], [1024, 640], [390, 844]])
      for (const from of ['site/jewell', 'case/jewell', 'compare/panipat']) {
        await page.setViewportSize({ width: w, height: h });
        await page.goto('about:blank');
        await page.goto(`/#/${from}`);
        if (!from.startsWith('compare')) await page.getByRole('button', { name: /compare/i }).or(page.getByRole('link', { name: /compare/i })).first().click();
        await page.getByTestId('choose-second').waitFor();
        await still(page);
        const free = (await map(page).getAttribute('data-free'))!.split(',').map(Number);
        const box = (await map(page).boundingBox())!;
        const seen = await page.locator('[data-testid=map-point]').evaluateAll((els) => els.map((el) => ({ id: el.getAttribute('data-id')!, m: el.querySelector('svg')!.getBoundingClientRect().toJSON() as DOMRect, side: el.getAttribute('data-side') })));
        say(seen.length === SITES.length, `${seen.length} points to choose from at ${w}×${h}`);
        const out = seen.filter(({ m }) => m.x - box.x < free[0] || m.y - box.y < free[1] || m.x + m.width - box.x > free[0] + free[2] || m.y + m.height - box.y > free[1] + free[3]);
        say(!out.length, `under the panel or off the glass from ${from} at ${w}×${h}: ${out.map((x) => x.id).join(', ')}`);
        if (from === 'site/jewell') told.push(`${w}×${h}`);
      }
    return `every plant stands clear of the panel at ${told.join(', ')}, from a place, a page and an address`;
  },
  /** Closing a place gives back the view it was chosen from, whenever it is pressed and whatever was read between. */
  'map-gives-back': async (page) => {
    await open(page);
    const box = (await map(page).boundingBox())!;
    await page.mouse.move(box.x + 640, box.y + 300);
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -90);
    const from = await still(page);
    const same = (a: typeof from) => Math.abs(a.k / from.k - 1) < 1e-6 && Math.hypot(a.x - from.x, a.y - from.y) * from.k < 2;
    const find = async () => {
      await page.getByTestId('atlas-find').fill('Sarina');
      await page.keyboard.press('Enter');
      await page.getByTestId('site-panel').waitFor();
    };
    for (const wait of [100, 600, 800, 1000, 1400]) {
      await find();
      await page.waitForTimeout(wait);
      await page.getByTestId('site-panel').getByRole('button', { name: /close/i }).first().click();
      const back = await still(page);
      say(same(back), `closed ${wait} ms after it was chosen, the map stands at ×${(back.k / from.k).toFixed(3)} of the view it came from`);
    }
    await find();
    await still(page);
    await page.getByRole('button', { name: 'View evidence' }).or(page.getByRole('link', { name: 'View evidence' })).first().click();
    await page.getByTestId('case-page').waitFor();
    await page.goBack();
    await page.getByTestId('site-panel').waitFor();
    await page.keyboard.press('Escape');
    const back = await still(page);
    say(same(back), `after its evidence was read, the map stands at ×${(back.k / from.k).toFixed(3)} of the view it came from`);
    return 'the earlier view comes back within 2 px at five moments, and after the evidence was read';
  },
  'map-keyboard': async (page) => {
    await open(page);
    await map(page).focus();
    const from = await cam(page);
    await page.keyboard.press('+');
    const closer = await still(page);
    say(Math.abs(closer.k / from.k - 2) < 1e-6, `+ magnified ×${closer.k / from.k}`);
    await page.keyboard.press('ArrowRight');
    const moved = await still(page);
    say(Math.abs((moved.x - closer.x) * moved.k - 80) < 1e-6, 'the right arrow did not move the glass 80 px');
    await page.keyboard.press('0');
    const all = await still(page);
    say(Math.abs(all.k / from.k - 1) < 1e-6, '0 did not show every point again');
    // To a point by Tab alone, wherever the page puts the map among its controls.
    await map(page).focus();
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => document.activeElement?.getAttribute('data-id'));
    say(!!id, 'Tab from the map does not reach a point');
    const named = await point(page, id!).getAttribute('aria-label');
    await page.keyboard.press('Enter');
    await page.waitForFunction((i) => document.querySelector(`[data-testid=map-point][data-id="${i}"]`)?.getAttribute('aria-pressed') === 'true', id);
    return `keys zoom, move and show all; Tab and Enter choose ${id}, heard as “${named}”`;
  },
  'map-pinch': async (page) => {
    const { box } = await open(page, 390, 844);
    await near(page, box);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: P[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, id) => ({ x: box.x + p.x, y: box.y + p.y, id })) });
    const hand = (mid: P, half: number): P[] => [{ x: mid.x - half, y: mid.y - half * 0.4 }, { x: mid.x + half, y: mid.y + half * 0.4 }];
    const from = await still(page);
    let mid = { x: 190, y: 330 };
    const g = ground(mid, from, box);
    await touch('touchStart', [hand(mid, 40)[0]]);
    await touch('touchStart', hand(mid, 40));
    let worst = 0;
    for (let i = 1; i <= 24; i++) {
      mid = { x: 190 + 3 * i, y: 330 + 40 * Math.sin(i / 4) };
      const half = i <= 14 ? 40 + 4 * i : 96 - 3 * (i - 14);
      await touch('touchMove', hand(mid, half));
      await page.waitForTimeout(30);
      worst = Math.max(worst, apart(glass(g, await cam(page), box), mid));
    }
    await touch('touchEnd', []);
    const after = await cam(page);
    const want = 66 / 40;
    say(worst < 1, `the ground between the fingers strayed ${worst.toFixed(2)} px`);
    say(Math.abs(after.k / from.k / want - 1) < 0.01, `the fingers opened ×${want} and the map ×${(after.k / from.k).toFixed(3)}`);
    return `the ground between two fingers follows them within ${worst.toFixed(2)} px as they open, close and move`;
  },
  'map-ends': async (page) => {
    const { box } = await open(page);
    // Out past the whole world: the map holds still and says so.
    await wheels(page, { x: 640, y: 400 }, Array.from({ length: 10 }, () => ({ dy: 120 })), 20);
    const wide = await cam(page);
    say(Math.abs(wide.k - box.width) < 1e-6, `the widest view is ${wide.k} px for a glass of ${box.width}`);
    await page.getByTestId('map-end').waitFor();
    // In on Jewell as far as the streets of its county bear.
    await point(page, 'jewell').click();
    await still(page);
    // The ground itself, where no board opens over it.
    await page.goto('/#/site/jewell/ground');
    for (let i = 0; i < 4; i++) {
      const m = (await point(page, 'jewell').locator('svg').boundingBox())!;
      await wheels(page, { x: m.x + m.width / 2 - box.x, y: m.y + m.height / 2 - box.y }, Array.from({ length: 14 }, () => ({ dy: -120 })), 20);
    }
    const close = await still(page);
    const free = Number((await map(page).getAttribute('data-free'))!.split(',')[2]);
    const lat = Math.atan(Math.sinh((0.5 - close.y) * 2 * Math.PI));
    const metres = (2 * Math.PI * 6378137 * Math.cos(lat) * free) / close.k;
    say(metres > 290 && metres < 310, `the closest view at Jewell spans ${metres.toFixed(0)} m`);
    say(/Census/.test(await page.getByTestId('map-credit').innerText()), 'the Census is not credited where its streets are drawn');
    const box2 = { x: 300, y: 300 };
    const before = await cam(page);
    await wheels(page, box2, [{ dy: -20 }], 6);
    say((await cam(page)).k === before.k, 'the map moved past its end');
    return `out to one world across the glass and in to ${metres.toFixed(0)} m across the free map, where it holds still`;
  },
  'map-names': async (page) => {
    const { box } = await open(page);
    await near(page, box);
    const at = glass(mercator(42.33, -93.66), await cam(page), box);
    let most = 0;
    for (let i = 0; i < 12; i++) {
      await wheels(page, at, Array.from({ length: 3 }, () => ({ dy: -70 })), 1);
      const { on, n } = await page.evaluate(() => {
        const r = (e: Element) => e.getBoundingClientRect();
        const tags = [...document.querySelectorAll('[data-testid=map-point]:not([data-side=none]) .of-point-words')].map(r);
        const words = [...document.querySelectorAll<HTMLElement>('.of-ground')].filter((e) => e.style.visibility !== 'hidden' && !e.style.transform.includes('rotate'));
        const range = document.createRange();
        const on = words.flatMap((e) => {
          range.selectNodeContents(e);
          const w = range.getBoundingClientRect();
          return tags.some((t) => w.x < t.right - 1 && t.x < w.right - 1 && w.y < t.bottom - 1 && t.y < w.bottom - 1) ? [e.textContent] : [];
        });
        return { on, n: words.length };
      });
      most = Math.max(most, n);
      say(!on.length, `under a point's words: ${on.join(', ')}`);
    }
    say(most > 5, `only ${most} names on the ground`);
    return `up to ${most} of the ground's names in sight on the way in, none under a point's words`;
  },
};
