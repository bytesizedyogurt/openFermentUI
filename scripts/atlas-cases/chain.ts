// A plant's industry: its supply, the industry it is in and its markets, each figure opened to what it depends on.
import type { Page } from 'playwright';

const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
const hash = (page: Page) => page.evaluate(() => window.location.hash.replace(/^#/, '') || '/');
async function open(page: Page, at: string) {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${at}`);
  await page.getByTestId('atlas-map').waitFor();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.ground === 'in');
}
/** The camera has come to rest. */
async function still(page: Page) {
  const cam = () => page.getByTestId('atlas-map').getAttribute('data-cam');
  for (let was = await cam(), same = 0; same < 5; ) {
    await page.waitForTimeout(70);
    const now = await cam();
    same = now === was ? same + 1 : 0;
    was = now;
  }
}
async function view(page: Page, at: string) {
  await open(page, at);
  await page.getByTestId('chain-panel').waitFor();
  await still(page);
  await page.waitForTimeout(350);
}
const panel = (page: Page) => page.getByTestId('chain-panel');
/** Where a word the map writes for a shape is on the glass. */
const wordAt = async (page: Page, name: string) => {
  const found = await page.locator('.of-shape-word').evaluateAll((all, n) => {
    const e = all.find((x) => x.textContent!.startsWith(n) && getComputedStyle(x).opacity !== '0');
    if (!e) return null;
    const r = (e.firstElementChild ?? e).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, name);
  say(!!found, `the map writes no ${name}`);
  return found!;
};
const words = (page: Page) => page.locator('.of-shape-word').evaluateAll((all) => all.filter((e) => getComputedStyle(e).opacity !== '0').map((e) => e.textContent!));
/** The number a figure's words come to, thousands and millions counted. */
const number = (s: string) => Number(s.replace(/[^\d.]/g, '')) * (/million/.test(s) ? 1e6 : /thousand/.test(s) ? 1e3 : 1);

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'supply-reads': async (page) => {
    await view(page, '/site/jewell/supply');
    const text = await panel(page).innerText();
    for (const w of ['Where the corn comes from', 'This plant', 'Corn grown nearby', 'Grown', 'Stored', 'Hauled', 'Taken in', 'Unknown', 'Evidence needed']) say(text.includes(w), `the panel lacks “${w}”`);
    say((await page.getByTestId('chain-step').count()) === 4, 'the way from field to plant has four steps');
    const on = await words(page);
    for (const w of ['25 km', '50 km', '80 km']) say(on.some((x) => x.startsWith(w) && /million bushels/.test(x)), `no ring says ${w}: ${on.join(', ')}`);
    const legend = page.locator('[data-testid=legend-chain][data-as=areas]');
    say(/2025.*unpublished.*USDA NASS/s.test(await legend.innerText()), 'the key lacks its year, its hole or its publisher');
    const loose = await page.getByTestId('chain-line').evaluateAll((all) => all.filter((e) => !e.querySelector('[data-testid=figure], [data-testid=line-source]')).map((e) => e.textContent));
    say(!loose.length, `sentences that open nothing: ${loose.join(' | ')}`);
    const unmarked = await page.getByTestId('chain-line').evaluateAll((all) => all.filter((e) => !e.querySelector('.sr-only')?.textContent).length);
    say(!unmarked, `${unmarked} sentences have a colour alone to say whose word they are`);
    return `four steps, three rings with their sums, ${await page.getByTestId('chain-line').count()} sentences that each open to what they rest on`;
  },
  'county-opens': async (page) => {
    await view(page, '/site/jewell/supply');
    const at = await wordAt(page, 'Butler');
    await page.mouse.move(at.x, at.y + 24);
    await page.waitForFunction(() => /Butler/.test(document.querySelector('[data-testid=shape-says]:not([hidden])')?.textContent ?? ''));
    const tip = await page.getByTestId('shape-says').innerText();
    await page.mouse.click(at.x, at.y + 24);
    await page.getByTestId('figure-page').waitFor();
    const text = await page.getByTestId('figure-page').innerText();
    for (const w of ['Public record', 'Butler', 'National Agricultural Statistics Service', 'Public domain']) say(text.includes(w), `the figure’s page lacks “${w}”`);
    const where = await hash(page);
    say(/^\/site\/jewell\/supply\?figure=us-corn-county%2F|^\/site\/jewell\/supply\?figure=us-corn-county\//.test(where), `its address is ${where}`);
    await page.reload();
    await page.getByTestId('figure-page').waitFor();
    say((await page.getByTestId('figure-page').innerText()).includes('Butler'), 'the address alone opens another figure');
    await page.getByTestId('figure-back').click();
    await page.getByTestId('chain-step').first().waitFor();
    say((await hash(page)) === '/site/jewell/supply', `back went to ${await hash(page)}`);
    return `“${tip.replace(/\n/g, ' ')}” opens to its row, and the address alone opens it again`;
  },
  'withheld-shows': async (page) => {
    await view(page, '/site/jewell/supply');
    const at = await wordAt(page, 'Marshall');
    await page.mouse.move(at.x, at.y + 24);
    await page.waitForFunction(() => /Marshall/.test(document.querySelector('[data-testid=shape-says]:not([hidden])')?.textContent ?? ''));
    say(/published no estimate/i.test(await page.getByTestId('shape-says').innerText()), `it says ${await page.getByTestId('shape-says').innerText()}`);
    await page.goto('/#/site/jewell/supply?figure=corn-80');
    await page.getByTestId('figure-page').waitFor();
    const holes = await page.getByTestId('holes').innerText();
    say(/Marshall/.test(holes), `the sum names its holes as ${holes}`);
    return `the county says it is unpublished, and the sum says so: ${holes.replace(/\s+/g, ' ').slice(0, 110)}`;
  },
  'rings-add-up': async (page) => {
    await view(page, '/site/jewell/supply?figure=corn-50');
    const p = page.getByTestId('figure-page');
    const more = p.getByRole('button', { name: /^Show all/ });
    if (await more.count()) await more.first().click();
    const parts = await p.getByTestId('input').evaluateAll((all) => all.map((e) => e.querySelector('b')!.textContent!));
    const sum = parts.filter((x) => /\d/.test(x)).reduce((n, x) => n + number(x), 0);
    const total = number(await panel(page).locator('[data-heading]').innerText());
    say(Math.abs(sum - total) <= 5e5, `${parts.length} counties come to ${sum}, and the ring says ${total}`);
    await p.getByTestId('input').first().click();
    await page.waitForFunction(() => /us-corn-county/.test(window.location.hash));
    say((await page.getByTestId('used-by').innerText()).length > 10, 'a county’s cell names nothing that uses it');
    return `${parts.length} counties come to ${sum.toLocaleString('en')}, and the ring says ${total / 1e6} million; each opens to its row, which says what uses it`;
  },
  'views-by-press': async (page) => {
    await view(page, '/site/jewell/supply');
    const seen: string[] = [];
    for (const [v, title] of [['industry', 'The corn and ethanol industry'], ['markets', 'Where the ethanol goes'], ['supply', 'Where the corn comes from']] as const) {
      await page.locator(`[data-testid=chain-view][data-view=${v}]`).click();
      await page.waitForFunction((x) => window.location.hash.endsWith(x), `/site/jewell/${v}`);
      await still(page);
      say((await panel(page).locator('[data-heading]').innerText()) === title, `${v} is headed ${await panel(page).locator('[data-heading]').innerText()}`);
      seen.push(`${v} at ${await page.getByTestId('map-scale').innerText().then((t) => t.split('\n')[0])}`);
    }
    await page.getByTestId('back-to-card').click();
    await page.getByTestId('card-lines').waitFor();
    // From the card, the browser's own Back leaves the views in one step, however many were looked at.
    await page.locator('[data-testid=card-line][data-side=in]').click();
    await page.locator('[data-testid=chain-view][data-view=markets]').click();
    await page.waitForFunction(() => window.location.hash.endsWith('/markets'));
    await page.goBack();
    await page.getByTestId('card-lines').waitFor();
    return `${seen.join(', ')}; the way to the card and the browser’s own Back both lead there`;
  },
  /** What five readers new to the page stumbled on, in the order they met it. */
  'readers-stumbled': async (page) => {
    await open(page, '/');
    say(/where its feedstock comes from and where its products go/.test(await page.getByTestId('map-hint').innerText()), 'the opening map says nothing of what it is for');
    await open(page, '/site/jewell');
    await page.getByTestId('card-lines').waitFor();
    await still(page);
    const cam = await page.getByTestId('atlas-map').getAttribute('data-cam');
    say(/Stated by the plant or its owner[\s\S]*Public record[\s\S]*Calculated by openFerment/.test(await page.getByTestId('mark-key').innerText()), 'the card shows marks and explains none');
    // The open questions open.
    const n = Number((await page.getByTestId('card-unknown').innerText()).match(/\d+/)![0]);
    await page.getByTestId('card-unknown').click();
    say((await page.getByTestId('card-asks').count()) === n, `${n} questions are promised and ${await page.getByTestId('card-asks').count()} open`);
    await page.locator('[data-testid=card-line][data-side=in]').click();
    await panel(page).waitFor();
    await still(page);
    // The nearest counties are named, each plant of a town has its own dot, and a road's number wears a sign.
    const on = await words(page);
    for (const c of ['Webster', 'Wright', 'Franklin', 'Boone', 'Story']) say(on.some((w) => w.startsWith(c)), `no county is named ${c}: ${on.join(', ')}`);
    say((await page.locator('.of-ground[data-kind=road]:not([data-sign])').evaluateAll((all) => all.filter((e) => /^\d+$/.test(e.textContent!)).length)) === 0, 'a road’s number stands bare');
    say(on.some((w) => /^80 km\s*at least /.test(w)), 'a ring with a county unpublished gives its sum as whole');
    // A figure opened from a figure goes back to it by its name.
    const scroller = page.locator('[data-testid=chain-panel] .overflow-y-auto');
    await panel(page).locator('[data-testid=figure][data-figure=others-50]').click();
    // The panel draws the next figure a moment after the press, so wait for its words before reading them.
    const heading = panel(page).locator('[data-heading]');
    await heading.filter({ hasText: '6 other ethanol plants' }).waitFor({ timeout: 5000 }).catch(() => {});
    say((await heading.innerText()) === '6 other ethanol plants', 'a list of plants is headed by a bare number');
    const rows = await page.getByTestId('input').evaluateAll((all) => all.map((e) => e.querySelector(':scope > span:not(.ch-swatch)')!.textContent!.split(':')[0]));
    say(rows.length === 6 && new Set(rows).size === 6, `two plants go by one name: ${rows.join(', ')}`);
    await page.getByTestId('input').first().click();
    await page.waitForFunction(() => /us-ethanol-plants/.test(window.location.hash));
    const back = page.getByTestId('figure-back');
    await back.filter({ hasText: '6 other ethanol plants' }).waitFor({ timeout: 5000 }).catch(() => {});
    say((await back.innerText()).trim() === '6 other ethanol plants', `back is called ${await back.innerText()}`);
    await page.getByTestId('figure-back').click();
    await page.getByTestId('figure-back').click();
    await page.getByTestId('chain-step').first().waitFor();
    // A view gone to by its name opens at its top.
    await scroller.evaluate((e) => (e.scrollTop = 600));
    await page.waitForTimeout(80);
    await page.locator('[data-testid=chain-view][data-view=markets]').click();
    await page.waitForFunction(() => window.location.hash.endsWith('/markets'));
    await page.locator('[data-testid=chain-view][data-view=supply]').click();
    await page.waitForFunction(() => window.location.hash.endsWith('/supply'));
    say((await scroller.evaluate((e) => e.scrollTop)) === 0, 'a view opens part-way down');
    await page.locator('[data-testid=chain-view][data-view=markets]').click();
    await page.waitForFunction(() => [...document.querySelectorAll('.of-shape-word')].some((e) => e.textContent!.startsWith('Stays in the Midwest'))).catch(() => { throw new Error('the place the stretches start from has no name'); });
    // The card gives the map back as it was.
    await page.getByTestId('back-to-card').click();
    await page.getByTestId('card-lines').waitFor();
    await still(page);
    const [a, b] = [cam!, (await page.getByTestId('atlas-map').getAttribute('data-cam'))!].map((c) => c.split(',').map(Number));
    say(Math.abs(Math.log2(a[2] / b[2])) < 0.01 && Math.hypot(a[0] - b[0], a[1] - b[1]) * a[2] < 3, `the map stood at ${a} and stands at ${b}`);
    return `the marks have their key, ${n} questions open, counties, twin plants and roads are told apart, every way back has the name of where it goes`;
  },
  /** A figure closes to where it was opened. */
  'closes-where-it-was': async (page) => {
    await view(page, '/site/jewell/markets');
    const scroller = page.locator('[data-testid=chain-panel] .overflow-y-auto');
    await scroller.evaluate((e) => (e.scrollTop = 0));
    await panel(page).locator('[data-testid=figure][data-figure=makes]').click();
    await page.getByTestId('figure-page').waitFor();
    await page.getByTestId('figure-back').click();
    await page.getByTestId('chain-line').first().waitFor();
    say((await scroller.evaluate((e) => e.scrollTop)) === 0, 'closing a figure lands somewhere else');
    return 'a figure closes to where it was opened';
  },
  'views-by-hand': async (page) => {
    await view(page, '/site/jewell/supply');
    await page.mouse.move(420, 420);
    const seen = ['supply'];
    for (let i = 0; i < 90 && seen[seen.length - 1] !== 'markets'; i++) {
      await page.mouse.wheel(0, 60);
      await page.waitForTimeout(30);
      const now = (await hash(page)).split('/')[3];
      if (now !== seen[seen.length - 1]) seen.push(now);
    }
    say(seen.join() === 'supply,industry,markets', `going out it went ${seen.join(', ')}`);
    const cam = await page.getByTestId('atlas-map').getAttribute('data-cam');
    await page.waitForTimeout(600);
    say((await page.getByTestId('atlas-map').getAttribute('data-cam')) === cam, 'the map moved after the hand had stopped');
    await page.getByTestId('chain-line').first().getByTestId('figure').first().click();
    await page.getByTestId('figure-page').waitFor();
    const over = await hash(page);
    await page.mouse.move(420, 420);
    for (let i = 0; i < 9; i++) {
      await page.mouse.wheel(0, -60);
      await page.waitForTimeout(20);
    }
    say((await hash(page)) === over, 'a zoom closed the figure somebody was reading');
    return 'a wheel goes from Supply through Industry to Markets with the address, the map rests where the hand left it, and an open figure stays';
  },
  'product-tabs': async (page) => {
    await view(page, '/site/jewell/markets');
    const seen: string[] = [];
    await page.locator('[data-testid=chain-tab][aria-selected=true]').focus();
    for (const [tab, title] of [['ddgs', 'Where the feed goes'], ['corn-oil', 'Where the corn oil goes'], ['co2', 'Where the carbon dioxide goes'], ['ethanol', 'Where the ethanol goes']] as const) {
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction((t) => document.activeElement?.getAttribute('data-tab') === t && document.activeElement.getAttribute('aria-selected') === 'true', tab);
      say((await panel(page).locator('[data-heading]').innerText()) === title, `${tab} is headed ${await panel(page).locator('[data-heading]').innerText()}`);
      seen.push(tab);
      if (tab === 'ddgs') {
        await still(page);
        await page.waitForTimeout(500);
        const on = await words(page);
        for (const w of ['South Korea', 'Colombia', 'Perote', 'Savannah']) say(on.some((x) => x.startsWith(w)), `the map lacks ${w}: ${on.join(', ')}`);
      }
    }
    const rows = await page.getByTestId('bar').evaluateAll((all) => all.map((e) => [Number(e.querySelector('.ch-bar-number')!.textContent), Number(getComputedStyle(e.querySelector('.ch-bar')!).getPropertyValue('--share'))]));
    const first = rows[0];
    say(rows.slice(0, 5).every(([n, share]) => Math.abs(n / first[0] - share) < 0.01), 'a bar’s length is no measure of its number');
    return `${seen.join(', ')} by the arrow keys, the nine places the owner names on the map, bars in proportion`;
  },
  'plants-sized': async (page) => {
    await view(page, '/site/jewell/industry');
    const bar = page.getByTestId('bar').first();
    const name = (await bar.innerText()).split(/,|\n/)[0];
    await bar.click();
    await page.getByTestId('figure-page').waitFor();
    const text = await page.getByTestId('figure-page').innerText();
    say(text.includes(name) && text.includes('US Energy Information Administration') && /1 January 2026/.test(text), `the largest plant opens to ${text.slice(0, 200)}`);
    const legend = await page.locator('[data-testid=legend-chain][data-as=dots]').innerText();
    say(/250 million gallons a year/.test(legend) && /EIA/.test(legend), `the key says ${legend}`);
    return `${name} opens to its row in the public list; the key gives the size of a dot`;
  },
  'nearest-places': async (page) => {
    await view(page, '/site/jewell/industry');
    const near = panel(page).getByTestId('nearest');
    const head = await near.innerText();
    for (const w of ['Nearest fuel ethanol plants', 'Straight-line distance to the middle of its town.', 'This plant’s point:']) say(head.includes(w), `the section lacks “${w}”`);
    const rows = (await near.getByRole('button').allInnerTexts()).map((t) => t.trim().split('\n'));
    const km = rows.map((r) => (r[r.length - 1] === 'under 1 km' ? 0 : Number(r[r.length - 1].replace(' km', ''))));
    say(rows.length === 5 && km.every((d, i) => Number.isFinite(d) && (!i || d >= km[i - 1])), `the rows are ${rows.map((r) => r.join(' ')).join(' | ')}`);
    await near.getByRole('button').first().click();
    await page.getByTestId('figure-page').waitFor();
    say(/figure=us-ethanol-plants%2F|figure=us-ethanol-plants\//.test(await hash(page)), `its address is ${await hash(page)}`);
    say((await panel(page).innerText()).includes(rows[0][0]), `${rows[0][0]} opens another entry`);
    await view(page, '/site/limeira/industry');
    await panel(page).locator('[data-heading]').filter({ hasText: 'Who makes pectin' }).waitFor();
    say((await near.count()) === 0, 'a view with no dots lists nearest places');
    // Here a bar above the section opens the same entry as each of its rows.
    await view(page, '/site/costa-pinto/industry');
    await near.getByRole('button').first().click();
    await page.getByTestId('figure-page').waitFor();
    await page.getByTestId('figure-back').click();
    await near.waitFor();
    say(await page.evaluate(() => !!document.activeElement?.closest('[data-testid=nearest]')), 'Back leaves the keyboard outside the nearest places');
    return `${rows.map((r) => r.join(' ')).join(', ')}; the first opens its entry`;
  },
  'back-keeps-the-way': async (page) => {
    // A figure opened from a figure: each press back goes one step, on the panel and in the browser.
    await view(page, '/site/sarina/markets');
    const side = () => panel(page).getByTestId('differs').getByTestId('figure');
    await side().filter({ hasText: '60 million litres' }).first().click();
    await page.getByTestId('figure-page').waitFor();
    const first = await hash(page);
    await side().filter({ hasText: '55 million litres' }).first().click();
    await page.waitForFunction((h) => window.location.hash !== `#${h}`, first);
    await page.getByTestId('figure-back').click();
    await page.waitForFunction((h) => window.location.hash === `#${h}`, first);
    await page.goBack();
    await page.getByTestId('chain-line').first().waitFor();
    say((await hash(page)) === '/site/sarina/markets', `the browser’s Back went to ${await hash(page)}`);
    // The map zoomed under a figure: its Back still closes to the view it names.
    await side().filter({ hasText: '60 million litres' }).first().click();
    await page.getByTestId('figure-page').waitFor();
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: /zoom in/i }).click();
      await still(page);
    }
    await page.getByTestId('figure-back').click();
    await page.getByTestId('chain-line').first().waitFor();
    await still(page);
    await page.waitForTimeout(350);
    say((await hash(page)) === '/site/sarina/markets', `after a zoom, Back went to ${await hash(page)}`);
    // The page of an entry in a list of places goes by the entry’s name.
    await view(page, '/site/sarina/supply');
    const row = panel(page).getByTestId('nearest').getByRole('button').first();
    const name = (await row.innerText()).split('\n')[0];
    await row.click();
    await page.getByTestId('figure-page').waitFor();
    const heading = await panel(page).locator('[data-heading]').innerText();
    say(heading === name, `${name} is headed ${heading}`);
    await page.getByTestId('figure-back').click();
    await page.goBack();
    await page.getByTestId('site-panel').or(page.getByTestId('atlas-map')).first().waitFor();
    say((await hash(page)) !== '/site/sarina/supply', 'after the panel’s Back the browser’s Back stays on the view');
    // Before the list came out, its places are counted and shown on asking.
    await view(page, '/site/jewell/supply?asof=2025-06-30');
    const near = panel(page).getByTestId('nearest');
    say((await near.getByTestId('held').innerText()).includes('Hidden: 5 places from later sources.'), `it says ${await near.innerText()}`);
    await near.getByTestId('held-show').click();
    await near.locator('[data-figure]').nth(4).waitFor();
    return `back from two figures reaches the view; ${name} heads its page; five places are held, then shown`;
  },
  'goods-keep-their-place': async (page) => {
    await page.setViewportSize({ width: 1024, height: 700 });
    await open(page, '/good');
    const lead = page.getByTestId('lead').filter({ hasText: /^Ethanol/ });
    const top = () => panel(page).getByTestId('lead').first().evaluate((e) => e.closest('[data-view]')!.parentElement!.scrollTop);
    await lead.scrollIntoViewIfNeeded();
    const was = await top();
    say(was > 0, 'Ethanol is in sight without scrolling');
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('href'));
    for (const back of [() => page.getByTestId('back-to-card').click(), () => page.goBack()]) {
      await lead.click();
      await page.getByTestId('back-to-card').filter({ hasText: 'Goods' }).waitFor();
      await back();
      await page.waitForFunction(() => window.location.hash === '#/good');
      await page.waitForFunction(() => document.activeElement?.getAttribute('href') === '#/good/ethanol').catch(async () => say(false, `the keyboard is on ${await focused()}`));
      say((await top()) === was, `the list came back at ${await top()}, and was left at ${was}`);
    }
    return `the list comes back at ${was} with the keyboard on Ethanol, by either Back`;
  },
  'card-three-lines': async (page) => {
    await open(page, '/site/jewell');
    await page.getByTestId('card-lines').waitFor();
    const sides = await page.getByTestId('card-line').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.side));
    say(sides.join() === 'in,made,out', `the card has ${sides.join()}`);
    const seen: string[] = [];
    for (const [side, v] of [['in', 'supply'], ['made', 'industry'], ['out', 'markets']] as const) {
      await page.goto('/#/site/jewell');
      const line = page.locator(`[data-testid=card-line][data-side=${side}]`);
      await line.waitFor();
      seen.push(((await line.innerText()).split('\n').find((t) => /\d/.test(t)) ?? '').trim());
      await line.click();
      await page.waitForFunction((x) => window.location.hash.endsWith(x), `/${v}`);
      await panel(page).waitFor();
    }
    return seen.join(' / ');
  },
  'every-view-stands': async (page) => {
    // Every view and every tab of every plant, one after another on a small screen: the address stays, and the page fits.
    await page.setViewportSize({ width: 1280, height: 800 });
    const seen: string[] = [];
    let first = true;
    for (const [site, tabs] of [['jewell', []], ['sarina', ['markets/dunder']], ['panipat', []], ['costa-pinto', ['markets/power']], ['limeira', ['markets/feed', 'markets/juice']]] as const)
      for (const at of ['supply', 'industry', 'markets', ...tabs]) {
        const to = `/site/${site}/${at}`;
        if (first) await open(page, to);
        else await page.evaluate((h) => (window.location.hash = h), to);
        first = false;
        await page.waitForTimeout(250);
        await still(page);
        await page.waitForTimeout(150);
        say((await hash(page)) === to, `${to} went to ${await hash(page)}`);
        const over = await panel(page).evaluate((p) => {
          const edge = p.getBoundingClientRect().right + 0.5;
          return [...p.querySelectorAll('*')].filter((e) => !e.closest('.sr-only') && e.getBoundingClientRect().right > edge).map((e) => `${e.tagName} ${e.textContent!.slice(0, 30)}`);
        });
        say(!over.length, `${to}: ${over[0]} runs past the panel`);
        const loose = await page.getByTestId('chain-line').evaluateAll((all) => all.filter((e) => !e.querySelector('[data-testid=figure], [data-testid=line-source]')).length);
        say(!loose, `${to}: ${loose} sentences open nothing`);
        seen.push(at);
      }
    return `${seen.length} views and tabs keep their address, stay inside the panel, and each sentence opens to something`;
  },
  'other-chains': async (page) => {
    const wants = {
      sarina: { panel: ['Where the molasses comes from', 'Cane crushed in each district', 'Burdekin'], key: 'A raw sugar mill', word: 'Proserpine' },
      panipat: { panel: ['Where the straw comes from', 'Haryana’s rice straw', 'Fed to animals', 'Rice cut'], key: 'The area a buyer gathers from', word: 'Pehowa' },
      'costa-pinto': { panel: ['Where the bagasse comes from', 'What a full year would take', 'Who else wants it'], key: 'Piracicaba, the municipality', word: null },
      limeira: { panel: ['Where the peel comes from', 'Where Brazil’s oranges went', 'Who else wants the peel', 'When a plant like this could run'], key: 'A town that grows many oranges', word: 'Casa Branca' },
    };
    const out: string[] = [];
    for (const [site, w] of Object.entries(wants)) {
      await view(page, `/site/${site}/supply`);
      const text = await panel(page).innerText();
      for (const x of w.panel) say(text.includes(x), `${site}: the panel lacks “${x}”`);
      const keys = (await page.getByTestId('legend-chain').allInnerTexts()).join(' | ');
      say(keys.includes(w.key), `${site}: the key says ${keys}`);
      if (w.word) await wordAt(page, w.word);
      out.push(keys.split(/[\n|]/)[0].trim());
    }
    await view(page, '/site/costa-pinto/supply');
    const guess = panel(page).locator('[data-testid=chain-line][data-mark=if]').first();
    await guess.getByTestId('figure').nth(1).click();
    await page.getByTestId('figure-page').waitFor();
    const opened = await page.getByTestId('figure-page').innerText();
    for (const x of ['USDA', 'litres', '30']) say(opened.includes(x), `the figure that rests on an assumption lacks “${x}”`);
    return `each plant’s own key: ${out.join('; ')}`;
  },
  'chain-keys': async (page) => {
    await view(page, '/site/jewell/supply');
    const first = page.getByTestId('chain-line').first().getByTestId('figure').first();
    const key = await first.getAttribute('data-figure');
    await first.focus();
    await page.keyboard.press('Enter');
    await page.getByTestId('figure-page').waitFor();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-heading'));
    await page.keyboard.press('Escape');
    await page.getByTestId('chain-step').first().waitFor();
    await page.waitForFunction((k) => document.activeElement?.getAttribute('data-figure') === k, key);
    await page.keyboard.press('Escape');
    await page.getByTestId('card-lines').waitFor();
    return 'Enter opens a figure and gives it the focus, Escape gives it back to the number, and once more goes to the card';
  },
  'chain-offline': async (page) => {
    await page.route('**/api/**', (r) => r.abort());
    await open(page, '/site/jewell/markets');
    await page.getByTestId('chain-line').first().waitFor();
    await page.getByTestId('stat').or(page.getByTestId('bar')).first().click();
    await page.getByTestId('figure-page').waitFor();
    return 'with the service away the chain opens, and a figure opens to its table';
  },
  'chain-missing': async (page) => {
    // The files of the chain cannot be read: the plant and its own documents stand as they did.
    await page.route(/us-ethanol-plants-[\w-]+\.js/, (r) => r.abort());
    await open(page, '/site/jewell/supply');
    await page.getByTestId('site-panel').waitFor();
    say((await page.getByTestId('site-panel').innerText()).includes('Jewell'), 'the plant is gone with its chain');
    return 'the plant’s own card stands in its place';
  },
};
