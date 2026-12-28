// The record of a plant in a person's hands: as it was on a day, asked about alongside a figure, and taken away as
// one file.
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';

const say = (ok: unknown, words: string) => {
  if (!ok) throw new Error(words);
};
const t = (page: Page, id: string) => page.getByTestId(id);
async function open(page: Page, where: string, till: string) {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${where}`);
  await t(page, till).first().waitFor();
}
const count = (page: Page, id: string) => t(page, id).count();
/** A question raised on the figure that stands open. */
async function ask(page: Page, words: string) {
  await t(page, 'question-raise').click();
  await t(page, 'question-words').fill(words);
  await t(page, 'question-keep').click();
  await t(page, 'question').filter({ hasText: words }).waitFor();
}

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'as-of-holds': async (page) => {
    await open(page, '/site/jewell/supply', 'chain-view');
    const now = await count(page, 'figure');
    say(!(await count(page, 'held')), 'something is held back today');
    await t(page, 'asof-open').click();
    say((await t(page, 'asof').getAttribute('data-day')) === 'today', 'it opens on another day than today');
    say((await count(page, 'figure')) === now, 'opening the control held something back');
    await t(page, 'asof-day').fill('2026-01-31');
    await t(page, 'held').first().waitFor();
    const then = await count(page, 'figure');
    say(then < now, `${then} figures stand on the day, ${now} today`);
    // One part gives up what it holds when asked, and the others keep theirs.
    const helds = await count(page, 'held');
    await t(page, 'held-show').first().click();
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid=held]').length === n - 1, helds);
    say((await count(page, 'figure')) + (await count(page, 'stat')) >= then, 'showing took something away');
    await t(page, 'asof-after').click();
    const next = await t(page, 'asof').getAttribute('data-day');
    say(next! > '2026-01-31', `the next document came out on ${next}`);
    await t(page, 'asof-today').click();
    await page.waitForFunction(() => !document.querySelector('[data-testid=held]'));
    say((await count(page, 'figure')) === now, 'today came back with something missing');
    return `${then} figures stood on 31 January, ${now} stand today, and each part gives up its own`;
  },
  'as-of-link': async (page) => {
    await open(page, '/site/jewell/supply?figure=corn-50&asof=2026-01-01', 'figure-page');
    await t(page, 'came-after').waitFor();
    say((await t(page, 'came-after').innerText()).includes('It came out after 1 January 2026'), await t(page, 'came-after').innerText());
    await open(page, '/case/costa-pinto?asof=2024-01-01', 'case-page');
    say((await t(page, 'asof').getAttribute('data-day')) === '2024-01-01', 'the day of the address was lost');
    const later = Number(await t(page, 'held').first().getAttribute('data-later'));
    say(later > 0, 'the case page holds nothing back');
    say(!(await count(page, 'case-operator')) && (await page.getByText(/operator’s name/).count()) > 0, 'a name learnt from a later document stands on an earlier day');
    // The day stays as a person walks, and a reload keeps it.
    await page.goto('/#/site/costa-pinto/markets');
    await t(page, 'asof').waitFor();
    await page.reload();
    await t(page, 'asof').waitFor();
    say((await t(page, 'asof').getAttribute('data-day')) === '2024-01-01', 'a reload lost the day');
    return `a link carries its day, the page holds ${later} later statements back, and the day stays on the way`;
  },
  'as-of-map': async (page) => {
    await open(page, '/site/jewell/supply', 'chain-view');
    const words = () => page.locator('.of-shape-word').count();
    await page.waitForFunction(() => document.querySelectorAll('.of-shape-word').length > 3);
    const now = await words();
    await t(page, 'asof-open').click();
    await t(page, 'asof-day').fill('2020-01-01');
    await page.waitForFunction(() => !document.querySelector('.of-shape-word'));
    await t(page, 'map-day').waitFor();
    say((await t(page, 'map-day').innerText()).includes('1 January 2020'), await t(page, 'map-day').innerText());
    await t(page, 'asof-today').click();
    await page.waitForFunction(() => document.querySelectorAll('.of-shape-word').length > 3);
    say(!(await count(page, 'map-day')), 'the map still names a day');
    return `${now} words on the map today, none on a day before their table came out, and the map says which day it shows`;
  },
  'question-kept': async (page) => {
    await open(page, '/site/jewell/supply?figure=corn-50', 'questions');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const sent: string[] = [];
    page.on('request', (r) => r.method() !== 'GET' && sent.push(`${r.method()} ${r.url()}`));
    const words = 'Do all six counties sell to this plant?';
    await ask(page, words);
    await t(page, 'question-copy').click();
    await page.getByText('Copied.').waitFor();
    const message = await page.evaluate(() => navigator.clipboard.readText());
    say(message.includes(words) && message.includes('Address in openFerment: #/site/jewell/supply?figure=corn-50') && message.includes('It rests on:') && message.includes('USDA'), `the message reads ${message}`);
    const link = new URL((await t(page, 'question-send').getAttribute('href'))!);
    say(link.host === 'github.com' && link.searchParams.get('body')!.includes(words), `the link goes to ${link.host}`);
    await t(page, 'figure-back').click();
    await t(page, 'all-questions').waitFor();
    say(await page.locator('[data-asked]').count(), 'the figure carries no mark');
    await page.reload();
    await t(page, 'all-questions').getByRole('button').first().click();
    await t(page, 'question').waitFor();
    await t(page, 'question-remove').click();
    await page.waitForFunction(() => !document.querySelector('[data-testid=question]'));
    say(!sent.length, `raising a question sent ${sent.join()}`);
    return 'a question stands beside its figure over a reload, leaves as a message its writer sends, and nothing went out by itself';
  },
  'question-in-study': async (page) => {
    // A study of the plant, made as a person makes one, takes the question; the map reads it back from the service.
    const name = `Asked of ${Math.random().toString(36).slice(2, 8)}`;
    await open(page, '/case/jewell', 'start-study');
    await t(page, 'start-study').click();
    await t(page, 'study-name').fill(name);
    await t(page, 'study-make').click();
    const field = t(page, 'ask-name-field');
    await field.waitFor();
    await field.fill('Ada Atlas');
    await t(page, 'ask-name-save').click();
    await page.waitForFunction(() => /^#\/p\/[^/]+$/.test(window.location.hash));
    const project = decodeURIComponent(new URL(page.url()).hash.slice('#/p/'.length));
    await t(page, 'workspace').or(t(page, 'first-run')).first().waitFor();
    await page.goto('/#/site/jewell/supply?figure=corn-50');
    await t(page, 'questions').waitFor();
    const words = `What did they buy in ${name.slice(9)}?`;
    await ask(page, words);
    await t(page, 'question-study').filter({ hasText: name }).click();
    await page.locator(`[data-testid=question][data-study="${project}"]`).waitFor();
    await page.evaluate(() => localStorage.removeItem('openferment-map-questions'));
    await page.reload();
    const mine = page.locator(`[data-testid=question][data-study="${project}"]`);
    await mine.waitFor();
    say((await mine.innerText()).includes(words) && (await mine.innerText()).includes(`Kept in the study ${name}`), await mine.innerText());
    const state = (await (await page.request.get('/api/state', { headers: { 'X-OpenFerment-Project': project } })).json()) as { questions: { words: string; by: string }[] };
    say(state.questions.length === 1 && state.questions[0].words === words && state.questions[0].by === 'Ada Atlas', JSON.stringify(state.questions));
    await mine.getByTestId('question-remove').click();
    await mine.waitFor({ state: 'detached' });
    return 'a question moves into a study, the map reads it back from the service, and it leaves when its writer says so';
  },
  'case-taken-away': async (page) => {
    await open(page, '/site/jewell', 'take-away');
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 45_000 }), t(page, 'take-away').click()]);
    say(/^jewell-case-\d{4}-\d\d-\d\d\.html$/.test(file.suggestedFilename()), file.suggestedFilename());
    const at = `${await file.path()}`;
    const size = readFileSync(at).length;
    say(size < 4_000_000, `the file weighs ${size}`);
    // It opens from a disk with the network gone.
    const alone = await page.context().newPage();
    const out: string[] = [];
    alone.on('request', (r) => !r.url().startsWith('file:') && !r.url().startsWith('blob:') && out.push(r.url()));
    alone.on('pageerror', (e) => out.push(e.message));
    await alone.context().setOffline(true);
    try {
      await alone.goto('about:blank');
      await alone.setContent(readFileSync(at, 'utf8'));
      const seen = await alone.evaluate(() => ({
        pictures: document.querySelectorAll('figure svg').length,
        units: document.querySelectorAll('#model details').length,
        lost: [...document.querySelectorAll('a[href^="#"]')].filter((a) => !document.getElementById(decodeURIComponent(a.getAttribute('href')!.slice(1)))).length,
        tables: Object.keys((JSON.parse(document.getElementById('case')!.textContent!) as { tables: object }).tables).length,
      }));
      say(seen.pictures >= 4 && !seen.lost && seen.tables > 5, JSON.stringify(seen));
      say(!out.length, `it called out: ${out.join()}`);
      return `one file of ${Math.round(size / 1000)} kB with ${seen.pictures} pictures and ${seen.tables} tables opens with the network gone${seen.units ? ', the model’s record in it' : ''}`;
    } finally {
      await alone.context().setOffline(false);
      await alone.close();
    }
  },
};
