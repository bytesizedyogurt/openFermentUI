// The way from the map into a plant and back: the card, the board, one step, the general model, its layout and its units.
// What a case says of a site is read from the directory the page itself reads (src/atlas/sites/sites.json).
import type { Page } from 'playwright';
import directory from '../../src/atlas/sites/sites.json' with { type: 'json' };

type Step = { id: string; label: string; role: string; facts: string[]; asks?: number[] };
type Quantity = { value: number | number[]; unit: string; asWritten: string; kind: string; counts: string };
type Site = { id: string; name: string; position: { latitude: number; longitude: number }; pathway: Step[]; open: string[]; facts: { key: string; quantity?: Quantity | Quantity[] | null; quantities?: Quantity[] }[] };
const SITES = directory.sites as unknown as Site[];
const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
const hash = (page: Page) => page.evaluate(() => window.location.hash.replace(/^#/, '') || '/');
const map = (page: Page) => page.getByTestId('atlas-map');
const camera = async (page: Page) => (await map(page).getAttribute('data-cam'))!.split(',').map(Number);
/** No view is on its way in or out, and nothing in the one that stands is moving. */
const settle = async (page: Page) => {
  await page.waitForTimeout(50);
  await page.waitForFunction(() => !document.querySelector('[data-passing]') && document.getAnimations().every((a) => a.playState !== 'running' || !(a.effect as KeyframeEffect | null)?.target?.closest('.st-root')));
};
const middle = async (page: Page, selector: string) => {
  const r = (await page.locator(selector).first().boundingBox())!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const marker = (id: string) => `[data-testid=map-point][data-id="${id}"]`;
/** The ground across the free map, in km. */
const across = (page: Page) =>
  map(page).evaluate((el) => {
    const [, y, k] = el.dataset.cam!.split(',').map(Number);
    const free = Number(el.dataset.free!.split(',')[2]);
    return (2 * Math.PI * 6378.137 * Math.cos(Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI))) * free) / k;
  });
async function open(page: Page, at = '/') {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${at}`);
  await map(page).waitFor();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.ground === 'in');
  if (/\/(board|step|model)/.test(at)) await page.getByTestId('site-stage').waitFor();
}
/** Wheel at a place until the address changes, a notch at a time. How many notches it took. */
async function push(page: Page, at: { x: number; y: number }, dy: number, most = 40): Promise<number> {
  const was = await hash(page);
  await page.mouse.move(at.x, at.y);
  for (let i = 1; i <= most; i++) {
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(60);
    if ((await hash(page)) !== was) {
      await settle(page);
      return i;
    }
  }
  throw new Error(`${most} notches ${dy < 0 ? 'in' : 'out'} left the page at ${was}`);
}
/** In on a plant from the whole map until its board opens, the hand staying on its mark. */
async function descend(page: Page, id: string, until: () => Promise<boolean>): Promise<number> {
  for (let i = 0; i < 60; i++) {
    if (await until()) return i;
    const p = await middle(page, `${marker(id)} svg`);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(45);
  }
  throw new Error(`60 notches in on ${id} were not enough`);
}
/** The models, each asked for until it is built, so a case that reads one meets it ready. */
async function built(page: Page, ...plants: string[]) {
  for (const plant of plants) {
    for (const end = Date.now() + 100_000; ; await page.waitForTimeout(1000)) {
      const p = await page.evaluate(async (n) => (await fetch(`/api/library/${n}/preview`)).json() as Promise<{ status: string; words: string }>, plant);
      if (p.status === 'ready') break;
      say(p.status === 'building' && Date.now() < end, `${plant}: ${p.status}, ${p.words}`);
    }
  }
}
const PLANT: Record<string, string> = { jewell: 'corn', 'costa-pinto': 'cornstover', panipat: 'cornstover', sarina: 'sugarcane' };
const BAND = 'A general model that describes no facility.';
const focused = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    return e ? `${e.dataset.testid ?? e.tagName.toLowerCase()}${e.dataset.step ? `:${e.dataset.step}` : ''}` : '';
  });

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'site-card': async (page) => {
    // Studies crowd every side of the first plant, as they do once a person has kept a few there.
    const { latitude, longitude } = SITES.find((s) => s.id === 'jewell')!.position;
    const round = [[1.5, 0], [-1.5, 0], [0, 3], [0, -3], [2, 3], [-2, 3]].map(([n, e], i) => ({ projectId: `near-${i}`, projectName: `Near ${i}`, recordId: `near-${i}`, name: `Near ${i}`, latitude: latitude + n, longitude: longitude + e, standing: 'assumed', reference: null, at: '2026-12-27T00:00:00Z' }));
    await page.route('**/api/places', (r) => r.fulfill({ json: round }));
    await open(page);
    await page.locator('[data-testid=map-point][data-family=study]').first().waitFor();
    const seen: string[] = [];
    for (const s of SITES) {
      await page.getByTestId('show-all').click();
      await page.waitForTimeout(750);
      const card = page.getByTestId('site-card');
      await descend(page, s.id, async () => (await card.count()) > 0);
      const opens = await across(page);
      say(opens <= 2500, `${s.name}: the card opened at ${opens.toFixed(0)} km across`);
      say((await card.count()) === 1 && (await card.getAttribute('data-site')) === s.id, `${s.name}: the card is of ${await card.first().getAttribute('data-site')}`);
      say(await card.isVisible(), `${s.name}: the card is open and out of sight`);
      const figure = card.getByTestId('card-figure');
      const written = await figure.getAttribute('data-written');
      say(JSON.stringify(s.facts).includes(JSON.stringify(written).slice(1, -1)), `${s.name}: ${written} is no figure of the directory`);
      if (s.id === 'panipat') say(/permit/i.test(await figure.innerText()), 'Panipat’s figure does not say that it is a permit');
      const p = await middle(page, `${marker(s.id)} svg`);
      let last = opens;
      for (let i = 0; i < 6 && (await card.count()); i++) {
        last = await across(page);
        await page.mouse.move(p.x, p.y);
        await page.mouse.wheel(0, 60);
        await page.waitForTimeout(60);
      }
      const closes = await across(page);
      say(!(await card.count()) && closes > 3500 && last < 3600, `${s.name}: the card left between ${last.toFixed(0)} and ${closes.toFixed(0)} km`);
      seen.push(`${s.name} ${opens.toFixed(0)}/${closes.toFixed(0)}`);
    }
    return `opened and closed, in km across the free map: ${seen.join(', ')}`;
  },

  'site-opens': async (page) => {
    await open(page);
    const n = await descend(page, 'jewell', async () => (await across(page)) < 700);
    await page.evaluate(() => {
      const w = window as unknown as { __gaps: number[]; __on: boolean };
      [w.__gaps, w.__on] = [[], true];
      let was = performance.now();
      const step = (t: number) => {
        w.__gaps.push(t - was);
        was = t;
        if (w.__on) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const p = await middle(page, `${marker('jewell')} svg`);
    let km = 0;
    await page.mouse.move(p.x, p.y);
    // One stream of the wheel, with no rest in it.
    for (let i = 0; i < 24 && !(await hash(page)).endsWith('/board'); i++) {
      km = await across(page);
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(30);
    }
    await page.getByTestId('lane-published').waitFor();
    await settle(page);
    const gaps = await page.evaluate(() => {
      const w = window as unknown as { __gaps: number[]; __on: boolean };
      w.__on = false;
      return w.__gaps.slice(2).sort((a, b) => a - b);
    });
    say((await hash(page)) === '/site/jewell/board', `the stream ended at ${await hash(page)}`);
    say(km < 200, `the board opened from ${km.toFixed(0)} km across`);
    say((await page.getByTestId('board-step').count()) === SITES[0].pathway.length, 'the board leaves a step out');
    const p95 = gaps[Math.floor(gaps.length * 0.95)];
    say(p95 < 60, `one frame in twenty took longer than ${p95.toFixed(0)} ms`);
    return `${n} notches to 700 km across, then one stream opened the board; frames ${gaps[gaps.length >> 1].toFixed(0)} ms at the median, ${p95.toFixed(0)} at the 95th percentile, ${gaps[gaps.length - 1].toFixed(0)} at most`;
  },

  'site-one-push': async (page) => {
    await open(page, '/site/jewell/board');
    await built(page, 'corn');
    /** A flick on a trackpad: a quick rise, then a long decline by itself. */
    const flick = async (x: number, y: number, dir: number) => {
      const seen: string[] = [];
      await page.mouse.move(x, y);
      for (const v of [6, 18, 42, 78, 104, 118, 112, ...Array.from({ length: 36 }, (_, i) => 104 * 0.89 ** i)]) {
        await page.mouse.wheel(0, v * dir);
        await page.waitForTimeout(12);
        const now = await page.evaluate(() => window.location.hash);
        if (seen[seen.length - 1] !== now) seen.push(now);
      }
      await settle(page);
      await page.waitForTimeout(260);
      return seen;
    };
    const step = await middle(page, '[data-testid=board-step][data-step=ferment]');
    const ways: [string, { x: number; y: number }, number, RegExp][] = [
      ['board to step', step, -1, /\/step\/ferment$/],
      ['step to model', { x: 900, y: 640 }, -1, /\/model\?job=ferment$/],
      ['model to step', { x: 640, y: 520 }, 1, /\/step\/ferment$/],
      ['step to board', { x: 200, y: 640 }, 1, /\/board$/],
      ['board to map', { x: 640, y: 420 }, 1, /^(#\/|#\/site\/jewell)$/],
    ];
    for (const [name, at, dir, ends] of ways) {
      const seen = await flick(at.x, at.y, dir);
      say(seen.length <= 2, `${name}: one flick went through ${seen.join(' ')}`);
      if (!ends.test(seen[seen.length - 1])) {
        // A flick that spent itself short of the end leaves the view where it was, and a second goes on.
        const more = await flick(at.x, at.y, dir);
        say(more.length <= 2 && ends.test(more[more.length - 1]), `${name}: two flicks ended at ${more.join(' ')}`);
      }
    }
    return `a hard flick with its run-out crossed one level at each of ${ways.length} edges`;
  },

  'site-rest': async (page) => {
    await open(page);
    await descend(page, 'jewell', async () => (await hash(page)).endsWith('/board'));
    const views: string[] = [];
    const watch = async (name: string) => {
      const from = await hash(page);
      const p = { x: 640, y: 420 };
      await page.mouse.move(p.x, p.y);
      for (let i = 0; i < 20; i++) {
        await page.mouse.wheel(0, i % 2 ? 4 : -4);
        await page.waitForTimeout(100);
        const now = await hash(page);
        say(now === from, `${name}: a hand at rest went from ${from} to ${now}`);
      }
      views.push(name);
    };
    await watch('board');
    await push(page, { x: 640, y: 640 }, 100);
    await watch('map beside the board');
    await page.goto('/#/site/jewell/step/ferment');
    await page.getByTestId('step-view').waitFor();
    await watch('step');
    return `2 s of a hand at rest changed no view: ${views.join(', ')}`;
  },

  'site-anchor': async (page) => {
    await open(page);
    await descend(page, 'jewell', async () => (await hash(page)).endsWith('/board'));
    const from = await camera(page);
    const at = await middle(page, `${marker('jewell')} svg`);
    for (let i = 0; i < 10; i++) {
      // The board gives the map back as it stood; a push goes in again, and the map moves under it by what the hand gave.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !window.location.hash.includes('board'));
      const back = await camera(page);
      if (i === 0) say(back.every((v, j) => v === from[j]), `the map stood at ${from.join()} and came back at ${back.join()}`);
      const before = await camera(page);
      await page.getByTestId('map-closer').click();
      await page.getByTestId('lane-published').waitFor();
      const now = await camera(page);
      const off = Math.hypot((now[0] - before[0]) * now[2], (now[1] - before[1]) * now[2]);
      say(off < 0.5, `cycle ${i + 1} moved the map ${off.toFixed(2)} px`);
      await settle(page);
    }
    const to = await camera(page);
    const off = Math.hypot((to[0] - from[0]) * to[2], (to[1] - from[1]) * to[2]);
    say(off < 0.5 && Math.abs(to[2] / from[2] - 1) < 1e-9, `ten times in and out left the map ${off.toFixed(2)} px off`);
    say(Math.hypot(at.x - (await middle(page, `${marker('jewell')} svg`)).x) < 0.5, 'the mark moved');
    return `ten times in and out left the map ${off.toExponential(1)} px off`;
  },

  'site-glass': async (page) => {
    await open(page);
    await built(page, 'corn');
    await descend(page, 'jewell', async () => (await across(page)) < 170);
    const reader = await page.context().newPage();
    await reader.goto('about:blank');
    /** The share of the glass that holds ink: places whose neighbour differs. */
    const ink = (frames: string[]) =>
      reader.evaluate(async (list) => {
        const out: number[] = [];
        for (const f of list) {
          const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${f}`)).blob());
          const c = new OffscreenCanvas(bitmap.width, bitmap.height);
          const g = c.getContext('2d')!;
          g.drawImage(bitmap, 0, 0);
          const top = Math.round(bitmap.height * 0.08);
          const { data, width, height } = g.getImageData(0, top, bitmap.width, bitmap.height - top);
          let n = 0;
          for (let y = 0; y < height - 2; y += 2) for (let x = 0; x < width - 2; x += 2) {
            const i = (y * width + x) * 4;
            if (Math.abs(data[i] - data[i + 8]) + Math.abs(data[i + 1] - data[i + 9]) + Math.abs(data[i] - data[i + 8 * width]) > 24) n += 1;
          }
          out.push(n / ((width * height) / 4));
        }
        return out;
      }, frames);
    const cdp = await page.context().newCDPSession(page);
    const took: string[] = [];
    let frames: string[] = [];
    cdp.on('Page.screencastFrame', (e: { data: string; sessionId: number }) => {
      frames.push(e.data);
      void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => undefined);
    });
    const passage = async (name: string, go: () => Promise<void>) => {
      frames = [];
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
      await page.waitForTimeout(60);
      await go();
      await settle(page);
      await page.waitForTimeout(180);
      await cdp.send('Page.stopScreencast');
      const list = await ink(frames);
      const least = Math.min(list[0], list[list.length - 1]);
      const low = Math.min(...list);
      say(list.length > 3, `${name}: only ${list.length} frames were seen`);
      say(low >= 0.6 * least, `${name}: the ink fell to ${((100 * low) / least).toFixed(0)} % of the emptier view (${list.map((v) => (100 * v).toFixed(1)).join(' ')})`);
      took.push(`${name} ${((100 * low) / least).toFixed(0)} % over ${list.length} frames`);
    };
    await passage('map to board', () => page.getByTestId('map-closer').click());
    await passage('board to step', () => page.locator('[data-testid=board-step][data-step=ferment]').click());
    await passage('step to model', async () => {
      await page.getByTestId('site-closer').click();
      await page.getByTestId('model-sheet').waitFor();
    });
    await passage('model to step', () => page.keyboard.press('Escape'));
    await passage('step to board', () => page.keyboard.press('Escape'));
    await passage('board to map', () => page.keyboard.press('Escape'));
    await reader.close();
    return took.join(', ');
  },

  'site-step': async (page) => {
    let steps = 0;
    let figures = 0;
    const held = (s: Site) => JSON.stringify(s.facts);
    for (const s of SITES) {
      await open(page, `/site/${s.id}/board`);
      for (const f of await page.getByTestId('figure').all()) {
        const [written, words] = [(await f.getAttribute('data-written'))!, await f.locator('b').innerText()];
        say(held(s).includes(JSON.stringify(written).slice(1, -1)), `${s.name}: ${written} is no figure of the directory`);
        // A cell of a table is a bare number, which stands with the unit its heading gives.
        say(words === written || /^[\d.,\s]+(\(|$)/.test(written), `${s.name}: the board says ${words} where the source writes ${written}`);
        figures += 1;
      }
      await page.getByTestId('board-step').first().click();
      for (const p of s.pathway) {
        await page.locator('[data-testid=rail-step]', { hasText: p.label }).first().click();
        await page.locator(`[data-testid=step-view][data-step="${p.id}"]`).waitFor();
        await settle(page);
        const shown = await page.getByTestId('step-fact').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.fact));
        say(shown.join() === p.facts.join(), `${s.name}, ${p.label}: it rests on ${p.facts.join()} and shows ${shown.join()}`);
        for (const w of await page.getByTestId('as-written').all()) {
          const written = (await w.getAttribute('data-written'))!;
          say(held(s).includes(JSON.stringify(written).slice(1, -1)) && (await w.innerText()).includes(written), `${s.name}, ${p.label}: ${written}`);
          figures += 1;
        }
        steps += 1;
      }
    }
    const all = SITES.reduce((n, s) => n + s.pathway.length, 0);
    say(steps === all, `${steps} of ${all} steps opened`);
    return `${steps} steps open with every fact they rest on, and ${figures} figures stand as their sources write them`;
  },

  'site-pins': async (page) => {
    let n = 0;
    for (const s of SITES) {
      await open(page, `/site/${s.id}/board`);
      const reached = new Set<number>();
      if (await page.getByTestId('board-asks').count()) {
        await page.getByTestId('board-asks').click();
        for (const a of await page.getByTestId('board-questions').locator('[data-ask]').all()) {
          const i = Number(await a.getAttribute('data-ask'));
          say((await a.innerText()).trim() === s.open[i], `${s.name}: question ${i} reads otherwise`);
          reached.add(i);
        }
        await page.getByTestId('board-asks').click();
      }
      for (const p of s.pathway.filter((x) => x.asks?.length)) {
        say(await page.locator(`[data-testid=board-step][data-step="${p.id}"] [data-testid=block-asks]`).isVisible(), `${s.name}, ${p.label}: no pin`);
        await page.locator(`[data-testid=board-step][data-step="${p.id}"]`).click();
        await page.locator(`[data-testid=step-view][data-step="${p.id}"]`).waitFor();
        for (const a of await page.getByTestId('step-asks').locator('[data-ask]').all()) {
          const i = Number(await a.getAttribute('data-ask'));
          say((await a.innerText()).trim() === s.open[i], `${s.name}: question ${i} reads otherwise`);
          reached.add(i);
        }
        await page.goBack();
        await page.getByTestId('lane-published').waitFor();
      }
      say(reached.size === s.open.length, `${s.name}: ${reached.size} of ${s.open.length} questions reached`);
      n += reached.size;
    }
    return `${n} open questions, each one press from the board`;
  },

  'site-model-wait': async (page) => {
    let answers = 0;
    let ready = false;
    await page.route('**/api/library/corn/preview', async (r) => {
      answers += 1;
      if (ready) return r.continue();
      await r.fulfill({ json: { plant: 'corn', configuration: null, status: 'building', words: 'The simulator is building this model.', package: 'biorefineries 2.35.1', simulator: 'BioSTEAM 2.54.0', changes: [], builtAt: null, forSeconds: 7, mayTakeSeconds: 60, sheet: null, jobs: {}, sizes: [] } });
    });
    await open(page, '/site/jewell/board');
    const wait = page.locator('[data-testid=model-wait][data-status=building]');
    await wait.waitFor();
    const first = await wait.innerText();
    say(/\b[7-9] s so far/.test(first), `the wait reads ${first}`);
    await page.locator('[data-testid=board-step][data-step=ferment]').click();
    await page.getByTestId('step-fact').first().waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction((was) => (document.querySelector('[data-testid=model-wait]')?.textContent ?? was) !== was, first);
    await page.locator('[data-testid=site-lens][data-lens=process]').click();
    await page.getByTestId('model-stage').getByTestId('model-wait').waitFor();
    say((await page.getByTestId('model-band').innerText()).includes(BAND), 'the band is missing while the model is on its way');
    ready = true;
    await built(page, 'corn');
    await page.getByTestId('model-sheet').waitFor({ timeout: 20_000 });
    return `the wait counts its seconds, the steps open beside it, and the drawing came by itself after ${answers} asks`;
  },

  'site-model': async (page) => {
    await open(page);
    await built(page, ...new Set(Object.values(PLANT)));
    const seen: string[] = [];
    for (const s of SITES) {
      await open(page, `/site/${s.id}/board`);
      await page.getByTestId('model-cell').first().waitFor();
      say(/facility/.test(await page.getByTestId('lane-model').innerText()), `${s.name}: the lane does not say what it is`);
      // Every published step but those beside the line stands over what the model has for it, or over words that it has none.
      const main = s.pathway.filter((p) => p.role !== 'aside').length;
      const under = (await page.getByTestId('model-cell').count()) + (await page.getByTestId('model-none').count());
      say(under === main, `${s.name}: ${under} places under ${main} steps`);
      await page.locator('[data-testid=site-lens][data-lens=process]').click();
      await page.getByTestId('model-sheet').waitFor();
      say((await page.getByTestId('model-stage').getAttribute('data-plant')) === PLANT[s.id], `${s.name}: another plant`);
      say(await page.getByTestId('model-fit').isVisible(), `${s.name}: no fit badge`);
      say((await page.getByTestId('model-band').innerText()).includes(BAND), `${s.name}: no band`);
      for (const gone of ['ask', 'pin', 'scenario', 'trace', 'probe']) say(!(await page.locator('.st-root').getByRole('button', { name: new RegExp(`^${gone}`, 'i') }).count()), `${s.name}: the page offers ${gone} outside a project`);
      for (const r of ['temperature', 'flow', 'duty', 'cost', 'process']) await page.locator(`[data-testid=model-reads][data-reads=${r}]`).click();
      const area = page.getByTestId('sheet-area').first();
      const id = await area.getAttribute('data-area');
      await area.locator('.of-area-open').click();
      await page.locator(`[data-testid=model-sheet][data-scope="${id}"]`).waitFor();
      const units = await page.getByTestId('sheet-unit').count();
      say(units > 0, `${s.name}: ${id} opened empty`);
      await page.getByTestId('sheet-unit').first().click();
      const unit = await page.getByTestId('unit-card').getAttribute('data-unit');
      await page.getByTestId('unit-open').click();
      await page.getByTestId('unit-view').waitFor();
      say((await hash(page)) === `/site/${s.id}/model/unit/${unit}`, `${s.name}: the unit stands at ${await hash(page)}`);
      seen.push(`${s.name}: ${id} with ${units} units, down to ${unit}`);
      if (s.id !== 'jewell') continue;
      // The chip and the list of stops open one and the same view of the trays.
      // Stops that share a drawing are flown between, so each is read once the camera stands.
      const cam = async () => {
        const read = () => page.getByTestId('unit-glass').getAttribute('data-cam');
        for (let was = await read(), same = 0; ; ) {
          await page.waitForTimeout(60);
          const now = await read();
          same = now === was ? same + 1 : 0;
          if (same === 3) return now;
          was = now;
        }
      };
      await open(page, '/site/jewell/model/unit/T501');
      await page.reload();
      await page.getByTestId('unit-glass').waitFor();
      await settle(page);
      await page.getByTestId('site-closer').click();
      const chip = await cam();
      await page.getByTestId('unit-stop').nth(0).click();
      await page.getByTestId('unit-stop').nth(1).click();
      say(chip === (await cam()), `the trays open at ${chip} by the chip and at ${await cam()} by the list`);
    }
    return seen.join('; ');
  },

  'site-layout': async (page) => {
    await open(page);
    await built(page, 'corn', 'cornstover');
    let [round, hatched, lying] = [0, 0, 0];
    for (const s of ['jewell', 'panipat']) {
      const sizes = await page.evaluate(async (n) => ((await (await fetch(`/api/library/${n}/preview`)).json()) as { sizes: { unitId: string; diameter: { metres: number } | null; length: { metres: number } | null; lying: boolean | null }[] }).sizes, PLANT[s]);
      await open(page, `/site/${s}/model?lens=layout`);
      await page.getByTestId('layout-note').waitFor();
      await settle(page);
      say((await page.getByTestId('layout-note').innerText()) === 'Arranged by openFerment so sizes can be read. No plot plan of this plant is published.', 'the note reads otherwise');
      const drawn = () => page.getByTestId('token').evaluateAll((l) => l.map((e) => {
        const shape = e.querySelector('circle, rect')!;
        const n = (k: string) => Number(shape.getAttribute(k));
        return { id: (e as HTMLElement).dataset.unit!, as: (e as HTMLElement).dataset.as!, w: shape.tagName === 'circle' ? 2 * n('r') : n('width'), h: shape.tagName === 'circle' ? 2 * n('r') : n('height'), says: e.querySelector('title')!.textContent! };
      }));
      const glass = (await page.getByTestId('layout').boundingBox())!;
      for (let zoom = 0; zoom < 3; zoom++) {
        const k = Number(await page.getByTestId('layout').getAttribute('data-k'));
        const bar = page.getByTestId('layout-bar');
        const [metres, px] = [Number(await bar.getAttribute('data-metres')), (await bar.locator('b').boundingBox())!.width];
        say(Math.abs(px - metres * k) < 1.5, `the scale bar draws ${metres} m as ${px} px at ${k} px a metre`);
        for (const t of await drawn()) {
          const size = sizes.find((z) => z.unitId === t.id);
          if (t.as === 'unsized') {
            say(!size?.diameter && /unstated/.test(t.says), `${t.id} has a size and is drawn without one`);
            hatched += 1;
            continue;
          }
          say(!!size?.diameter, `${t.id} is drawn to a size its record does not state`);
          say(Math.abs(t.h - size!.diameter!.metres * k) <= 1, `${t.id}: ${size!.diameter!.metres} m is drawn as ${(t.h / k).toFixed(2)} m`);
          if (t.as === 'circle') round += 1;
          else {
            say(Math.abs(t.w - size!.length!.metres * k) <= 1, `${t.id}: its length is drawn as ${(t.w / k).toFixed(2)} m`);
            lying += 1;
          }
        }
        await page.mouse.move(glass.x + glass.width / 2, glass.y + glass.height / 2);
        for (let i = 0; i < 2; i++) {
          await page.mouse.wheel(0, -100);
          await page.waitForTimeout(80);
        }
      }
      say(!/\b(m²|m2|acre|hectare)\b/.test(await page.getByTestId('layout').innerText()), 'the layout gives an area of ground');
    }
    return `at three scales of two plants ${round} circles and ${lying} lying vessels stand at their recorded size, and ${hatched} tokens say that theirs is unstated`;
  },

  'site-apart': async (page) => {
    await open(page);
    await built(page, 'corn');
    const written = SITES[0].facts.flatMap((f) => [...JSON.stringify(f).matchAll(/"asWritten":\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]));
    let looked = 0;
    for (const at of ['board', 'step/grain', 'step/ethanol', 'model', 'model?lens=layout', 'model?job=ferment']) {
      await open(page, `/site/jewell/${at}`);
      if (at === 'board') await page.getByTestId('model-cell').first().waitFor();
      await settle(page);
      if (at.startsWith('model')) await page.locator('[data-testid=model-sheet], [data-testid=layout]').waitFor();
      const found = await page.evaluate((figures) => {
        const root = document.querySelector('.st-root')!;
        const bad: string[] = [];
        const model = '[data-lane=model], [data-testid=step-model], [data-testid=model-stage]';
        for (const e of root.querySelectorAll('[data-written]')) if (e.closest(model)) bad.push(`${(e as HTMLElement).dataset.written} stands in the model`);
        for (const e of root.querySelectorAll('[data-testid=unit-card], [data-testid=model-cell], [data-testid=sheet-unit], [data-testid=token]')) if (!e.closest(model)) bad.push(`${(e as HTMLElement).dataset.testid} stands outside the model`);
        const modelled = [...root.querySelectorAll(model)].map((e) => (e as HTMLElement).innerText).join('\n');
        for (const f of figures) if (/\d/.test(f) && f.length > 5 && modelled.includes(f)) bad.push(`the model quotes ${f}`);
        // No bar, track or axis reaches over the published lane, and nothing is worked out between the two.
        if (root.querySelector('[data-lane=published] :is(progress, meter, .st-bar, .of-badge-bar)')) bad.push('a bar stands in the published lane');
        if (/\d\s*%|\btimes (?:as|the)\b|\bratio\b/i.test((root.querySelector('[data-lane=published]') as HTMLElement | null)?.innerText ?? '')) bad.push('the published lane works a share out');
        return { bad, n: root.querySelectorAll('*').length };
      }, written);
      say(!found.bad.length, `${at}: ${found.bad.join('; ')}`);
      looked += found.n;
    }
    return `six views at Jewell, ${looked} elements: every published figure stands outside the model and every modelled one inside it`;
  },

  'site-keys': async (page) => {
    await open(page);
    await built(page, 'corn');
    const ring = async (where: string) => {
      const ok = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement | null;
        if (!e || e === document.body) return 'nothing has the keyboard';
        const r = e.getBoundingClientRect();
        if (r.width < 1 || r.bottom < 0 || r.top > window.innerHeight) return `${e.dataset.testid ?? e.tagName} is out of sight`;
        const s = getComputedStyle(e);
        return e.matches('[data-heading]:is(h2)') || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) ? '' : `${e.dataset.testid ?? e.tagName} shows no ring`;
      });
      say(!ok, `${where}: ${ok}`);
    };
    const tabTo = async (what: string, most = 60) => {
      for (let i = 0; i < most; i++) {
        if ((await focused(page)) === what) return ring(what);
        await page.keyboard.press('Tab');
      }
      throw new Error(`${most} presses of Tab did not reach ${what}, and stand on ${await focused(page)}`);
    };
    // From the mark of the plant: Enter opens its panel, whose first button opens the board.
    for (let i = 0; i < 60; i++) {
      if (await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.id === 'jewell')) break;
      await page.keyboard.press('Tab');
    }
    await ring('the mark');
    await page.keyboard.press('Enter');
    await page.getByTestId('site-panel').waitFor();
    await tabTo('open-process');
    await page.keyboard.press('Enter');
    await page.getByTestId('lane-published').waitFor();
    await tabTo('board-step:ferment');
    await page.keyboard.press('Enter');
    await page.locator('[data-testid=step-view][data-step=ferment]').waitFor();
    await page.keyboard.press('ArrowRight');
    await page.locator('[data-testid=step-view][data-step=distil]').or(page.locator('[data-testid=step-view]:not([data-step=ferment])')).first().waitFor();
    await page.keyboard.press('ArrowLeft');
    await page.locator('[data-testid=step-view][data-step=ferment]').waitFor();
    await settle(page);
    await page.keyboard.press('+');
    await page.getByTestId('model-sheet').waitFor();
    await settle(page);
    await tabTo('model-sheet');
    await page.keyboard.press('ArrowRight');
    await page.getByTestId('unit-card').waitFor();
    await ring('the drawing');
    await page.keyboard.press('Enter');
    await page.getByTestId('unit-view').waitFor();
    const trail: string[] = [];
    for (const ends of [/\/model\?job=ferment$/, /\/step\/ferment$/, /\/board$/, /^\/site\/jewell$/, /^\/$/]) {
      await settle(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      // Escape puts a card away before it leaves.
      if (!ends.test(await hash(page))) await page.keyboard.press('Escape');
      await page.waitForFunction((e) => new RegExp(e).test(window.location.hash.replace(/^#/, '') || '/'), ends.source);
      trail.push(await hash(page));
      await ring(trail[trail.length - 1]);
    }
    return `Tab, Enter, + and the arrows went from the mark into a unit, and Escape came back by ${trail.join(', ')}`;
  },

  'site-address': async (page) => {
    await open(page);
    await built(page, 'corn');
    const at: [string, string][] = [
      ['/site/jewell/board', '[data-testid=lane-published]'],
      ['/site/jewell/step/ferment', '[data-testid=step-view][data-step=ferment]'],
      ['/site/jewell/model', '[data-testid=model-sheet][data-scope=whole]'],
      ['/site/jewell/model?lens=layout', '[data-testid=layout]'],
      ['/site/jewell/model/unit/T501', '[data-testid=unit-view][data-unit=T501]'],
    ];
    for (const [a, shows] of at) {
      await open(page, a);
      await page.reload();
      await page.locator(shows).waitFor();
      say((await hash(page)) === a, `${a} reloaded as ${await hash(page)}`);
    }
    // One way in by hand, and Back one level at a time.
    await page.goto('about:blank');
    await open(page);
    await page.locator(marker('jewell')).click();
    await page.getByTestId('open-process').click();
    await page.locator('[data-testid=board-step][data-step=ferment]').click();
    await page.getByTestId('step-model-open').click();
    await page.getByTestId('model-sheet').waitFor();
    const trail: string[] = [];
    for (const ends of ['/site/jewell/step/ferment', '/site/jewell/board', '/site/jewell', '/']) {
      await page.goBack();
      await page.waitForFunction((e) => (window.location.hash.replace(/^#/, '') || '/') === e, ends);
      trail.push(ends);
    }
    await page.goto('/#/site/jewell/step/no-such-step');
    await page.getByTestId('lane-published').waitFor();
    return `five addresses reload to their own view, Back leaves by ${trail.join(', ')}, and a step nobody published opens the board`;
  },

  'site-phone': async (page) => {
    await page.goto('/');
    const phone = await page.context().browser()!.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const p = await phone.newPage();
    p.setDefaultTimeout(8000);
    try {
      await open(p, '/site/jewell/board');
      await built(p, 'corn');
      await p.getByTestId('model-cell').first().waitFor();
      const lanes = await p.getByTestId('board-step').evaluateAll((l) => l.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width })));
      say(lanes.every((r, i) => !i || r.y > lanes[i - 1].y) && lanes.every((r) => r.w > 300), 'the steps do not go down the page');
      let targets = 0;
      for (const at of ['board', 'step/ferment', 'model', 'model?lens=layout', 'model/unit/T501']) {
        await open(p, `/site/jewell/${at}`);
        if (at.startsWith('model')) await p.locator('[data-testid=model-sheet], [data-testid=layout], [data-testid=unit-glass]').first().waitFor();
        await settle(p);
        const small = await p.locator('.st-root button, .st-root .btn').evaluateAll((l) => l.filter((e) => e.getClientRects().length).map((e) => ({ r: e.getBoundingClientRect(), n: (e as HTMLElement).innerText || e.getAttribute('aria-label') })).filter(({ r }) => r.height < 43.5 || r.width < 43.5).map(({ r, n }) => `${n} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`));
        say(!small.length, `${at}: under 44 px: ${small.join(', ')}`);
        targets += await p.locator('.st-root button').count();
        const wide = await p.evaluate(() => document.documentElement.scrollWidth);
        say(wide <= 390, `${at}: the page is ${wide} px wide`);
      }
      // Two fingers apart on a step goes one level in, and together one level out.
      const cdp = await phone.newCDPSession(p);
      const pinch = async (from: number, to: number) => {
        const [x, y] = [195, 560];
        const points = (d: number) => [{ x: x - d, y }, { x: x + d, y }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) });
        for (let i = 1; i <= 14; i++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(from + ((to - from) * i) / 14) });
          await p.waitForTimeout(16);
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await p.waitForTimeout(400);
      };
      await open(p, '/site/jewell/step/ferment');
      await pinch(30, 160);
      const inn = await hash(p);
      say(/\/model\?job=ferment$/.test(inn), `two fingers apart on a step went to ${inn}`);
      await p.getByTestId('model-sheet').waitFor();
      await pinch(170, 20);
      if (!/\/step\/ferment$/.test(await hash(p))) await pinch(170, 20);
      say(/\/step\/ferment$/.test(await hash(p)), `two fingers together on the model went to ${await hash(p)}`);
      return `the lanes stack, ${targets} targets are 44 px or more, and two fingers go one level in and one out`;
    } finally {
      await phone.close();
    }
  },

  'site-own': async (page) => {
    await open(page);
    await built(page, 'corn');
    await open(page, '/site/jewell/model/unit/T501');
    await page.getByTestId('unit-view').waitFor();
    await page.getByTestId('open-own').click();
    await page.getByTestId('own-name').fill('A corn study');
    await page.getByTestId('own-open').click();
    const asks = page.getByTestId('ask-name');
    await asks.waitFor();
    await asks.getByRole('textbox').fill('A visitor');
    await asks.getByRole('textbox').press('Enter');
    await page.waitForFunction(() => window.location.hash.startsWith('#/p/'), undefined, { timeout: 20_000 });
    await page.getByTestId('sheet-screen').waitFor({ timeout: 90_000 });
    await page.locator('[data-testid=sheet-unit][data-unit=T501]').waitFor({ timeout: 90_000 });
    say(!(await asks.count()), 'the name was asked for twice');
    const said = await page.getByTestId('sheet-screen').innerText();
    say(!/Jewell|POET/.test(said), 'the project carries the plant’s name');
    say(said.includes('T501'), 'T501 is not what the project opened on');
    return 'a name asked once, a project made, and the same plant solved in it with T501 in sight and nothing of Jewell';
  },

  'site-offline': async (page) => {
    await page.route('**/api/**', (r) => r.abort());
    await open(page);
    await descend(page, 'costa-pinto', async () => (await hash(page)).endsWith('/board'));
    const s = SITES.find((x) => x.id === 'costa-pinto')!;
    say((await page.getByTestId('board-step').count()) === s.pathway.length, 'the board leaves a step out');
    const wait = page.locator('[data-testid=model-wait][data-status=silent]');
    await wait.first().waitFor();
    // The copy that carried the board in is gone a moment later.
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=model-wait][data-status=silent]').length === 1);
    say(/service/.test(await wait.innerText()), `the wait reads ${await wait.innerText()}`);
    await page.getByTestId('board-step').nth(2).click();
    await page.getByTestId('step-fact').first().waitFor();
    await page.getByTestId('site-closer').click();
    await page.getByTestId('model-stage').getByTestId('model-wait').waitFor();
    say(/out of reach/.test(await page.getByTestId('model-stage').innerText()), 'the model does not say why it waits');
    await page.unroute('**/api/**');
    return 'with no service the card, the board and the steps open whole, and the model says what it waits for';
  },

  'site-lanes': async (page) => {
    await open(page);
    await page.goto('/#/compare/jewell/panipat');
    await page.getByTestId('compare-lanes').click();
    await page.getByTestId('lanes').waitFor();
    for (const id of ['jewell', 'panipat']) {
      const s = SITES.find((x) => x.id === id)!;
      const row = page.locator(`[data-testid=lanes-row][data-site=${id}]`);
      say((await row.getByTestId('lanes-step').count()) === s.pathway.length, `${s.name}: ${await row.getByTestId('lanes-step').count()} of ${s.pathway.length} steps stand in its lane`);
    }
    // A job stands in one column of both lanes.
    const columns = await page.locator('[data-testid=lanes-row]').evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td')].map((c) => `${(c as HTMLElement).dataset.job}@${Math.round(c.getBoundingClientRect().x)}`).join()));
    say(columns[0] === columns[1], 'the lanes are not in line');
    await page.locator('[data-testid=lanes-job][data-job=ferment]').click();
    await page.getByTestId('lanes-close').waitFor();
    say((await hash(page)) === '/compare/jewell/panipat/boards/ferment', `the job stands at ${await hash(page)}`);
    say((await page.getByTestId('lanes-side').count()) === 2, 'one side is missing');
    await page.keyboard.press('ArrowRight');
    await page.locator('[data-testid=lanes][data-job=separate]').waitFor();
    await page.reload();
    await page.locator('[data-testid=lanes][data-job=separate]').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.location.hash.endsWith('/boards'));
    await page.keyboard.press('Escape');
    await page.getByTestId('compare-page').waitFor();
    return `${columns[0].split(',').length} jobs in line across the two lanes, one read closely on both sides, the arrows go to the next and Escape comes back out`;
  },
};
