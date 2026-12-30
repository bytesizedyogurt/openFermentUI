// The rail along the foot: it says how close the view is, a press on a stop goes there through what lies between, the keys
// go stop by stop, and a thumb in hand moves the map and the passages.
import type { Page } from 'playwright';

const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
const hash = (page: Page) => page.evaluate(() => window.location.hash.replace(/^#/, '') || '/');
const at = async (page: Page) => Number(await page.getByTestId('rail').getAttribute('data-at'));
const told = (page: Page) => page.getByTestId('rail').getAttribute('aria-valuetext');
async function open(page: Page, where = '/') {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${where}`);
  await page.getByTestId('atlas-map').waitFor();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.ground === 'in');
}
async function built(page: Page, plant: string) {
  for (const end = Date.now() + 100_000; ; await page.waitForTimeout(1000)) {
    const p = await page.evaluate(async (n) => (await fetch(`/api/library/${n}/preview`)).json() as Promise<{ status: string }>, plant);
    if (p.status === 'ready') return;
    say(Date.now() < end, `${plant}: ${p.status}`);
  }
}
/** The rail and the page have come to rest. */
async function rests(page: Page) {
  for (let was = -1, same = 0; same < 5; ) {
    await page.waitForTimeout(60);
    const now = await at(page);
    const passing = await page.evaluate(() => !!document.querySelector('[data-passing]'));
    same = now === was && !passing ? same + 1 : 0;
    was = now;
  }
}
const stop = async (page: Page, i: number) => {
  const r = (await page.locator('.at-rail-track').boundingBox())!;
  const n = await page.getByTestId('rail-stop').count();
  return { x: r.x + (r.width * i) / (n - 1), y: r.y + 26 };
};

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'rail-reads': async (page) => {
    await open(page);
    say((await page.getByTestId('rail').count()) === 0, 'the rail stands over the open map, with no plant to go to');
    await open(page, '/site/jewell');
    await built(page, 'corn');
    await rests(page);
    say((await told(page))!.startsWith('Map'), `beside a plant it says ${await told(page)}`);
    // At rest one name shows, the stop a person is at; the others wait for a hand.
    const shown = async () => page.getByTestId('rail-stop').evaluateAll((els) => els.filter((e) => getComputedStyle(e.querySelector('b')!).opacity !== '0').map((e) => e.querySelector('b')!.textContent));
    const rested = await shown();
    say(rested.length === 1 && (await told(page))!.startsWith(rested[0]!), `at rest it names ${rested.join(', ') || 'nothing'}`);
    const seen: string[] = [];
    for (const [where, level] of [['/site/jewell/board', 1], ['/site/jewell/step/ferment', 2], ['/site/jewell/model', 3], ['/site/jewell/model/unit/T501', 4]] as const) {
      await page.goto(`/#${where}`);
      await page.waitForFunction((l) => Math.floor(Number(document.querySelector<HTMLElement>('[data-testid=rail]')?.dataset.at)) === l, level);
      await rests(page);
      const words = (await told(page))!;
      say(words.includes('Jewell') && words.startsWith(['Plant', 'Step', 'Model', 'Unit'][level - 1]), `${where} reads ${words}`);
      seen.push(words.split(':')[0]);
    }
    // Under the hand it goes along with the passage.
    await page.goto('/#/site/jewell/board');
    await rests(page);
    const b = (await page.locator('[data-testid=board-step][data-step=ferment]').boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    const way: number[] = [];
    for (let i = 0; i < 14; i++) {
      await page.mouse.wheel(0, -14);
      await page.waitForTimeout(16);
      way.push(await at(page));
    }
    say(way[13] > 1.2 && way[13] < 2 && way.every((v, i) => !i || v >= way[i - 1] - 0.001), `with a push it went ${way.map((v) => v.toFixed(2)).join(' ')}`);
    return `absent on the open map; Map at rest with its names away; ${seen.join(', ')} by address; a push took it from 1 to ${way[13].toFixed(2)} without a step back`;
  },
  'rail-flies': async (page) => {
    await open(page, '/site/jewell');
    await built(page, 'corn');
    await page.getByTestId('rail-stop').nth(5).waitFor({ state: 'attached' });
    await rests(page);
    const went: string[] = [];
    for (const [i, wanted] of [[1, '/site/jewell/board'], [4, '/site/jewell/model/unit/'], [1, '/site/jewell/board'], [0, '/site/jewell'], [5, '/site/jewell/model/unit/']] as const) {
      const p = await stop(page, i);
      await page.mouse.move(p.x, p.y);
      const from = Date.now();
      await page.mouse.click(p.x, p.y);
      await page.waitForFunction((w) => (window.location.hash.replace(/^#/, '') || '/').startsWith(w), wanted, { timeout: 8000 });
      await page.waitForFunction((l) => Math.abs(Number(document.querySelector<HTMLElement>('[data-testid=rail]')?.dataset.at) - l) < 0.02 && !document.querySelector('[data-passing]'), i, { timeout: 8000 });
      went.push(`${i} in ${Date.now() - from} ms`);
      await rests(page);
    }
    // A thumb in hand takes the passages with it, and lets one go where it was heading.
    const a = await stop(page, 5);
    await page.goto('/#/site/jewell/board');
    await rests(page);
    const [from, to] = [await stop(page, 1), await stop(page, 2)];
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + (to.x - from.x) * 0.3, a.y, { steps: 6 });
    const held = await at(page);
    await page.waitForTimeout(700);
    say(Math.abs((await at(page)) - held) < 0.01 && Math.abs(held - 1.3) < 0.06, `held at a third it stands at ${held}, then ${await at(page)}`);
    await page.mouse.up();
    await rests(page);
    say((await hash(page)) === '/site/jewell/board', `let go at a third it went to ${await hash(page)}`);
    const wide = await stop(page, 0);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(wide.x - 20, a.y, { steps: 14 });
    await page.waitForTimeout(500);
    await page.mouse.move(wide.x - 22, a.y, { steps: 2 });
    await page.mouse.up();
    await rests(page);
    say(!(await hash(page)).includes('board') && (await at(page)) < 0.05, `drawn back to the map it stands at ${await at(page)}, ${await hash(page)}`);
    return `${went.join(', ')}; a thumb held a passage at a third for as long as it liked, and drew the board back into the map`;
  },
  'rail-keys': async (page) => {
    await open(page, '/site/jewell');
    await built(page, 'corn');
    await page.getByTestId('rail-stop').nth(5).waitFor({ state: 'attached' });
    await rests(page);
    await page.getByTestId('rail').focus();
    const names: string[] = [];
    await page.keyboard.press('Home');
    await rests(page);
    names.push((await told(page))!.split(':')[0]);
    for (let i = 1; i < 4; i++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction((l) => Math.abs(Number(document.querySelector<HTMLElement>('[data-testid=rail]')?.dataset.at) - l) < 0.02, i, { timeout: 8000 });
      await rests(page);
      names.push((await told(page))!.split(':')[0]);
    }
    say(names.join() === 'Map,Plant,Step,Model', `the arrows went ${names.join(', ')}`);
    say(await page.evaluate(() => document.activeElement?.matches('[data-rail]') ?? false), 'the keyboard left the rail on the way');
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => window.location.hash.includes('/step/'));
    await page.keyboard.press('End');
    await page.waitForFunction(() => Number(document.querySelector<HTMLElement>('[data-testid=rail]')?.dataset.at) > 4.98, undefined, { timeout: 10_000 });
    const end = await told(page);
    return `arrows: ${names.join(', ')}; End reads “${end}”, and the keyboard stays on the rail`;
  },
};
