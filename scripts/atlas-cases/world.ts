// Any good and any country: who grows, makes, sells and buys it, what a country trades, and what it would
// take to make a good there.
import type { Page } from 'playwright';

const say = (ok: unknown, words: string) => {
  if (!ok) throw new Error(words);
};
const t = (page: Page, id: string) => page.getByTestId(id);
const hash = (page: Page) => page.evaluate(() => window.location.hash);
const at = (page: Page, want: string) => page.waitForFunction((w) => window.location.hash === w, want).catch(async () => say(false, `the address is ${await hash(page)}, for ${want}`));
async function open(page: Page, where: string) {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${where}`);
  await t(page, 'chain-panel').waitFor();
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
const words = (page: Page) => page.locator('.of-shape-word').evaluateAll((all) => all.filter((e) => getComputedStyle(e).opacity !== '0').map((e) => e.firstElementChild!.textContent!));

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'goods-list': async (page) => {
    await page.goto('/');
    await t(page, 'open-goods').click();
    await at(page, '#/good');
    await t(page, 'lead').first().waitFor();
    const n = await t(page, 'lead').count();
    say(n >= 40, `the list holds ${n} goods`);
    await t(page, 'lead').filter({ hasText: /^Citric acid/ }).click();
    await at(page, '#/good/citric-acid');
    await page.goBack();
    await at(page, '#/good');
    return `${n} goods, each a press from its own page, and back again`;
  },
  // A good that feeds no ethanol plant reads as well as corn does.
  'good-reads': async (page) => {
    const read = async (good: string, heads: string[]) => {
      await open(page, `/good/${good}`);
      await still(page);
      const text = await t(page, 'chain-panel').innerText();
      for (const w of ['Summary', ...heads, 'Largest exporters', 'Largest importers', 'Largest trade flows by weight', 'Customs codes included']) say(text.includes(w), `${good} lacks “${w}”`);
      const loose = await t(page, 'chain-line').evaluateAll((all) => all.filter((e) => !e.querySelector('[data-testid=figure], [data-testid=line-source]')).map((e) => e.textContent));
      say(!loose.length, `sentences that open nothing: ${loose.join(' | ')}`);
      const on = await words(page);
      say(on.length >= 5, `the map names ${on.join(', ')}`);
      say(new Set(on).size === on.length, `a country is named twice: ${on.join(', ')}`);
      const base = await page.locator('.of-ground[data-kind=country]').evaluateAll((all) => all.filter((e) => (e as HTMLElement).style.visibility !== 'hidden').map((e) => e.textContent!));
      say(!base.some((x) => on.includes(x)), `the ground names what a layer named: ${base.filter((x) => on.includes(x)).join(', ')}`);
      return on.length;
    };
    const corn = await read('corn', ['Largest producers', 'Plants on this map']);
    say(await page.locator('[data-testid=map-point][data-id=jewell]').isVisible(), 'the plant that buys corn is missing');
    const citric = await read('citric-acid', []);
    say((await t(page, 'map-point').count()) === 0, 'a plant with no citric acid stands on its page');
    return `corn names ${corn} countries and citric acid ${citric}, each sentence open to its row`;
  },
  'way-opens': async (page) => {
    await open(page, '/good/citric-acid');
    await t(page, 'chain-part').filter({ hasText: 'Largest trade flows by weight' }).getByTestId('bar').first().click();
    await t(page, 'figure-page').waitFor();
    const text = await t(page, 'figure-page').innerText();
    say(/BACI/.test(text) && /tonnes/i.test(text), `the way opens to ${text.slice(0, 160)}`);
    const link = t(page, 'figure-page').getByTestId('lead').first();
    const to = await link.getAttribute('href');
    say(/^#\/country\/[a-z]{3}$/.test(to ?? ''), `the way leads to ${to}`);
    await link.click();
    await at(page, to!);
    await t(page, 'ledger').waitFor();
    return `a way opens to its row in the trade record, and from there to ${to}`;
  },
  'country-ledger': async (page) => {
    await open(page, '/country/bra');
    const heads = await t(page, 'ledger').locator('thead th').allInnerTexts();
    say(heads.join() === 'Good,Produced,Exported,Imported', heads.join());
    const row = t(page, 'ledger').locator('tbody tr').filter({ hasText: 'Corn' }).first();
    await row.getByTestId('figure').nth(1).click();
    await t(page, 'figure-page').waitFor();
    say(/BACI/.test(await t(page, 'figure-page').innerText()), 'the number opens to another table');
    await t(page, 'figure-back').click();
    await at(page, '#/country/bra');
    await t(page, 'ledger').waitFor();
    say(await page.locator('[data-testid=map-point][data-id=costa-pinto]').count(), 'the plant that stands in Brazil is missing');
    const wide = await t(page, 'ledger').evaluate((e) => e.scrollWidth - e.parentElement!.clientWidth);
    say(wide <= 1, `the ledger runs ${wide} px past its panel`);
    return 'a row a good, three numbers, each open to its table, and the plant that stands there';
  },
  'finds-anything': async (page) => {
    await page.goto('/');
    for (const [typed, to] of [['pectin', '#/good/pectin'], ['kenya', '#/country/ken']]) {
      await t(page, 'atlas-find').click();
      await t(page, 'atlas-find').fill(typed);
      await t(page, 'find-page').first().waitFor();
      // The plants of that name stand first, and the arrow goes past them.
      for (let n = await t(page, 'find-result').count(); n > 0; n--) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await at(page, to);
      await t(page, 'chain-panel').waitFor();
    }
    return 'the search finds a good and a country, and Enter opens each';
  },
  'make-it-here': async (page) => {
    await open(page, '/country/bra/make/pectin');
    const text = await t(page, 'chain-panel').innerText();
    for (const w of ['Making pectin in Brazil', 'Current imports', 'Possible feedstocks in Brazil', 'Unknown', 'Evidence needed']) say(text.includes(w), `the page lacks “${w}”`);
    say(await page.locator('[data-testid=chain-line][data-mark=if]').count(), 'no sentence is marked as an assumption');
    return 'a good and a country open what is traded, what could feed it, what is assumed and what is missing';
  },
  'nothing-by-that-name': async (page) => {
    for (const where of ['/good/unobtainium', '/country/zzz', '/country/bra/make/unobtainium']) {
      await page.goto(`/#${where}`);
      await t(page, 'world-lost').waitFor();
    }
    await t(page, 'world-lost').getByRole('link', { name: 'goods' }).click();
    await at(page, '#/good');
    return 'a name the tables lack is said in words, with a way to the list';
  },
};
