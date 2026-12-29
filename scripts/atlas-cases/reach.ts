// Where things come from and go to: what each plant's documents say, drawn as wide as their words, and opened to its source.
import type { Page } from 'playwright';

const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
const hash = (page: Page) => page.evaluate(() => window.location.hash.replace(/^#/, '') || '/');
async function open(page: Page, at = '/') {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${at}`);
  await page.getByTestId('atlas-map').waitFor();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.ground === 'in');
}
const end = (id: string) => `[data-testid=reach-end][data-id="${id}"]`;
const shownEnds = (page: Page) => page.locator('[data-testid=reach-end][data-on]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.id!));
/** The camera has come to rest. */
async function still(page: Page) {
  const cam = () => page.getByTestId('atlas-map').getAttribute('data-cam');
  for (let was = await cam(), same = 0; same < 4; ) {
    await page.waitForTimeout(70);
    const now = await cam();
    same = now === was ? same + 1 : 0;
    was = now;
  }
}
/** The colour of the map's own ground at a place on the glass. */
const inkAt = (page: Page, x: number, y: number) =>
  page.evaluate(([px, py]) => {
    const c = document.querySelector<HTMLCanvasElement>('.of-atlas-ground')!;
    const r = c.getBoundingClientRect();
    const k = c.width / r.width;
    const n = 7;
    const d = c.getContext('2d')!.getImageData(Math.round((px - r.x) * k) - n, Math.round((py - r.y) * k) - n, 2 * n + 1, 2 * n + 1).data;
    let least = 1e9;
    for (let i = 0; i < d.length; i += 4) least = Math.min(least, Math.hypot(d[i] - 0x8a, d[i + 1] - 0x44, d[i + 2] - 0x10));
    return least;
  }, [x, y]);
const centre = async (page: Page, selector: string) => {
  const t = await page.locator(selector).evaluate((e) => {
    const m = new DOMMatrix(getComputedStyle(e).transform);
    const r = e.closest('[data-testid=atlas-map]')!.getBoundingClientRect();
    return { x: r.x + m.e, y: r.y + m.f };
  });
  return t;
};

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'from-and-to': async (page) => {
    await open(page, '/site/sarina/board');
    const seen: string[] = [];
    for (const way of ['to', 'from']) {
      await page.getByTestId(`board-${way}`).waitFor();
      await page.getByTestId(`board-${way}`).click();
      await page.waitForFunction(() => !document.querySelector('[data-passing]') && !window.location.hash.includes('board'));
      await page.waitForTimeout(150);
      await still(page);
      await page.waitForTimeout(500);
      const ends = (await shownEnds(page)).sort();
      say((await hash(page)) === `/site/sarina/${way === 'to' ? 'markets' : 'supply'}`, `${way}: it went to ${await hash(page)}`);
      const wanted = way === 'to' ? ['sarina/kwinana', 'sarina/melbourne'] : ['sarina/burdekin'];
      say(wanted.every((w) => ends.includes(w)), `${way}: in sight are ${ends.join()}`);
      seen.push(`${way}: ${wanted.join(' and ')}`);
      await page.goBack();
      await page.getByTestId('site-stage').waitFor();
      say((await hash(page)) === '/site/sarina/board', 'Back is another place than the board');
      await page.waitForFunction(() => !document.querySelector('[data-passing]'));
    }
    return seen.join(', ');
  },

  'arcs-open': async (page) => {
    await open(page);
    await still(page);
    say(!(await shownEnds(page)).length, 'an end is named with no plant in hand');
    await page.goto('/#/site/costa-pinto/board');
    await page.getByTestId('board-to').click();
    await page.waitForFunction(() => !document.querySelector('[data-passing]') && !window.location.hash.includes('board'));
    await page.waitForTimeout(200);
    await still(page);
    await page.locator(`${end('costa-pinto/europe')}[data-on] button`).waitFor();
    const at = await centre(page, end('costa-pinto/europe'));
    const near = await inkAt(page, at.x, at.y);
    say(near < 40, `the far end carries another colour, ${near.toFixed(0)} away`);
    const button = page.locator(`${end('costa-pinto/europe')} button`);
    await button.focus();
    await page.keyboard.press('Enter');
    const words = await page.getByTestId('reach-words').innerText();
    for (const w of ['30 milhões de litros', 'AgFeed', 'Accessed 27 December 2026', 'openFerment’s choosing']) say(words.includes(w), `its words leave out ${w}`);
    await page.keyboard.press('Escape');
    say(!(await page.getByTestId('reach-words').count()), 'Escape left the words open');
    say(await button.evaluate((e) => e === document.activeElement), 'the keyboard went elsewhere');
    say((await hash(page)) === '/site/costa-pinto/markets', 'Escape let go of the view too');
    return 'the arcs open with their plant, and the end says the statement, its source and where its dot stands';
  },

  'area-as-stated': async (page) => {
    // A district named by a newspaper is a dot at its town. A vicinity with no distance is said, with no ring.
    await open(page, '/site/panipat/board');
    const from = await page.getByTestId('board-from').innerText();
    say(/Karnal/.test(from) && /vicinity/.test(from), `the board says ${from}`);
    await page.getByTestId('board-from').click();
    await page.waitForFunction(() => !document.querySelector('[data-passing]') && !window.location.hash.includes('board'));
    await page.waitForTimeout(200);
    await still(page);
    await page.locator(`${end('panipat/karnal')}[data-on] button`).waitFor();
    say((await page.locator('[data-testid=reach-end][data-id^="panipat/"]').count()) === 1, 'the vicinity has a shape');
    await page.locator(`${end('panipat/karnal')} button`).hover();
    const words = await page.getByTestId('reach-words').innerText();
    say(words.includes('Bhamberehri') && words.includes('The dot stands at Karnal'), words);
    return 'Karnal is a dot at its town with the yards in words, and the vicinity is said and has no shape';
  },

  'reach-silent': async (page) => {
    await open(page, '/site/jewell/board');
    const to = page.getByTestId('board-to');
    await to.click();
    await page.getByTestId('chain-panel').waitFor();
    say((await hash(page)) === '/site/jewell/markets', `it went to ${await hash(page)}`);
    say(/Unknown[\s\S]*(who|where)[^?]*\?/i.test(await page.getByTestId('unknowns').innerText()), 'the markets of a plant that names no buyer hold no open question');
    say(!(await page.locator('[data-testid=reach-end][data-id^="jewell/"]').count()), 'Jewell has an arc');
    await page.goto('/#/site/panipat/board');
    say((await page.getByTestId('board-to').innerText()).includes('The documents do not name a location'), 'Panipat’s way out is blank');
    // And a person can put either side away.
    await page.goto('/#/site/sarina');
    await page.locator(`${end('sarina/melbourne')}`).waitFor({ state: 'attached' });
    await page.getByTestId('show-menu').click();
    await page.getByTestId('show-goes').click();
    const left = await page.locator('[data-testid=reach-end]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.way));
    say(left.length > 0 && left.every((w) => w === 'in'), `with Where it goes put away the map holds ${left.join()}`);
    return 'a plant whose documents name no destination has no arc, its markets hold the question, and Show puts each side away';
  },
};
