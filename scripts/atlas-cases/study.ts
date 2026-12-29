// A name asked where something is signed, a study started from a place and found again, and the way between a sheet and
// the map.
import type { Locator, Page } from 'playwright';
import type { Project } from '../../src/lib/project';
import type { ContextRecord } from '../../src/lib/contexts';
import { EDITION, SITES } from '../../src/atlas/sites';
import { editionWords } from '../../src/lib/studyPlaces';

const ADA = 'Ada Atlas';
const t = (page: Page, id: string) => page.getByTestId(id);
const need = (ok: unknown, words: string) => {
  if (!ok) throw new Error(words);
};
const focused = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid ?? document.activeElement?.id ?? '');
const short = () => Math.random().toString(36).slice(2, 8);
const opened = async (page: Page) => {
  await page.waitForFunction(() => /^#\/p\/[^/]+$/.test(window.location.hash));
  return decodeURIComponent(new URL(page.url()).hash.slice('#/p/'.length));
};
const projects = async (page: Page) => (await (await page.request.get('/api/projects')).json()) as Project[];
const named = async (page: Page, name: string) => (await projects(page)).filter((p) => p.name === name);
const siteOf = async (page: Page, project: string) => {
  const state = (await (await page.request.get('/api/state', { headers: { 'X-OpenFerment-Project': project } })).json()) as { contexts: ContextRecord[] };
  need(state.contexts.length === 1, `the study keeps ${state.contexts.length} records of its surroundings`);
  return state.contexts[0];
};
const sign = async (page: Page, name = ADA) => {
  await t(page, 'ask-name-field').fill(name);
  await t(page, 'ask-name-save').click();
};
/** Everything written to the service, in order. */
const writes = (page: Page) => {
  const all: string[] = [];
  page.on('request', (r) => r.method() !== 'GET' && r.url().includes('/api/') && all.push(`${r.method()} ${new URL(r.url()).pathname}`));
  return all;
};
const settled = async (page: Page, what: Locator) => {
  let was = '';
  for (let i = 0; i < 60; i += 1) {
    const now = JSON.stringify(await what.boundingBox());
    if (now === was) return;
    was = now;
    await page.waitForTimeout(100);
  }
};

/** A drawing of three units, held as words of software: no name or figure of a plant is in it. */
const DRAWING = {
  metadata: { sff_version: '0.2.4', TEA_currency: 'USD', TEA_year: 2020, process_simulator: { name: 'check', version: '1' }, feedstocks: [{ display_name: 'in', stream_id: 'in' }], products: [{ display_name: 'out', stream_id: 'out' }] },
  quantity_units_global: { mass_flow: { aliases: ['total_mass_flow'], quantity_units: 'kg/hr' } },
  units: ['A1', 'B1', 'C1'].map((id) => ({ id, unit_type: 'Mixer' })),
  streams: [
    ['in', 'None', 'A1'],
    ['a', 'A1', 'B1'],
    ['b', 'B1', 'C1'],
    ['out', 'C1', 'None'],
  ].map(([id, from, to]) => ({ id, source_unit_id: from, sink_unit_id: to, stream_properties: { total_mass_flow: 1 } })),
  chemicals: [],
  utilities: {},
};
async function drawn(page: Page): Promise<string> {
  const made = await page.request.post('/api/projects', { data: { name: `A drawing ${short()}`, by: ADA } });
  const { id } = (await made.json()) as Project;
  const kept = await page.request.post('/api/flowsheets/import', {
    headers: { 'X-OpenFerment-Project': id },
    multipart: { by: ADA, file: { name: 'drawing.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(DRAWING)) } },
    timeout: 50_000,
  });
  need(kept.ok(), `the drawing was refused: ${await kept.text()}`);
  return id;
}
/** Where every unit's tag is on the glass, what is chosen, and what holds the keyboard. */
const stands = (page: Page) =>
  page.evaluate(() => ({
    at: Object.fromEntries(
      [...document.querySelectorAll<SVGGElement>('[data-testid=sheet-unit]')].map((g) => {
        const r = g.querySelector('.of-tag rect')!.getBoundingClientRect();
        return [g.dataset.unit!, [r.x, r.y, r.width] as const];
      }),
    ),
    panel: (document.querySelector('[data-testid=unit-panel]') as HTMLElement | null)?.dataset.unit ?? null,
    camera: document.querySelector('[data-testid=sheet-canvas] svg > g')?.getAttribute('transform') ?? null,
  }));

export const cases: Record<string, (page: Page) => Promise<string>> = {
  async 'name-cancelled'(page) {
    const sent = writes(page);
    await page.goto('/#/site/' + SITES[0].id);
    await t(page, 'start-study').click();
    await t(page, 'study-notes').fill('Typed before any name');
    await t(page, 'study-name').fill('A study with no keeper');
    await t(page, 'study-make').click();
    await t(page, 'ask-name').getByText('Your name appears on records you save. Anyone with access to the project can see it. This browser remembers it.').waitFor();
    need((await focused(page)) === 'ask-name-field', 'the keyboard is elsewhere than in the name');
    // An empty name is said to be missing, and stays asked.
    await page.keyboard.press('Enter');
    await t(page, 'ask-name').getByRole('alert').getByText(/Enter a name/).waitFor();
    await t(page, 'ask-name-cancel').click();
    await t(page, 'ask-name').waitFor({ state: 'detached' });
    need((await t(page, 'study-name').inputValue()) === 'A study with no keeper' && (await t(page, 'study-notes').inputValue()) === 'Typed before any name', 'what was typed is gone');
    await page.waitForFunction(() => (document.activeElement as HTMLElement).dataset.testid === 'study-make');
    // Escape answers the question only; the form under it stays.
    await page.keyboard.press('Enter');
    await t(page, 'ask-name').waitFor();
    await page.keyboard.press('Escape');
    await t(page, 'ask-name').waitFor({ state: 'detached' });
    need(await t(page, 'start-study-form').isVisible(), 'Escape closed the form too');
    await page.keyboard.press('Escape');
    await t(page, 'start-study-form').waitFor({ state: 'detached' });
    await page.waitForFunction(() => (document.activeElement as HTMLElement).dataset.testid === 'start-study');
    need(!sent.length, `a cancelled name sent ${sent.join(', ')}`);
    // Going on without one: search, read and look at the projects.
    await t(page, 'my-projects').click();
    await page.locator('#new-project-name').fill('Carried on');
    need((await page.getByRole('dialog').count()) === 0, 'something asks again by itself');
    return 'the notes, the name of the study and the keyboard stayed, nothing was sent, and the person went on';
  },

  async 'study-and-back'(page) {
    const [one, two] = SITES;
    const form = t(page, 'start-study-form');
    const at = (hash: string) => page.waitForFunction((h) => location.hash === h, hash);
    await page.goto(`/#/case/${one.id}`);
    await page.goto(`/#/case/${two.id}`);
    await t(page, 'start-study').click();
    await t(page, 'study-name').fill('Typed for the second');
    await t(page, 'study-notes').fill('Its notes');
    await page.goBack();
    await at(`#/case/${one.id}`);
    await form.waitFor({ state: 'detached' });
    // The first site's dialog is its own, and the second's comes back as it was left.
    await t(page, 'start-study').click();
    need((await t(page, 'study-name').inputValue()) === `${one.name} study` && (await t(page, 'study-notes').inputValue()) === '', 'one site’s words stand in another’s dialog');
    await page.goForward();
    await at(`#/case/${two.id}`);
    await form.waitFor({ state: 'detached' });
    await t(page, 'start-study').click();
    need((await t(page, 'study-name').inputValue()) === 'Typed for the second' && (await t(page, 'study-notes').inputValue()) === 'Its notes', 'what was typed is gone');
    // Called off at the name, over a page that has moved, it closes too.
    await t(page, 'study-make').click();
    await t(page, 'ask-name').waitFor();
    await page.goBack();
    await at(`#/case/${one.id}`);
    await t(page, 'ask-name').waitFor({ state: 'detached' });
    await form.waitFor({ state: 'detached' });
    // A save under way is left alone, and leads to what it made.
    await page.goForward();
    await at(`#/case/${two.id}`);
    await t(page, 'start-study').click();
    const called = `Kept through Back ${short()}`;
    await t(page, 'study-name').fill(called);
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route('**/api/state/contexts/*', async (r) => {
      if (r.request().method() === 'PUT') await held;
      await r.fallback();
    });
    await t(page, 'study-make').click();
    await sign(page);
    await form.getByText('Creating…').waitFor();
    await page.goBack();
    await at(`#/case/${one.id}`);
    need(await form.isVisible(), 'the dialog left while its study was being made');
    release();
    const id = await opened(page);
    need((await named(page, called)).length === 1 && (await siteOf(page, id)).reference?.site === two.id, 'the study was made twice, or of another site');
    // Made, it is done with: the next one here starts afresh.
    await page.goto(`/#/case/${two.id}`);
    await t(page, 'start-study').click();
    need((await t(page, 'study-notes').inputValue()) === '', 'the study made comes back as a draft');
    return 'Back closes the dialog, each site keeps what was typed for it, and a study being made goes on to its end';
  },

  /** What a person presses while a study is on its way, and what is said when only the answer is lost. */
  async 'study-holds'(page) {
    const called = `Held ${short()}`;
    const form = t(page, 'start-study-form');
    await page.goto(`/#/case/${SITES[2].id}`);
    await t(page, 'start-study').click();
    await t(page, 'study-name').fill(called);
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    let posts = 0;
    // The service makes the project, and its answer never comes.
    await page.route('**/api/projects', async (r) => {
      if (r.request().method() !== 'POST' || posts++) return r.fallback();
      await held;
      await r.fetch();
      await r.abort();
    });
    await t(page, 'study-make').click();
    await sign(page);
    await form.getByText('Creating…').waitFor();
    await page.keyboard.press('Escape');
    need(await form.isVisible(), 'Escape closed the form while its study was being made');
    need(await form.getByRole('button', { name: 'Close' }).isDisabled(), 'the form can be closed while its study is being made');
    release();
    await t(page, 'study-problem').waitFor();
    const said = await t(page, 'study-problem').innerText();
    need((await named(page, called)).length === 1 && /may already exist/.test(said) && !/was not created/.test(said), `the project stands, and it says “${said}”`);
    need(await t(page, 'study-name').isDisabled(), 'the name can change while it may be kept');
    await t(page, 'study-make').click();
    const id = await opened(page);
    need((await named(page, called)).length === 1 && (await siteOf(page, id)).reference?.site === SITES[2].id, 'the second press made another');
    return `Escape and the close button wait for a study being made, and a lost answer reads “${said}”`;
  },

  /** Escape goes back one layer, and what was typed for a point outlives a change of the point. */
  async 'point-again'(page) {
    await page.goto('/#/');
    await t(page, 'place-a-study').click();
    await t(page, 'place-search').fill('lagos');
    await t(page, 'place-hits').getByRole('button').first().click();
    await t(page, 'place-use').click();
    await t(page, 'study-name').fill('A field of cane');
    await t(page, 'study-notes').fill('Its notes');
    await page.keyboard.press('Escape');
    await t(page, 'place-study').waitFor();
    need(/\d° N/.test(await t(page, 'place-position').innerText()), 'the point chosen is gone');
    await t(page, 'place-use').click();
    need((await t(page, 'study-name').inputValue()) === 'A field of cane' && (await t(page, 'study-notes').inputValue()) === 'Its notes', 'what was typed is gone');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await t(page, 'start-study-layer').waitFor({ state: 'detached' });
    return 'Escape gives back the point, then the map, and the words typed stand';
  },

  /** One place a study: a second window learns of the first one's, and moving it keeps the only record. */
  async 'place-moves'(page) {
    const made = await page.request.post('/api/projects', { data: { name: `Two windows ${short()}`, by: ADA } });
    const { id } = (await made.json()) as Project;
    const other = await page.context().newPage();
    const choose = async (p: Page, words: string) => {
      await t(p, 'place-search').fill(words);
      await t(p, 'place-hits').getByRole('button').first().click();
      await t(p, 'place-use').click();
    };
    for (const p of [page, other]) {
      await p.goto(`/#/p/${id}/map`);
      await t(p, 'place-this-study').click();
    }
    await choose(page, '-12.5, 130.25');
    await t(page, 'study-place-name').fill('First place');
    await t(page, 'study-make').click();
    await sign(page);
    await t(page, 'start-study-form').waitFor({ state: 'detached' });
    await choose(other, '10, 20');
    await t(other, 'study-make').click();
    // The name was given in this browser a moment ago, and this window may have read it already.
    await t(other, 'ask-name').or(t(other, 'study-problem')).first().waitFor();
    if (await t(other, 'ask-name').isVisible()) await sign(other);
    await t(other, 'study-problem').getByText(/already has a location: First place/).waitFor();
    const first = await siteOf(page, id);
    need(first.name === 'First place', `the second window wrote over it: ${first.name}`);
    await other.close();
    await t(page, 'own-panel').getByTestId('move-place').click();
    await choose(page, '41, -93');
    await t(page, 'study-place-name').fill('Second place');
    await t(page, 'study-preview').getByText(/The current location, First place, will be replaced/).waitFor();
    await t(page, 'study-make').click();
    await t(page, 'start-study-form').waitFor({ state: 'detached' });
    await t(page, 'own-panel').getByText(/Second place/).first().waitFor();
    const now = await siteOf(page, id);
    need(now.id === first.id && now.latitude === 41 && now.longitude === -93, `it keeps ${JSON.stringify(now)}`);
    const listed = ((await (await page.request.get('/api/places')).json()) as { projectId: string }[]).filter((p) => p.projectId === id);
    need(listed.length === 1, `${listed.length} places for one study`);
    return 'a second window is told of the place kept in the first, and the place moves within its one record';
  },

  /** A study saved under an earlier edition of the sites, whose point has been read again since. */
  async 'older-edition'(page) {
    const site = SITES[0];
    const made = await page.request.post('/api/projects', { data: { name: `Earlier edition ${short()}`, by: ADA } });
    const { id, name } = (await made.json()) as Project;
    const at = '2026-01-01T00:00:00Z';
    const record = { id: 'site-then', kind: 'site', name: site.name, latitude: site.position.latitude + 0.02, longitude: site.position.longitude - 0.03, span: null, readings: [], note: null, standing: 'assumed', by: ADA, at, source: 'An earlier edition', sourceUrl: null, date: null, scope: null, reference: { site: site.id, edition: '2026-01-01' } };
    const kept = await page.request.put('/api/state/contexts/site-then', { headers: { 'X-OpenFerment-Project': id }, data: { value: record, by: ADA } });
    need(kept.ok(), `the record was refused: ${await kept.text()}`);
    // One site on the map, with the study under it.
    await page.goto(`/#/site/${site.id}`);
    await t(page, 'site-panel').getByRole('link', { name }).waitFor();
    need((await t(page, 'atlas-map').getByRole('button', { name: new RegExp(`^${site.name}`) }).count()) === 1, 'the site stands twice on the map');
    // The study's own map keeps the point it was started from, and says that the sites have moved on.
    await page.goto(`/#/p/${id}/map`);
    const own = t(page, 'own-panel');
    await own.getByText(/one of the reference sites of 1 January 2026/).waitFor();
    await own.getByText(/have a newer edition\. This study still uses the earlier one/).waitFor();
    await own.getByText(`${record.latitude.toFixed(4)}° N`).waitFor();
    const now = await siteOf(page, id);
    need(now.latitude === record.latitude && now.longitude === record.longitude && now.reference?.edition === '2026-01-01', `reading it moved it: ${JSON.stringify(now)}`);
    return 'one site on the map, the study listed under it, and its point and its edition as they were kept';
  },

  async 'example-model'(page) {
    const called = `Example ${short()}`;
    await page.goto(`/#/case/${SITES[0].id}`);
    await t(page, 'explore-example').click();
    const form = t(page, 'open-example');
    await form.getByText(new RegExp(`not linked to ${SITES[0].name}`)).waitFor();
    await page.keyboard.press('Escape');
    await form.waitFor({ state: 'detached' });
    need(await t(page, 'explore-example').evaluate((e) => e === document.activeElement), 'the keyboard is not back on the button');
    await t(page, 'explore-example').click();
    await t(page, 'example-name').fill(called);
    await t(page, 'example-open').click();
    await sign(page);
    const id = await opened(page);
    await t(page, 'first-run-go').waitFor();
    need((await named(page, called)).length === 1, 'the example made more than one project');
    const kept = ((await (await page.request.get('/api/places')).json()) as { projectId: string }[]).some((p) => p.projectId === id);
    need(!kept, 'the example was given a place');
    // Its name finds it from the map.
    await page.goto('/#/');
    await t(page, 'atlas-find').fill(called);
    await t(page, 'find-project').getByText(called).waitFor();
    await page.keyboard.press('Enter');
    need((await opened(page)) === id, 'the search opened another project');
    return 'two presses from a plant’s page to the example, ready to run and tied to no place, and found by its name from the map';
  },

  /** A double press counts once where the first one brought something new under the finger. */
  async 'double-press'(page) {
    const twice = async (what: Locator) => {
      await what.scrollIntoViewIfNeeded();
      const b = (await what.boundingBox())!;
      await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2, { delay: 40 });
    };
    for (const size of [{ width: 390, height: 844 }, { width: 1024, height: 640 }]) {
      await page.setViewportSize(size);
      await page.goto('/#/site/sarina');
      await settled(page, t(page, 'site-panel'));
      await twice(page.getByRole('link', { name: 'Compare sites' }));
      await page.waitForTimeout(500);
      need(new URL(page.url()).hash === '#/compare/sarina', `at ${size.width} Compare sites led to ${new URL(page.url()).hash}`);
      await page.goto('/#/');
      await t(page, 'place-a-study').click();
      await t(page, 'place-search').fill('lagos');
      await t(page, 'place-hits').getByRole('button').first().click();
      await settled(page, t(page, 'place-chosen'));
      await twice(t(page, 'place-use'));
      await page.waitForTimeout(500);
      need(await t(page, 'start-study-form').isVisible(), `at ${size.width} the second press closed the form`);
      await page.goto('/#/projects');
    }
    return 'a double press on Compare sites and on Use this point does what one does, on a phone and at 1024 by 640';
  },

  async 'study-unread'(page) {
    for (const site of SITES) {
      await page.goto(`/#/case/${site.id}`);
      await t(page, 'start-study').click();
      const says = (await t(page, 'study-preview').getByText('That document could not be opened').count()) > 0;
      need(says === (site.position.review !== 'read in the document'), `${site.name}: the dialog ${says ? 'warns of' : 'keeps quiet about'} its document`);
      await page.keyboard.press('Escape');
      await t(page, 'start-study-form').waitFor({ state: 'detached' });
    }
    return 'the dialog says of a point whose document stayed closed that nobody has checked it';
  },

  async 'name-saved'(page) {
    const sent = writes(page);
    const called = `Kept at once ${short()}`;
    await page.goto('/#/projects');
    await page.locator('#new-project-name').fill(called);
    await page.keyboard.press('Enter');
    await t(page, 'ask-name').waitFor();
    // A second press while the name is asked makes nothing more.
    await page.evaluate(() => document.querySelector<HTMLFormElement>('[data-testid=new-project]')!.requestSubmit());
    await sign(page);
    const id = await opened(page);
    const made = await named(page, called);
    need(made.length === 1 && made[0].id === id && made[0].createdBy === ADA, `made ${JSON.stringify(made)}`);
    need(sent.filter((s) => s === 'POST /api/projects').length === 1, `sent ${sent.join(', ')}`);
    await t(page, 'first-run').waitFor();
    // The browser remembers it: the next thing kept asks nothing.
    await page.goto('/#/projects');
    const again = `And again ${short()}`;
    await page.locator('#new-project-name').fill(again);
    await page.keyboard.press('Enter');
    await page.waitForFunction((was) => /^#\/p\//.test(location.hash) && !location.hash.includes(was), id);
    need((await named(page, again))[0]?.createdBy === ADA, 'the second project is in another name');
    return 'the pressed project was made once, in the name given, and the next asked for none';
  },

  async 'study-from-a-site'(page) {
    const site = SITES[0];
    const called = `Mill study ${short()}`;
    await page.goto(`/#/site/${site.id}`);
    await t(page, 'start-study').click();
    const preview = t(page, 'study-preview');
    await preview.getByText(/No facility model is included/).waitFor();
    await preview.getByText(`one of the ${editionWords(EDITION)}`).first().waitFor();
    await t(page, 'study-name').fill(called);
    await preview.getByText(new RegExp(called)).waitFor();
    await t(page, 'study-notes').fill('What the yield rests on');
    // The site's record fails once: the page says what stands made, and the next press goes on with it.
    let failed = 0;
    await page.route('**/api/state/contexts/*', (r) => (r.request().method() === 'PUT' && !failed++ ? r.abort() : r.fallback()));
    await t(page, 'study-make').click();
    await sign(page);
    await t(page, 'study-problem').waitFor();
    const said = (await t(page, 'study-problem').innerText()).replace(/\s+/g, ' ');
    need(said.includes(`${called} was created`), `it says ${said}`);
    need((await named(page, called)).length === 1, 'the project it speaks of is missing');
    await t(page, 'study-make').click();
    const id = await opened(page);
    need((await named(page, called)).length === 1, 'a second press made a second project');
    const kept = await siteOf(page, id);
    need(kept.reference?.site === site.id && kept.reference.edition === EDITION && kept.standing === 'assumed' && kept.by === ADA && kept.kind === 'site', `it keeps ${JSON.stringify(kept)}`);
    need(kept.latitude === site.position.latitude && !!kept.sourceUrl && kept.sourceUrl === site.sources.find((s) => s.id === site.position.source)?.url, 'the place or its document is another');
    const first = t(page, 'first-run');
    await first.getByText(/represents no specific facility/).waitFor();
    await page.getByText(new RegExp(`Refers to ${site.name}`)).waitFor();
    // Back to the map in one press, and found there, among the projects, and after a reload.
    await t(page, 'mark').click();
    await t(page, 'atlas-map').waitFor();
    await page.reload();
    await t(page, 'resume').getByText(called).waitFor();
    await page.goto(`/#/site/${site.id}`);
    await t(page, 'site-panel').getByRole('link', { name: called }).click();
    need((await opened(page)) === id, 'the site leads to another study');
    await page.goto('/#/projects');
    await t(page, 'home-project').filter({ hasText: called }).waitFor();
    return 'one private project and one assumed place, made over a failure in two presses, found on the map, by its site and among the projects after a reload';
  },

  async 'study-at-a-point'(page) {
    const called = `A field ${short()}`;
    await page.goto('/#/');
    await t(page, 'place-a-study').click();
    await t(page, 'place-search').fill('lagos');
    await t(page, 'place-hits').getByRole('button').first().click();
    const found = await t(page, 'place-position').innerText();
    await settled(page, t(page, 'place-chosen'));
    await page.waitForTimeout(700);
    // A press on the map takes that very point.
    const glass = (await t(page, 'place-study').getByTestId('atlas-map').boundingBox())!;
    const [x, y] = [glass.x + glass.width * 0.62, glass.y + glass.height * 0.3];
    await page.mouse.click(x, y);
    await page.waitForFunction((was) => document.querySelector('[data-testid=place-position]')?.textContent !== was, found);
    const mark = await t(page, 'place-study').getByRole('button', { name: /Your point/ }).evaluate((e) => {
      const r = (e.querySelector('svg') ?? e).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    need(Math.hypot(mark.x - x, mark.y - y) < 12, `pressed ${x}, ${y}, and the mark stands at ${JSON.stringify(mark)}`);
    const point = await t(page, 'place-position').innerText();
    await t(page, 'place-chosen').getByText(/This is an assumed study location/).waitFor();
    await t(page, 'place-use').click();
    await t(page, 'study-preview').getByText(/not linked to any plant or business near this point/).waitFor();
    need((await t(page, 'study-preview').innerText()).includes(point), 'the preview gives another point');
    await t(page, 'study-name').fill(called);
    await t(page, 'study-place-name').fill('Trial field');
    await t(page, 'study-make').click();
    await sign(page);
    const id = await opened(page);
    const kept = await siteOf(page, id);
    const [lat, lon] = [...point.matchAll(/(\d+\.\d+)° ([NSEW])/g)].map(([, n, way]) => Number(n) * (/[SW]/.test(way) ? -1 : 1));
    need(Math.abs(kept.latitude! - lat) < 1e-4 && Math.abs(kept.longitude! - lon) < 1e-4, `said ${point}, kept ${kept.latitude}, ${kept.longitude}`);
    need(kept.standing === 'assumed' && !kept.reference && kept.name === 'Trial field' && kept.source === `Chosen on the map by ${ADA}`, `it keeps ${JSON.stringify(kept)}`);
    // On the map of every place it is its own point, which opens it.
    await t(page, 'mark').click();
    await t(page, 'show-all').click();
    await t(page, 'atlas-map').getByRole('button', { name: new RegExp(`^${called}`) }).click();
    need((await opened(page)) === id, 'its point opens another project');
    return `the point pressed, ${point}, kept as assumed in one new project and joined to nothing near it`;
  },

  async 'sheet-and-map'(page) {
    const id = await drawn(page);
    await page.goto(`/#/p/${id}`);
    const canvas = t(page, 'sheet-canvas');
    await canvas.waitFor();
    await page.locator('[data-testid=sheet-unit][data-unit=B1] .of-tag').click();
    await t(page, 'unit-panel').waitFor();
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.45);
    await page.mouse.wheel(0, -240);
    await settled(page, page.locator('[data-testid=sheet-unit][data-unit=B1] .of-tag'));
    await page.waitForTimeout(500);
    const before = await stands(page);
    need(Object.keys(before.at).length === 3 && before.panel === 'B1', `the sheet stands as ${JSON.stringify(before)}`);
    const far = (now: Awaited<ReturnType<typeof stands>>) => Math.max(...Object.entries(before.at).map(([u, a]) => (now.at[u] ? Math.max(...a.map((v, i) => Math.abs(v - now.at[u][i]))) : Infinity)));
    const moved: number[] = [];
    const ways: [string, () => Promise<void>, () => Promise<void>][] = [
      ['the way back', () => t(page, 'rail-map').click(), () => t(page, 'back-to-project').click()],
      ['Back', () => t(page, 'rail-map').click(), async () => void (await page.goBack())],
      ['Resume', () => t(page, 'mark').click(), () => t(page, 'resume').click()],
    ];
    for (const [what, there, back] of ways) {
      await there();
      await t(page, 'atlas-map').waitFor();
      need(await canvas.evaluate((e) => !!e.closest('[inert]')), 'the sheet under the map can still be reached');
      // What a person does on the map stays the map's.
      await page.mouse.move(640, 400);
      await page.mouse.wheel(0, 300);
      await page.keyboard.press('Escape');
      await page.keyboard.press('f');
      await page.waitForTimeout(300);
      await back();
      await t(page, 'atlas').waitFor({ state: 'detached' });
      // At once, and once everything has settled.
      for (const wait of [0, 700]) {
        await page.waitForTimeout(wait);
        const now = await stands(page);
        need(far(now) <= 2 && now.panel === 'B1' && now.camera === before.camera, `by ${what} the drawing moved ${far(now).toFixed(1)} px, with ${now.panel ?? 'nothing'} chosen`);
        moved.push(far(now));
      }
    }
    // Loaded again on the map, it is the same map and leads to the same sheet.
    await t(page, 'rail-map').click();
    await page.reload();
    await t(page, 'back-to-project').waitFor();
    need(new URL(page.url()).hash === `#/p/${id}/map`, 'a reload changed the address');
    await t(page, 'back-to-project').click();
    await canvas.waitFor();
    return `three ways back, the drawing within ${Math.max(...moved).toFixed(2)} px each time, with its unit still chosen`;
  },

  /** A record that states three tags and a flow has little to look into, and says so before the glass goes blank. */
  async 'sparse-record'(page) {
    const id = await drawn(page);
    await page.goto(`/#/p/${id}`);
    await t(page, 'sheet-canvas').waitFor();
    await page.locator('[data-testid=sheet-unit][data-unit=A1] .of-tag').click();
    await t(page, 'look-closer').click();
    const glass = t(page, 'scale-glass');
    await glass.waitFor();
    // A turn of the wheel takes hold of a view on its way in where it stands, so this one is let arrive.
    await t(page, 'scale-span').getByText('100%').waitFor();
    const box = (await glass.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 24; i++) {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(16);
    }
    await t(page, 'scale-end').waitFor();
    const said = await t(page, 'scale-end').innerText();
    need(/no finer detail in this record/i.test(said), `it says “${said}”`);
    const words = (await page.locator('[data-testid=stream-cut] text', { hasText: 'No overall composition' }).boundingBox())!;
    need(words.x >= box.x && words.x + words.width <= box.x + box.width, 'what the record leaves out went off the glass');
    return `three tags and a flow: “${said}”, with its one sentence still whole on the glass`;
  },

  async 'place-a-project'(page) {
    const made = await page.request.post('/api/projects', { data: { name: `Unplaced ${short()}`, by: ADA } });
    const { id } = (await made.json()) as Project;
    await page.goto(`/#/p/${id}/map`);
    await t(page, 'place-this-study').click();
    await t(page, 'place-search').fill('-12.5, 130.25');
    await t(page, 'place-hits').getByRole('button').first().click();
    await t(page, 'place-use').click();
    const before = (await projects(page)).length;
    await t(page, 'study-place-name').fill('Northern site');
    await t(page, 'study-make').click();
    await sign(page);
    await t(page, 'start-study-form').waitFor({ state: 'detached' });
    await t(page, 'own-panel').getByRole('heading', { name: /^Unplaced / }).waitFor();
    await t(page, 'own-panel').getByText(/Northern site/).first().waitFor();
    const kept = await siteOf(page, id);
    need(kept.latitude === -12.5 && kept.longitude === 130.25 && kept.standing === 'assumed', `it keeps ${JSON.stringify(kept)}`);
    need((await projects(page)).length === before, 'placing a project made another');
    await page.goto(`/#/p/${id}/overview`);
    await page.getByText(/Northern site/).first().waitFor();
    return 'an open project given a place by its latitude and longitude, on its map at once and on its overview';
  },
};
