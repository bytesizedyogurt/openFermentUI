// What lies on the ground and whose it is: growing land with its key and its credit, and one country's trade in its own
// lane (ADR-023).
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';

const TRADE = JSON.parse(readFileSync(new URL('../../src/atlas/land/trade.json', import.meta.url), 'utf8')) as { to: { name: string; asWritten: string }[] };
const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
async function open(page: Page, where = '/') {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${where}`);
  await page.getByTestId('atlas-map').waitFor();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.ground === 'in');
}
/** The share of the ground on the glass that is green, once it has settled. */
async function green(page: Page): Promise<number> {
  await page.waitForTimeout(1300);
  return page.evaluate(() => {
    const plate = [...document.querySelectorAll<HTMLCanvasElement>('.of-atlas-plates canvas')].find((c) => c.style.visibility !== 'hidden')!;
    const d = plate.getContext('2d')!.getImageData(0, 0, plate.width, plate.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 1] > d[i] + 5 && d[i + 1] > d[i + 2] + 9) n++;
    return n / (d.length / 4);
  });
}
/** The share of the glass that changes when the growing land is put away. It is left as it was. */
async function laid(page: Page): Promise<number> {
  const keep = () =>
    page.evaluate(() => {
      const plate = [...document.querySelectorAll<HTMLCanvasElement>('.of-atlas-plates canvas')].find((c) => c.style.visibility !== 'hidden')!;
      const w = window as unknown as { __was?: Uint8ClampedArray };
      const [was, now] = [w.__was, plate.getContext('2d')!.getImageData(0, 0, plate.width, plate.height).data];
      w.__was = now;
      let n = 0;
      if (was) for (let i = 0; i < now.length; i += 4) if (Math.abs(now[i] - was[i]) + Math.abs(now[i + 2] - was[i + 2]) > 4) n++;
      return n / (now.length / 4);
    });
  await page.waitForTimeout(1300);
  await keep();
  await show(page, 'grows');
  await page.waitForTimeout(1300);
  const share = await keep();
  await show(page, 'grows');
  return share;
}
const strength = (page: Page) => page.evaluate(() => Number(document.querySelector<HTMLElement>('[data-testid=atlas-map]')!.style.getPropertyValue('--grown')));
const land = (page: Page) => page.getByTestId('legend-land');
async function show(page: Page, what: 'grows' | 'goes') {
  await page.getByTestId('show-menu').click();
  await page.getByTestId(`show-${what}`).click();
  await page.keyboard.press('Escape');
}

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'land-shows': async (page) => {
    await open(page);
    await land(page).waitFor();
    say((await land(page).getAttribute('data-crop')) === 'all', 'from the height of the world the key names one crop');
    const world = await green(page);
    say(world > 0.03, `${(world * 100).toFixed(1)} % of the world is green`);
    await show(page, 'grows');
    const none = await green(page);
    say(none < world / 20 && !(await land(page).count()), `with the land put away ${(none * 100).toFixed(1)} % is still green, with ${await land(page).count()} keys`);
    await show(page, 'grows');
    const seen: string[] = [];
    for (const [id, crop] of [['jewell', 'Maize'], ['costa-pinto', 'Sugarcane'], ['panipat', 'Rice'], ['sarina', 'Sugarcane'], ['limeira', 'Oranges']]) {
      // Where a table colours the counties, the land waits for the next height out.
      await page.goto(`/#/site/${id}${id === 'jewell' ? '/industry' : ''}`);
      await page.waitForTimeout(900);
      await page.waitForFunction((c) => document.querySelector<HTMLElement>('[data-testid=legend-land]')?.dataset.crop === c, crop);
      // Close in, the land gives way to roads: step back to where it reads.
      for (let i = 0; i < 8 && (await strength(page)) < 0.4; i++) {
        await page.getByTestId('zoom-out').click();
        await page.waitForTimeout(500);
      }
      // Oranges cover a few hundredths of the land where they grow most, a green too pale to count by its colour: what the layer
      // changes is counted.
      if (crop === 'Oranges') {
        const lit = await laid(page);
        say(lit > 0.1, `round ${id} the layer changes ${(lit * 100).toFixed(1)} % of the glass`);
        seen.push(`${id} oranges ${(lit * 100).toFixed(0)} %`);
        continue;
      }
      const share = await green(page);
      // Most of the glass at Sarina is sea.
      say(share > 0.01, `round ${id} ${(share * 100).toFixed(1)} % is green`);
      seen.push(`${id} ${crop.toLowerCase()} ${(share * 100).toFixed(0)} %`);
    }
    return `green on the glass: the world ${(world * 100).toFixed(0)} %, ${seen.join(', ')}, and nothing with the layer put away`;
  },
  'land-credit': async (page) => {
    await open(page);
    for (const where of ['/', '/site/panipat']) {
      await page.goto(`/#${where}`);
      await land(page).waitFor();
      const words = (await land(page).innerText()).replace(/\s+/g, ' ');
      say(/2020/.test(words) && /CROPGRIDS, CC BY 4\.0/.test(words) && /35 % or more/.test(words), `at ${where} the key says ${words}`);
      say(/doi\.org/.test((await land(page).locator('a').getAttribute('href')) ?? ''), 'the credit leads nowhere');
      const [box, hint] = [(await land(page).boundingBox())!, await page.getByTestId('map-hint').boundingBox().catch(() => null)];
      say(!hint || hint.y + hint.height <= box.y || hint.x >= box.x + box.width || hint.x + hint.width <= box.x, 'the first hint lies on the credit');
    }
    say(!(await page.getByTestId('legend-trade').count()), 'a country’s trade is keyed over one plant’s region');
    await page.goto('/#/');
    await page.getByTestId('show-all').click();
    await page.getByTestId('trade-figures').click();
    const card = page.getByTestId('trade');
    const rows = await card.locator('tr').evaluateAll((all) => all.map((r) => [...r.children].map((c) => c.textContent)));
    say(JSON.stringify(rows) === JSON.stringify(TRADE.to.map((t) => [t.name, t.asWritten])), `the table reads ${JSON.stringify(rows)}`);
    const words = await card.innerText();
    say(/thousand barrels/.test(words) && /U\.S\. Energy Information Administration/.test(words) && /30 November 2026/.test(words) && /do not show any one plant’s shipments/.test(words), `the card says ${words}`);
    await page.keyboard.press('Escape');
    say(!(await card.count()), 'Escape leaves the figures open');
    await show(page, 'goes');
    say(!(await page.getByTestId('legend-trade').count()), 'the lane is keyed with the layer put away');
    return `year, steps and credit stand by the land at both heights; ${rows.length} destinations read as EIA wrote them, with their date`;
  },
};
