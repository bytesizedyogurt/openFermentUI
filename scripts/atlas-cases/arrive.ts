// The way down to a plant: its card unfolds as the ground comes nearer, and its board arrives block by block under the hand.
import type { Page } from 'playwright';

const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
async function open(page: Page, where = '/') {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${where}`);
  await page.getByTestId('atlas-map').waitFor();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.ground === 'in');
}
const MARK = '[data-testid=map-point][data-id=jewell] svg';
const middle = async (page: Page, selector: string) => {
  const r = (await page.locator(selector).first().boundingBox())!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'card-unfolds': async (page) => {
    await open(page);
    const card = page.getByTestId('site-card');
    const seen: string[] = [];
    let steps = 0;
    for (let i = 0, last = '', p = await middle(page, MARK); i < 160 && last !== '2'; i++) {
      await page.mouse.move(p.x, p.y);
      await page.mouse.wheel(0, -40);
      await page.waitForTimeout(24);
      p = await middle(page, MARK);
      const size = (await card.count()) ? ((await card.getAttribute('data-size')) ?? '') : '';
      if (size === last) continue;
      seen.push(size);
      last = size;
      await page.waitForTimeout(280);
      const box = (await card.boundingBox())!;
      const words = await card.locator('[data-twin^="label:"]').count();
      const ends = await page.getByTestId('card-ends').count();
      if (size === '0') steps = await card.locator('[data-twin^="sign:"]').count();
      say(size === '0' ? !words && !ends : words === steps && ends === Number(size === '2'), `at size ${size} it shows ${words} names of ${steps} and ${ends} rows of figures`);
      say(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 800, `at size ${size} the card leaves the glass`);
    }
    say(seen.join('') === '012', `on the way in the card stood at ${seen.join(', ')}`);
    return `the card had ${steps} signs, then their names, then the figures at its two ends, whole on the glass each time`;
  },
  'board-arrives': async (page) => {
    await open(page, '/site/jewell');
    await page.getByTestId('rail').waitFor();
    await page.waitForTimeout(900);
    // The rail's thumb holds the passage still at a place, so a frame can be read.
    const track = (await page.locator('.at-rail-track').boundingBox())!;
    const n = (await page.getByTestId('rail-stop').count()) - 1;
    const x = (v: number) => track.x + (track.width * v) / n;
    await page.mouse.move(x(2), track.y + 26);
    await page.mouse.down();
    const read = () =>
      page.locator('.st-lane[data-lane=published] .st-row > li > .st-block').evaluateAll((all) => all.map((e) => Number(getComputedStyle(e).opacity)));
    const at: Record<string, number[]> = {};
    for (const p of [0.25, 0.45, 0.6, 0.45, 0.25]) {
      await page.mouse.move(x(2 + p), track.y + 26, { steps: 4 });
      await page.waitForTimeout(80);
      const now = await read();
      say(now.every((v, i) => !i || v <= now[i - 1] + 0.001), `at ${p} the blocks stand at ${now.map((v) => v.toFixed(2)).join(' ')}`);
      const key = String(p);
      if (at[key]) say(at[key].every((v, i) => Math.abs(v - now[i]) < 0.05), `at ${p} it reads ${now} on the way back and ${at[key]} on the way in`);
      at[key] = now;
    }
    say(at['0.45'][0] > at['0.45'][4] + 0.3, `at 0.45 the first stands at ${at['0.45'][0]} and the last at ${at['0.45'][4]}`);
    await page.mouse.up();
    await page.waitForFunction(() => !document.querySelector('[data-passing]'));
    say(!(await page.evaluate(() => window.location.hash.includes('board'))), 'let go at a quarter it went in');
    return `at 0.45 of the way the blocks stood at ${at['0.45'].map((v) => v.toFixed(2)).join(' ')}, and the same on the way back`;
  },
};
