// How the views move: a passage under the hand, what it carries, and what a thing let go does. A wheel turned by a script has
// the timing of a script, so a turn here is a small one that comes every 16 ms, as a trackpad sends them.
import type { Page } from 'playwright';

const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
const hash = (page: Page) => page.evaluate(() => window.location.hash.replace(/^#/, '') || '/');
/** The passage is over. A change of address is seen by the page a frame later, so it is given two. */
const settle = async (page: Page) => {
  await page.waitForTimeout(50);
  await page.waitForFunction(() => !document.querySelector('[data-passing]'));
};
/** How far the passage has come, or null with none under way. */
const come = (page: Page) => page.evaluate(() => ((e) => (e ? Number(e.dataset.p ?? 0) : null))(document.querySelector<HTMLElement>('[data-passing]')));
const middle = async (page: Page, selector: string) => {
  const r = (await page.locator(selector).first().boundingBox())!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
async function open(page: Page, at: string) {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${at}`);
  await page.getByTestId('atlas-map').waitFor();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.ground === 'in');
  if (/\/(board|step|model)/.test(at)) await page.getByTestId('site-stage').waitFor();
}
async function built(page: Page, plant: string) {
  if (!page.url().startsWith('http')) {
    await page.addInitScript('window.__name = (f) => f');
    await page.goto('/#/');
  }
  for (const end = Date.now() + 100_000; ; await page.waitForTimeout(1000)) {
    const p = await page.evaluate(async (n) => (await fetch(`/api/library/${n}/preview`)).json() as Promise<{ status: string }>, plant);
    if (p.status === 'ready') return;
    say(Date.now() < end, `${plant}: ${p.status}`);
  }
}
/** Small turns, 16 ms apart. What the passage stood at after each. */
async function turns(page: Page, list: number[], every = 16): Promise<(number | null)[]> {
  const seen: (number | null)[] = [];
  for (const dy of list) {
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(every);
    seen.push(await come(page));
  }
  return seen;
}
const rep = (n: number, v: number) => Array.from({ length: n }, () => v);
const FERMENT = '[data-testid=board-step][data-step=ferment]';
/** On the board, the hand over the fermenter. */
async function overStep(page: Page) {
  await open(page, '/site/jewell/board');
  await page.locator(FERMENT).waitFor();
  const p = await middle(page, FERMENT);
  await page.mouse.move(p.x, p.y);
  return p;
}
/** Watches every frame from now on. `read` runs in the page. */
const watch = (page: Page, read: string) =>
  page.evaluate((body) => {
    const w = window as unknown as { __seen: unknown[]; __gaps: number[]; __on: boolean };
    const look = new Function(`return (${body})()`) as () => unknown;
    [w.__seen, w.__gaps, w.__on] = [[], [], true];
    let was = performance.now();
    const step = (t: number) => {
      w.__gaps.push(t - was);
      was = t;
      w.__seen.push(look());
      if (w.__on) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, read);
const seen = <T>(page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __seen: unknown[]; __gaps: number[]; __on: boolean };
    w.__on = false;
    return { all: w.__seen, gaps: w.__gaps.slice(2).sort((a, b) => a - b) };
  }) as Promise<{ all: T[]; gaps: number[] }>;

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'pass-tracks': async (page) => {
    await overStep(page);
    const p = await turns(page, rep(14, -5));
    say(p.every((v) => v !== null) && p.every((v, i) => !i || v! > p[i - 1]!), `the view stood at ${p.join(' ')}`);
    const steps = p.slice(1).map((v, i) => v! - p[i]!);
    say(Math.max(...steps) - Math.min(...steps) < 0.02, `equal turns moved it by ${steps.map((s) => s.toFixed(3)).join(' ')}`);
    say((await hash(page)).endsWith('/board'), 'the address went before the hand let go');
    return `14 equal turns moved the view by equal parts of its way, to ${p[13]!.toFixed(2)}, with the address still the board’s`;
  },

  'pass-turns': async (page) => {
    // On short glass the board under the hand scrolls, and the hand's turn back is the passage's all the same.
    await page.setViewportSize({ width: 1280, height: 640 });
    await overStep(page);
    say(await page.locator('.st-lanes, .st-board').evaluateAll((all) => all.some((e) => [e, ...e.querySelectorAll('*'), e.parentElement!].some((x) => x.scrollHeight > x.clientHeight + 4 && getComputedStyle(x).overflowY !== 'visible'))), 'the board has nothing to scroll at this height');
    const inn = await turns(page, rep(10, -5));
    const back = await turns(page, rep(4, 5));
    // A script reads the page a frame late, so the second reading holds the first turn.
    say(back[1] !== null && back[1] < inn[9]! && back.every((v, i) => !i || v! < back[i - 1]!), `from ${inn[9]} the turns back left it at ${back.join(' ')}`);
    await turns(page, rep(12, 5));
    await settle(page);
    say((await hash(page)).endsWith('/board'), `turned all the way back it went to ${await hash(page)}`);
    return `the first turn back took the view from ${inn[9]!.toFixed(2)} to ${back[1]!.toFixed(2)}, and the rest put it away`;
  },

  'pass-settles': async (page) => {
    await overStep(page);
    await turns(page, rep(5, -5));
    await settle(page);
    say((await hash(page)).endsWith('/board'), 'a small push let go went in');
    await turns(page, rep(36, -7));
    await page.waitForFunction(() => window.location.hash.endsWith('/step/ferment'));
    const at = Date.now();
    await settle(page);
    say(Date.now() - at < 900, `it took ${Date.now() - at} ms to stand`);
    say((await page.getByTestId('site-stage').count()) === 1 && (await page.locator('.st-leaf, .st-air').count()) === 0, 'something of the passage stayed on the page');
    return 'a small push let go came back to the board, and a long one went on to the step and stood';
  },

  // One notch of a mouse's wheel shows what is next and gives it back. Two go there, also on a page five times slower.
  'pass-notch': async (page) => {
    const slow = await page.context().newCDPSession(page);
    for (const rate of [1, 5]) {
      await slow.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await overStep(page);
      await slow.send('Emulation.setCPUThrottlingRate', { rate });
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(300);
      const p = await come(page);
      say(p !== null && p > 0.1 && p < 0.5, `one notch stands at ${p}`);
      await page.waitForTimeout(900);
      await settle(page);
      say((await hash(page)).endsWith('/board'), `one notch, ${rate} times slower, went to ${await hash(page)}`);
      for (let i = 0; i < 2; i++) {
        await page.mouse.wheel(0, -100);
        await page.waitForTimeout(250);
      }
      await page.waitForFunction(() => window.location.hash.endsWith('/step/ferment'));
      await settle(page);
    }
    await slow.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    return 'one notch shows the step and gives it back, and two open it, at the page\'s own speed and five times slower';
  },

  'pass-interrupts': async (page) => {
    await overStep(page);
    await page.locator(FERMENT).click();
    await page.waitForFunction(() => Number(document.querySelector<HTMLElement>('[data-passing]')?.dataset.p) > 0.2);
    await page.keyboard.press('Escape');
    const p = await come(page);
    await settle(page);
    say((await hash(page)).endsWith('/board'), `Escape in the middle ended at ${await hash(page)}`);
    say(p === null || p < 0.95, `the way back began at ${p}`);
    // Twenty changes of mind, each before the last has ended.
    for (let i = 0; i < 20; i++) {
      if (i % 2) await page.keyboard.press('Escape');
      else await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid=board-step][data-step=ferment]')?.click());
      await page.waitForTimeout(40 + (i % 5) * 25);
    }
    await settle(page);
    const where = await hash(page);
    say((await page.getByTestId('site-stage').count()) === 1 && (await page.locator('.st-root').count()) === 1, `${await page.locator('.st-root').count()} views stand at ${where}`);
    const left = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.st-view, .st-root [data-twin]')].filter((e) => e.style.transform || e.style.opacity || e.style.clipPath || e.style.visibility).length);
    say(left === 0, `${left} things kept a style of the passage`);
    return `Escape in the middle turned it round, and twenty changes of mind left one clean view at ${where}`;
  },

  'pass-goes-on': async (page) => {
    await built(page, 'corn');
    await overStep(page);
    const trail = new Set<string>();
    // A hand that goes on evenly for five seconds.
    for (let i = 0; i < 300; i++) {
      await page.mouse.wheel(0, -4 - (i % 3));
      await page.waitForTimeout(12);
      trail.add(await hash(page));
      if (/\/model/.test(await hash(page))) break;
    }
    say([...trail].some((h) => h.includes('/step/')) && [...trail].some((h) => h.includes('/model')), `an even hand went through ${[...trail].join(' ')}`);
    return `an even hand went on by itself through ${[...trail].join(', ')}`;
  },

  'pass-keys': async (page) => {
    await open(page, '/site/jewell/board');
    await page.locator(FERMENT).focus();
    await watch(page, `() => Number(document.querySelector('[data-passing]')?.dataset.p ?? NaN)`);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.location.hash.endsWith('/step/ferment'));
    await settle(page);
    const { all } = await seen<number | null>(page);
    const p = all.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
    say(p.length > 5 && p.every((v, i) => !i || v >= p[i - 1]), `a key showed ${p.join(' ')}`);
    say(await page.evaluate(() => !!document.activeElement?.closest('[data-testid=site-stage]')), 'the keyboard was left behind');
    return `Enter shows the same way in over ${p.length} frames, and the keyboard goes along`;
  },

  'pass-reduced': async (page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await overStep(page);
    await watch(page, `() => [...document.querySelectorAll('.st-view')].some((e) => /scale|translate/.test(e.style.transform)) || !!document.querySelector('.st-leaf')`);
    // A hand pushes until the view opens. On a busy machine a stall between two turns reads as a hand let go.
    for (let i = 0; i < 12 && !(await hash(page)).endsWith('/step/ferment'); i++) await turns(page, rep(12, -7));
    await page.waitForFunction(() => window.location.hash.endsWith('/step/ferment'));
    await settle(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.location.hash.endsWith('/board'));
    const { all } = await seen<boolean>(page);
    say(!all.includes(true), 'a view travelled with less motion asked for');
    return `with less motion asked for the same push and key change the view, and nothing travelled in ${all.length} frames`;
  },

  'twins-stay': async (page) => {
    await open(page, '/site/jewell/board');
    await page.locator(FERMENT).waitFor();
    const from = await page.locator(`${FERMENT} [data-twin="sign:ferment"]`).boundingBox();
    await watch(page, `() => { const e = document.querySelector('[data-flies="sign:ferment"]'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width]; }`);
    await page.locator(FERMENT).click();
    await page.waitForFunction(() => window.location.hash.endsWith('/step/ferment'));
    await settle(page);
    const { all, gaps } = await seen<[number, number, number] | null>(page);
    const way = all.filter((v): v is [number, number, number] => !!v);
    const to = await page.locator('[data-testid=step-view] [data-twin="sign:ferment"]').first().boundingBox();
    say(way.length > 5, `the sign was seen in ${way.length} frames`);
    say(Math.hypot(way[0][0] - from!.x, way[0][1] - from!.y) < 30, `it left from ${way[0].join()} where it stood at ${from!.x},${from!.y}`);
    const last = way[way.length - 1];
    say(Math.hypot(last[0] - to!.x, last[1] - to!.y) < 6, `it came to ${last.join()} where it stands at ${to!.x},${to!.y}`);
    const jump = Math.max(...way.slice(1).map((v, i) => Math.hypot(v[0] - way[i][0], v[1] - way[i][1])));
    const p95 = gaps[Math.floor(gaps.length * 0.95)];
    return `the sign of the step went from its block to its page in ${way.length} frames, at most ${jump.toFixed(0)} px in one; frames ${p95.toFixed(0)} ms at the 95th percentile`;
  },

  'no-blank': async (page) => {
    await built(page, 'corn');
    // The unit's record takes its time, and the view has the unit's own numbers from its first frame.
    await page.route('**/preview/scales**', async (r) => {
      await new Promise((ok) => setTimeout(ok, 1500));
      await r.continue();
    });
    await open(page, '/site/jewell/model/unit/T501');
    const first = page.getByTestId('unit-first');
    await first.waitFor();
    say((await first.locator('dd').count()) > 2, 'the first frame says nothing of the unit');
    await page.getByTestId('unit-glass').waitFor();
    // A hand that stays on a unit has its record read before it goes in.
    let asked = 0;
    await page.unroute('**/preview/scales**');
    page.on('request', (r) => (asked += Number(/preview\/scales/.test(r.url()))));
    await page.goto('about:blank');
    await open(page, '/site/jewell/model?job=ferment');
    await page.getByTestId('sheet-unit').first().waitFor();
    await settle(page);
    const box = (await page.getByTestId('sheet-unit').first().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(700);
    say(asked === 1, `${asked} records were asked for under a resting hand`);
    return 'a unit opens on its own numbers while its drawing is read, and a hand that rests on one has its record read ahead';
  },

  'process-to-layout': async (page) => {
    await built(page, 'corn');
    await open(page, '/site/jewell/model');
    await page.getByTestId('model-sheet').waitFor();
    await settle(page);
    await watch(page, `() => !!document.querySelector('canvas[data-carry]')`);
    await page.locator('[data-testid=site-lens][data-lens=layout]').click();
    await page.waitForFunction(() => window.location.hash.includes('lens=layout'));
    await settle(page);
    const { all, gaps } = await seen<boolean>(page);
    const n = all.filter(Boolean).length;
    say(n > 5, `the units were on their way for ${n} frames`);
    say((await page.locator('canvas[data-carry]').count()) === 0, 'the way over stayed on the page');
    await page.locator('[data-testid=site-lens][data-lens=process]').click();
    await settle(page);
    await page.getByTestId('model-sheet').waitFor();
    return `the units go from the flowsheet to their ground over ${n} frames, ${gaps[Math.floor(gaps.length * 0.95)].toFixed(0)} ms at the 95th percentile, and back`;
  },

  'drag-coasts': async (page) => {
    await open(page, '/');
    const cam = async () => (await page.getByTestId('atlas-map').getAttribute('data-cam'))!.split(',').map(Number);
    await page.mouse.move(640, 420);
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(40);
    }
    await page.waitForTimeout(300);
    const fling = async () => {
      await page.mouse.move(800, 420);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) {
        await page.mouse.move(800 - i * 14, 420);
        await page.waitForTimeout(12);
      }
      await page.mouse.up();
    };
    await fling();
    const a = await cam();
    await page.waitForTimeout(250);
    const b = await cam();
    say((b[0] - a[0]) * a[2] > 20, `a drag let go in motion went on for ${((b[0] - a[0]) * a[2]).toFixed(0)} px`);
    await fling();
    await page.mouse.down();
    const c = await cam();
    await page.waitForTimeout(200);
    const d = await cam();
    await page.mouse.up();
    say(Math.abs((d[0] - c[0]) * c[2]) < 0.5, `a press left it moving by ${((d[0] - c[0]) * c[2]).toFixed(1)} px`);
    return `a drag let go in motion went on for ${((b[0] - a[0]) * a[2]).toFixed(0)} px in a quarter of a second, and a press stopped it`;
  },

  'soft-ends': async (page) => {
    await open(page, '/');
    const cam = () => page.getByTestId('atlas-map').getAttribute('data-cam');
    const mark = () => middle(page, '[data-testid=map-point][data-id=jewell] svg');
    await page.mouse.move(640, 420);
    for (let i = 0; i < 30; i++) {
      await page.mouse.wheel(0, 40);
      await page.waitForTimeout(12);
    }
    await page.waitForTimeout(900);
    const [k, at] = [await cam(), await mark()];
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel(0, 40);
      await page.waitForTimeout(16);
    }
    const past = await mark();
    say(Math.hypot(past.x - at.x, past.y - at.y) > 2, 'a push past the whole map showed nothing');
    say((await cam()) === k, 'the camera went past its end');
    await page.waitForTimeout(900);
    const back = await mark();
    say(Math.hypot(back.x - at.x, back.y - at.y) < 0.6, `the map came back ${Math.hypot(back.x - at.x, back.y - at.y).toFixed(1)} px off`);
    return `past its widest the map gave by ${Math.hypot(past.x - at.x, past.y - at.y).toFixed(0)} px at Jewell’s mark and came back to its place`;
  },

  'stops-fly': async (page) => {
    await built(page, 'corn');
    await open(page, '/site/jewell/model/unit/T501');
    await page.getByTestId('unit-glass').waitFor();
    await settle(page);
    await watch(page, `() => document.querySelector('[data-testid=unit-glass]').dataset.cam`);
    await page.getByTestId('unit-stop').nth(1).click();
    await page.waitForTimeout(1300);
    const { all } = await seen<string>(page);
    const spans = [...new Set(all)].map((c) => Number(c.split(',')[2]));
    say(spans.length > 10, `the camera stood in ${spans.length} places on its way`);
    say(spans.every((s, i) => !i || s <= spans[i - 1] + 1e-9), 'the camera went out on its way in');
    return `from the shell to its trays the camera flew through ${spans.length} frames, closer in each`;
  },

  'tune-sheet': async (page) => {
    await page.goto('/?tune#/');
    await page.getByTestId('tune').waitFor();
    const travel = page.locator('[data-tune=travel]');
    await travel.fill('4');
    say((await page.evaluate(() => JSON.parse(localStorage.getItem('of-motion')!).travel)) === 4, 'a value was not kept');
    await page.getByRole('button', { name: 'As shipped' }).click();
    say((await travel.inputValue()) === '2.6' && (await page.evaluate(() => localStorage.getItem('of-motion'))) === null, 'the shipped values did not come back');
    await page.goto('about:blank');
    await page.goto('/#/');
    await page.getByTestId('atlas-map').waitFor();
    say((await page.getByTestId('tune').count()) === 0, 'the sheet shows unasked');
    return 'the sheet keeps a value in this browser, gives the shipped ones back, and shows only when asked for';
  },
};
