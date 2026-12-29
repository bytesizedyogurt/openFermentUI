// The water round a plant: a month chosen colours the basins, says its number and stays in the address, and the general model
// keeps its flows in its own box.
import type { Page } from 'playwright';

const say = (ok: unknown, words: string) => {
  if (!ok) throw new Error(words);
};
const t = (page: Page, id: string) => page.getByTestId(id);
const hash = (page: Page) => page.evaluate(() => window.location.hash);
async function open(page: Page, where: string) {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${where}`);
  await t(page, 'months').waitFor();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.ground === 'in');
}
/** The camera has come to rest. */
async function still(page: Page) {
  const cam = () => t(page, 'atlas-map').getAttribute('data-cam');
  for (let was = await cam(), same = 0; same < 5; ) {
    await page.waitForTimeout(70);
    const now = await cam();
    same = now === was ? same + 1 : 0;
    was = now;
  }
  await page.waitForTimeout(450);
}
const written = (page: Page) => page.locator('.of-shape-word').evaluateAll((all) => all.map((e) => `${(e as HTMLElement).dataset.id}=${e.textContent}`).sort());

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'water-by-month': async (page) => {
    await open(page, '/site/panipat/water');
    await still(page);
    const cam = await t(page, 'atlas-map').getAttribute('data-cam');
    say((await t(page, 'months').getAttribute('data-month')) === 'm05', 'it opens on another month than its hardest');
    say((await t(page, 'months').getByRole('status').innerText()).includes('79 times the renewable water available that month'), 'May is said otherwise');
    const may = await written(page);
    await page.locator('[data-testid=month][data-key=m09]').click();
    await page.waitForFunction(() => window.location.hash === '#/site/panipat/water/m09');
    await still(page);
    const now = await written(page);
    say(may.length > 2 && now.length > 2 && !now.some((w) => may.includes(w)), `the map says ${now.join(', ')} after ${may.join(', ')}`);
    say(now.every((w) => /m09=[\d.,]+ %$/.test(w)), `a basin is written as ${now.join(', ')}`);
    say((await t(page, 'atlas-map').getAttribute('data-cam')) === cam, 'the map moved under a change of month');
    const key = await t(page, 'legend-chain').first().innerText();
    say(key.includes('Water withdrawn in September'), `the key says ${key}`);
    // The number in the sentence opens to its row, and Back gives the month back.
    await t(page, 'months').getByTestId('figure').click();
    await t(page, 'cell').waitFor();
    say((await t(page, 'cell').innerText()) === '3.7 %', `the cell holds ${await t(page, 'cell').innerText()}`);
    await t(page, 'figure-back').click();
    await page.waitForFunction(() => window.location.hash === '#/site/panipat/water/m09');
    await page.reload();
    await t(page, 'months').waitFor();
    say((await t(page, 'months').getAttribute('data-month')) === 'm09', 'the month was lost in a reload');
    return 'May opens at 79 times, September stays in the address, and the map takes the month without moving';
  },
  'water-each-plant': async (page) => {
    const out: string[] = [];
    for (const site of ['jewell', 'sarina', 'panipat', 'costa-pinto', 'limeira']) {
      await open(page, `/site/${site}/water`);
      const values = await t(page, 'month').evaluateAll((all) => all.map((e) => Number(e.getAttribute('aria-label')!.match(/([\d,.]+) %/)![1].replace(/,/g, ''))));
      const on = Number((await t(page, 'months').getAttribute('data-month'))!.slice(1)) - 1;
      say(values.length === 12 && values[on] === Math.max(...values), `${site} opens on month ${on + 1} of ${values.join(', ')}`);
      say((await t(page, 'unknown').count()) >= 1, `${site} asks nothing`);
      const loose = await t(page, 'chain-line').evaluateAll((all) => all.filter((e) => !e.querySelector('[data-testid=figure], [data-testid=line-source]')).map((e) => e.textContent));
      say(!loose.length, `sentences that open nothing: ${loose.join(' | ')}`);
      out.push(`${site} ${values[on]} %`);
    }
    return `each opens on its hardest month: ${out.join(', ')}`;
  },
  // What is modelled shares no number and no bar with what is published (ADR-022).
  'water-model-apart': async (page) => {
    await open(page, '/site/costa-pinto/water');
    await t(page, 'model-stream').first().waitFor({ timeout: 90_000 });
    const box = t(page, 'model-draws');
    say((await box.locator('[data-testid=figure], [data-testid=bar], [data-testid=column]').count()) === 0, 'a flow of the model opens as a figure of the chain');
    const text = await box.innerText();
    say(/105\.8 t\/h/.test(text) && text.includes('represents no specific facility'), `the box says ${text}`);
    await t(page, 'model-opens').click();
    await page.waitForFunction(() => window.location.hash.startsWith('#/site/costa-pinto/model'));
    await page.goBack();
    await t(page, 'months').waitFor();
    say((await hash(page)) === '#/site/costa-pinto/water', `Back leads to ${await hash(page)}`);
    return 'the model’s flows stand in their own box, and its page opens and gives this one back';
  },
  'water-phone': async (page) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/site/sarina/water');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    say(wide <= 390, `the page is ${wide} px wide`);
    const m = page.locator('[data-testid=month][data-key=m03]');
    await m.scrollIntoViewIfNeeded();
    const box = (await m.boundingBox())!;
    say(box.width >= 24 && box.height >= 44, `a month is ${box.width.toFixed(0)} by ${box.height.toFixed(0)} px under a thumb`);
    await m.click();
    await page.waitForFunction(() => window.location.hash === '#/site/sarina/water/m03');
    await t(page, 'show-on-map').click();
    await still(page);
    say((await t(page, 'legend-chain').first().innerText()).includes('Water withdrawn in March'), 'the key says another month');
    return `a month is ${box.width.toFixed(0)} by ${box.height.toFixed(0)} px, and the map follows it`;
  },
};
