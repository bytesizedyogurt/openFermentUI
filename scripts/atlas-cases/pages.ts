// The pages over the map: found, chosen, read, compared, filtered, walked back from, and used with the service away.
import type { Locator, Page } from 'playwright';
import { SITES, dateWord, dated, factOf, quantitiesOf, quantityRows, sourceOf } from '../../src/atlas/sites';
import { noModelWords } from '../../src/atlas/pages/words';

const t = (page: Page, id: string) => page.getByTestId(id);
/** Each press a person makes is counted. */
function hand() {
  let presses = 0;
  return {
    press: async (what: Locator) => {
      presses += 1;
      await what.click();
    },
    get presses() {
      return presses;
    },
  };
}
const need = (ok: unknown, words: string) => {
  if (!ok) throw new Error(words);
};
const hash = (page: Page) => page.evaluate(() => window.location.hash);
const at = async (page: Page, want: string) => {
  await page.waitForFunction((w) => (window.location.hash || '#/') === w, want).catch(async () => {
    throw new Error(`the address is ${await hash(page)}, for ${want}`);
  });
};
const point = (page: Page, id: string) => t(page, 'atlas-map').getByRole('button', { name: new RegExp(`^${SITES.find((s) => s.id === id)!.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) });
/** A plant the search or a filter leaves out is drawn faint, and can still be pressed. */
const faint = (page: Page, id: string) => point(page, id).evaluate((e) => (e as HTMLElement).dataset.dim !== undefined);
const open = async (page: Page, where = '/') => {
  await page.goto(where);
  await t(page, 'atlas').waitFor();
};
const onMap = async (page: Page, where = '/') => {
  await open(page, where);
  await t(page, 'atlas-map').waitFor();
};
const panel = (page: Page) => t(page, 'site-panel');
/** Nothing of a page runs past its right edge. */
const fits = async (page: Page, what: string) => {
  const past = await page.evaluate(() => {
    const roots = document.querySelectorAll('[data-testid=case-page],[data-testid=compare-page],[data-testid=site-panel]');
    return [document.documentElement, ...roots].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.getAttribute('data-testid') ?? 'page'} ${e.scrollWidth} in ${e.clientWidth}`);
  });
  need(!past.length, `${what} runs past its edge: ${past.join(', ')}`);
};

export const cases: Record<string, (page: Page) => Promise<string>> = {
  async 'first-screen'(page) {
    const kept: string[] = [];
    page.on('request', (r) => r.method() !== 'GET' && r.url().includes('/api/') && kept.push(`${r.method()} ${r.url()}`));
    // The projects never answer, so whatever the first screen waits for would show.
    await page.route('**/api/projects', () => undefined);
    await onMap(page);
    for (const s of SITES) {
      const box = await point(page, s.id).boundingBox();
      need(box && box.x >= 0 && box.x + box.width <= 1280 && box.y >= 56 && box.y + box.height <= 800, `${s.name} stands outside the window`);
    }
    need((await page.getByRole('dialog').count()) === 0, 'something opened over the map');
    need((await page.getByText(/your name|reviewer/i).count()) === 0, 'the page speaks of a name');
    for (const id of ['atlas-find', 'go-directory', 'open-list', 'zoom-in', 'zoom-out', 'show-all', 'map-hint']) await t(page, id).waitFor();
    // The hint goes with the first gesture and stays gone.
    await page.mouse.move(640, 420);
    await page.mouse.wheel(0, -120);
    await t(page, 'map-hint').waitFor({ state: 'detached' });
    await page.reload();
    await t(page, 'atlas-map').waitFor();
    need((await t(page, 'map-hint').count()) === 0, 'the hint came back');
    need(!kept.length, `browsing sent ${kept.join(', ')}`);
    return `the map, ${SITES.length} places and the hint, with no name asked and the projects unanswered`;
  },

  async search(page) {
    await onMap(page);
    const field = t(page, 'atlas-find');
    const said: string[] = [];
    for (const [words, ids] of [['Iowa', 'jewell'], ['Jewell', 'jewell'], ['corn', 'jewell'], ['sugarcane', 'costa-pinto,sarina'], ['bagasse', 'costa-pinto'], ['rice straw', 'panipat'], ['molasses', 'sarina'], ['sao paulo', 'costa-pinto,limeira'], ['orange peel', 'limeira'], ['PARALI', 'panipat']] as const) {
      await field.fill(words);
      const names = ids.split(',').map((id) => SITES.find((s) => s.id === id)!.name);
      await page.waitForFunction((n) => document.querySelectorAll('[data-testid=find-result]').length === n, names.length);
      const got = await t(page, 'find-result').allInnerTexts();
      need(names.every((n) => got.some((g) => g.includes(n))), `${words} finds ${got.join(' / ')}`);
      for (const s of SITES) need((await faint(page, s.id)) !== names.includes(s.name), `${words}: ${s.name} is ${names.includes(s.name) ? 'faint' : 'lit'} on the map`);
      said.push(words);
    }
    // By the keyboard only: down, Enter, and the search is spent.
    await field.fill('sugarcane');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await at(page, '#/site/sarina');
    need((await field.inputValue()) === '', 'the search stayed after its choice');
    await page.waitForFunction(() => !!document.activeElement?.closest('[data-testid=site-panel]')).catch(() => {
      throw new Error('the keyboard is elsewhere than on the place chosen');
    });
    // Nothing found is said, and the field's own button undoes it.
    await field.fill('zebra');
    await t(page, 'find-results').getByText(/No plant, good or country/).waitFor();
    await page.getByRole('button', { name: 'Clear the search' }).click();
    need((await field.inputValue()) === '' && !(await faint(page, 'jewell')), 'the search was not cleared');
    // Escape takes back the search first.
    await field.fill('corn');
    await page.keyboard.press('Escape');
    need((await field.inputValue()) === '' && (await panel(page).count()) === 1, 'Escape took more than the search');
    return `${said.join(', ')}; a choice by the keyboard; nothing found, and cleared`;
  },

  async evidence(page) {
    for (const s of SITES) {
      await onMap(page);
      await page.reload();
      await t(page, 'atlas-map').waitFor();
      const by = hand();
      await by.press(point(page, s.id));
      await panel(page).getByRole('heading', { name: s.name }).waitFor();
      need(by.presses === 1, `${s.name} opens in ${by.presses}`);
      await by.press(panel(page).locator('[data-testid=opens-source][data-fact=position]'));
      const link = panel(page).getByTestId('source-link');
      need((await link.getAttribute('href')) === sourceOf(s, s.position.source)!.url, `${s.name}: the point’s source is another`);
      if (s.position.quote) need((await panel(page).getByTestId('evidence').innerText()).includes(s.position.quote), `${s.name}: the words of its source are missing`);
      else await panel(page).getByText('This document could not be opened when this edition was prepared.').waitFor();
      need(by.presses === 2, `the source of a fact takes ${by.presses} presses`);
      await fits(page, s.name);
    }
    return `${SITES.length} places open in one press and a fact’s source in two`;
  },

  async compare(page) {
    await onMap(page);
    const by = hand();
    await by.press(point(page, 'costa-pinto'));
    await by.press(t(page, 'compare-sites'));
    await page.getByRole('heading', { name: 'Choose a second plant' }).waitFor();
    await by.press(t(page, 'choose-second').locator('[data-site=panipat]'));
    await at(page, '#/compare/costa-pinto/panipat');
    need(by.presses === 3, `a comparison takes ${by.presses} presses`);
    const names = () => t(page, 'compare-name').locator('a.at-name').allInnerTexts();
    need((await names()).join(' | ') === 'Raízen Costa Pinto | IndianOil Panipat 2G', `the columns are ${(await names()).join(' | ')}`);
    const rows = await t(page, 'compare-row').evaluateAll((r) => r.map((e) => (e as HTMLElement).dataset.row));
    for (const r of ['Feedstock', 'Route', 'Unit status', 'Ethanol capacity', 'Ethanol made', 'Ethanol goal', 'Operator', 'Map location', 'Dates of documents about the unit', 'Other figures', 'Statement in each document']) need(rows.includes(r), `no row for ${r}`);
    await t(page, 'compare-row').filter({ hasText: 'Ethanol goal' }).first().getByTestId('opens-source').first().click();
    await t(page, 'evidence').getByTestId('source-link').waitFor();
    await page.keyboard.press('Escape');
    need((await t(page, 'evidence').count()) === 0, 'Escape left the source open');
    await t(page, 'compare-swap').click();
    await at(page, '#/compare/panipat/costa-pinto');
    await t(page, 'compare-name').first().getByText('IndianOil Panipat 2G').waitFor();
    // Changing the first keeps the second, and the second is chosen on the map this time.
    await page.getByRole('button', { name: 'Change plant: IndianOil Panipat 2G' }).click();
    await at(page, '#/compare/costa-pinto');
    await point(page, 'sarina').click();
    await at(page, '#/compare/costa-pinto/sarina');
    await t(page, 'compare-back').click();
    await at(page, '#/site/costa-pinto');
    await panel(page).waitFor();
    return `three presses to two columns of ${rows.length} rows; swapped, changed on the map, and back`;
  },

  async 'compare-truth'(page) {
    let figures = 0;
    for (const [i, a] of SITES.entries())
      for (const b of SITES.slice(i + 1)) {
        await open(page, `/#/compare/${a.id}/${b.id}`);
        await t(page, 'compare-name').first().getByText(a.name).waitFor();
        await t(page, 'compare-name').nth(1).getByText(b.name).waitFor();
        const rows = await t(page, 'compare-row').evaluateAll((all) =>
          all.map((r) => ({
            head: (r as HTMLElement).dataset.row!,
            cells: [...r.querySelectorAll('[role=cell]')].map((c) => ({
              words: (c as HTMLElement).innerText,
              dated: [...c.querySelectorAll<HTMLElement>('[data-testid=opens-source]')].map((e) => [...e.querySelectorAll('[data-testid=dated]')].map((d) => d.textContent!.trim())),
              figures: [...c.querySelectorAll('[data-testid=figures]')].map((f) => ({ first: f.querySelector('[data-testid=quantity]')!.textContent!, many: f.querySelectorAll('[data-testid=quantity]').length })),
            })),
          })),
        );
        const heads = rows.map((r) => r.head);
        const of = (head: string) => rows.find((r) => r.head === head);
        // How the unit stood is read before what it could make.
        need(heads.indexOf('Unit status') < heads.findIndex((h) => / capacity$/.test(h)) && heads.findIndex((h) => / capacity$/.test(h)) < heads.indexOf('Other figures'), `the rows run ${heads.join(', ')}`);
        for (const { head, cells } of quantityRows(a, b))
          for (const [side, facts] of cells.entries()) {
            const [site, cell] = [[a, b][side], of(head)!.cells[side]];
            // Each statement's figures end in its document and that document's date, or that none is stated.
            const want = facts.map((c) => dated(site, c.fact));
            need(want.every((w) => /\d{4}$|no date stated$/.test(w)) && cell.dated.map((d) => d.join()).join('|') === want.join('|'), `${site.name}, ${head}: dated ${cell.dated.join('|')}, for ${want.join('|')}`);
            need(cell.figures.map((f) => f.many).join() === facts.map((c) => c.quantities.length).join(), `${site.name}, ${head}: figures are missing`);
            figures += facts.reduce((n, c) => n + c.quantities.length, 0);
            if (head !== 'Other figures') need(facts.every((c) => c.quantities.every((q) => q.counts === head.split(' ')[0].toLowerCase())) && !/molasses|straw|\bkW\b|bushels/i.test(cell.words), `${head} counts something else: ${cell.words}`);
            const own = facts.findIndex((c) => c.fact.about === 'unit');
            need(own < 1, `${site.name}, ${head}: the unit’s own figure comes after another’s`);
            if (own === 0) need(cell.figures[0].first.includes(facts[0].quantities[0].measures), `${site.name}, ${head}: begins with ${cell.figures[0].first}`);
          }
        for (const head of ['Feedstock', 'Route']) need(of(head)!.cells.every((c) => c.dated[0].length && c.dated[0].every((d) => /\d{4}$|no date stated$/.test(d))), `${head} has no date`);
        for (const [side, site] of [a, b].entries()) {
          need(of('Operator')!.cells[side].words.includes(`as of ${dateWord(site.operator.asOf)}`), `${site.name}: no date for its operator`);
          const state = site.facts.find((f) => f.state);
          need(of('Unit status')!.cells[side].words.includes(state ? state.state! : 'Not stated in the documents reviewed'), `${site.name}: its state is missing`);
        }
        for (const [w, h] of [[1024, 640], [1280, 800]]) {
          await page.setViewportSize({ width: w, height: h });
          await fits(page, `${a.name} beside ${b.name} at ${w}`);
        }
      }
    const all = SITES.flatMap((s) => s.facts.flatMap(quantitiesOf)).length * (SITES.length - 1);
    need(figures === all, `${figures} figures of ${all}`);
    return `${(SITES.length * (SITES.length - 1)) / 2} comparisons, ${figures} figures each with a date or none stated, each product apart from the rest and the unit’s own first`;
  },

  async differ(page) {
    const none: string[] = [];
    let sides = 0;
    for (const s of SITES) {
      await open(page, `/#/case/${s.id}`);
      await t(page, 'case-operator').getByText(new RegExp(`as of ${dateWord(s.operator.asOf)}`)).waitFor();
      for (const [i, d] of s.differ.entries()) {
        await t(page, 'differ').nth(i).click();
        const shown = t(page, 'evidence-panel').getByTestId('evidence');
        await page.waitForFunction((n) => document.querySelectorAll('[data-testid=evidence-panel] [data-testid=evidence]').length === n, d.sides.length);
        for (const [j, side] of d.sides.entries()) {
          sides += 1;
          const one = shown.nth(j);
          const words = await one.innerText();
          const held = 'fact' in side ? factOf(s, side.fact)! : 'point' in side ? { ...s.position.others.find((o) => o.source === side.point)!, quote: null } : side;
          const written = 'asWritten' in held ? held.asWritten : null;
          const source = sourceOf(s, held.source)!;
          need((await one.getByTestId('source-link').getAttribute('href')) === source.url && words.includes(dateWord(source.date)), `${s.name}: a side opens another document, or gives no date`);
          const lacks = [!held.quote && !written && 'its exact words', !held.locator && 'its page'].filter((x) => x !== false);
          need(!held.quote || words.includes(held.quote), `${s.name}: the words of ${source.title} are missing`);
          need(!written || words.includes(written), `${s.name}: the point of ${source.title} is missing`);
          need(!held.locator || words.includes(held.locator), `${s.name}: where in ${source.title} is missing`);
          const said = await one.getByTestId('none-held').allInnerTexts();
          need(said.length === (lacks.length ? 1 : 0) && lacks.every((l) => said[0].includes(l)), `${s.name}, ${source.title}: it lacks ${lacks.join(', ') || 'nothing'} and says ${said.join() || 'nothing'}`);
          if (lacks.length) none.push(`${s.id}: ${source.id}`);
        }
        await page.keyboard.press('Escape');
        await t(page, 'evidence-panel').waitFor({ state: 'detached' });
      }
    }
    return `${sides} sides open their words and their place in a document; ${none.length} say what is missing (${none.join(', ')})`;
  },

  async 'documents-read'(page) {
    await onMap(page);
    await t(page, 'open-list').click();
    const rows = t(page, 'site-list').getByTestId('site-row');
    await rows.first().waitFor();
    need((await rows.count()) === SITES.length, `the list holds ${await rows.count()} rows`);
    const said: string[] = [];
    for (const s of SITES) {
      const [read, all] = [s.sources.filter((d) => d.readOn).length, s.sources.length];
      const want = `${read === all ? all : `${read} of ${all}`} ${all === 1 ? 'document' : 'documents'} read`;
      const got = await t(page, 'site-list').locator(`[data-site=${s.id}] [data-testid=documents-read]`).innerText();
      need(got === want, `${s.name}: the row reads “${got}”, for “${want}”`);
      said.push(`${s.id} ${read}/${all}`);
    }
    await fits(page, 'the list of plants');
    return said.join(', ');
  },

  async 'list-above-chooser'(page) {
    const seen: string[] = [];
    for (const [width, height] of [[1280, 800], [1024, 640]]) {
      await page.setViewportSize({ width, height });
      // A blank page between sizes, so that each one opens the address afresh.
      await page.goto('about:blank');
      await onMap(page, `/#/compare/${SITES[0].id}`);
      await t(page, 'choose-second').waitFor();
      await t(page, 'open-list').click();
      const list = t(page, 'site-list').locator('ul');
      await list.evaluate((u) => (u.scrollTop = u.scrollHeight));
      const [box, row, strip] = await Promise.all([list, t(page, 'site-list').getByTestId('site-row').last(), t(page, 'choose-second')].map(async (e) => (await e.boundingBox())!));
      const [top, bottom] = [Math.round(row.y), Math.round(row.y + row.height)];
      need(top >= Math.round(box.y) && bottom <= Math.round(strip.y), `at ${width}×${height} the last row runs from ${top} to ${bottom} px, the list starts at ${Math.round(box.y)} px and the chooser at ${Math.round(strip.y)} px`);
      seen.push(`${width}×${height}: row ends at ${bottom} px, chooser starts at ${Math.round(strip.y)} px`);
    }
    return seen.join('; ');
  },

  async escape(page) {
    await onMap(page);
    await t(page, 'open-list').click();
    await t(page, 'site-list').locator('[data-site=panipat]').click();
    await at(page, '#/site/panipat');
    need((await t(page, 'site-list').locator('[aria-current=true]').innerText()).includes('IndianOil'), 'the list and the map differ on what is chosen');
    await panel(page).locator('[data-fact=position]').first().click();
    await t(page, 'evidence').waitFor();
    const standing = async () => [await t(page, 'evidence').count(), await t(page, 'site-list').count(), await panel(page).count()].join('');
    const seen = [await standing()];
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('Escape');
      await page.waitForFunction((was) => ['evidence', 'site-list', 'site-panel'].map((id) => document.querySelectorAll(`[data-testid=${id}]`).length).join('') !== was, seen[i]);
      seen.push(await standing());
    }
    need(seen.join(' ') === '111 011 001 000', `Escape went ${seen.join(' ')}`);
    await at(page, '#/');
    return 'Escape closes a source, then the list, then the place';
  },

  async history(page) {
    await onMap(page);
    await point(page, 'jewell').click();
    await t(page, 'view-evidence').click();
    await at(page, '#/case/jewell');
    await page.goBack();
    await panel(page).getByRole('heading', { name: 'POET Bioprocessing – Jewell' }).waitFor();
    await page.goBack();
    await at(page, '#/');
    await panel(page).waitFor({ state: 'detached' });
    await page.goForward();
    await panel(page).waitFor();
    await page.goForward();
    await t(page, 'case-page').waitFor();
    // A reload keeps the place in hand, in sight.
    await page.goto('/#/site/costa-pinto');
    await page.reload();
    await panel(page).getByRole('heading', { name: 'Raízen Costa Pinto' }).waitFor();
    await page.waitForFunction(() => {
      const p = document.querySelector('[data-testid=atlas-map] button[aria-pressed=true]')?.getBoundingClientRect();
      const side = document.querySelector('[data-testid=site-panel]')!.getBoundingClientRect();
      return !!p && p.left > 0 && p.right < side.left && p.top > 56 && p.bottom < window.innerHeight;
    });
    await page.goto('/#/site/nowhere');
    await t(page, 'no-site').getByRole('link', { name: 'Open the map' }).click();
    await t(page, 'atlas-map').waitFor();
    return 'Back and Forward through the map, a place and its page; a reload keeps the place; an unknown address says so';
  },

  async return(page) {
    await onMap(page);
    await point(page, 'sarina').click();
    await panel(page).waitFor();
    // Shown the whole map, the place is in sight; moved away by hand, a button brings it back.
    await page.waitForTimeout(900);
    await page.mouse.move(300, 420);
    await page.mouse.down();
    for (let i = 1; i <= 8; i += 1) await page.mouse.move(300 + i * 75, 420);
    await page.mouse.up();
    const back = t(page, 'back-to-selected');
    await back.waitFor();
    need((await back.innerText()).includes('Wilmar Bioethanol, Sarina'), 'the way back names another place');
    await back.click();
    await back.waitFor({ state: 'detached' });
    await t(page, 'show-all').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=atlas-map] button').length > 3);
    need((await panel(page).count()) === 1, 'Fit all plants let the place go');
    return 'a place dragged out of sight comes back by its name, and stays in hand through Fit all plants';
  },

  async filters(page) {
    await onMap(page);
    const family = (f: string) => page.locator(`[data-testid=family-filter][data-family=${f}]`);
    await t(page, 'open-list').click();
    await family('cellulosic').click();
    need((await faint(page, 'jewell')) && !(await faint(page, 'panipat')), 'the map shows another choice');
    need((await t(page, 'site-list').getByTestId('site-row').count()) === 2, 'the list shows another choice');
    // With the list closed, its button says that some are left out.
    await page.keyboard.press('Escape');
    need((await t(page, 'filter-count').innerText()).includes(`2 of ${SITES.length}`), `it says ${await t(page, 'filter-count').innerText()}`);
    await t(page, 'open-list').click();
    await t(page, 'filter-off').click();
    need((await t(page, 'filter-count').count()) === 0 && !(await faint(page, 'jewell')), 'Clear filter left some out');
    // A search and a filter with nothing in common.
    await t(page, 'atlas-find').fill('rice straw');
    // Off the search, on a part of the bar that does nothing.
    await page.locator('body').click({ position: { x: 800, y: 28 } });
    await family('molasses').click();
    await t(page, 'nothing-left').getByText(/No plant here matches rice straw in molasses ethanol/).waitFor();
    await t(page, 'nothing-left').getByRole('button', { name: 'Clear the search' }).click();
    for (const s of SITES) need(!(await faint(page, s.id)), `${s.name} is still left out`);
    return `2 of ${SITES.length} on the map and in the list; nothing in common is said and undone in one press`;
  },

  async 'case-pages'(page) {
    const asked = new Set<string>();
    for (const s of SITES) {
      await open(page, `/#/case/${s.id}`);
      const body = t(page, 'case-page');
      await body.getByRole('heading', { level: 1, name: s.question }).waitFor();
      asked.add(s.question);
      const steps = body.getByTestId('pathway-step');
      need((await steps.count()) === s.pathway.length, `${s.name}: ${await steps.count()} parts of ${s.pathway.length}`);
      for (const step of s.pathway) {
        await body.locator(`[data-step=${step.id}]`).click();
        const evidence = t(page, 'evidence-panel');
        need((await evidence.getByTestId('evidence').count()) === step.facts.length, `${s.name}, ${step.label}: its facts are missing`);
        const first = step.facts[0] === 'position' ? s.position.quote : factOf(s, step.facts[0])!.quote;
        need((await evidence.innerText()).includes(first), `${s.name}, ${step.label}: the quoted words are missing`);
      }
      await page.keyboard.press('Escape');
      await t(page, 'evidence-panel').waitFor({ state: 'detached' });
      need((await body.getByTestId('case-fact').count()) === s.facts.length, `${s.name}: facts missing`);
      for (const words of ['Conceptual pathway', 'Open questions', 'Next research question', 'All sources', ...(s.model ? ['from the BioSTEAM library', 'It represents no specific facility.'] : [noModelWords(s)])]) need((await body.innerText()).includes(words), `${s.name}: no ${words}`);
      for (const [w, h] of [[1280, 800], [1024, 640]]) {
        await page.setViewportSize({ width: w, height: h });
        await fits(page, `${s.name} at ${w}`);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      if (s.model) {
        await t(page, 'explore-example').click();
        await at(page, `#/site/${s.id}/model`);
      }
    }
    need(asked.size === SITES.length, 'two pages ask the same question');
    return `${SITES.length} questions, every part of every pathway opens its facts, each example model opens from its page, and nothing runs past the edge at two widths`;
  },

  async offline(page) {
    await page.route(/\/(api|rag)\//, (r) => r.abort());
    await onMap(page);
    await t(page, 'offline-note').getByText(/still use the map/).waitFor();
    await point(page, 'jewell').click();
    await panel(page).locator('[data-fact=position]').first().click();
    await t(page, 'evidence').getByTestId('source-link').waitFor();
    await t(page, 'view-evidence').click();
    await t(page, 'side-by-side').waitFor();
    await t(page, 'compare-sites').click();
    await t(page, 'choose-second').locator('[data-site=sarina]').click();
    await t(page, 'compare-page').waitFor();
    await t(page, 'atlas-find').fill('straw');
    await t(page, 'find-result').first().click();
    await panel(page).getByRole('heading', { name: 'IndianOil Panipat 2G' }).waitFor();
    return 'the map, a source, a page, a comparison and the search with the service switched off, which the page says';
  },

  /** The network goes while a page is open, on the map and in a project, and comes back. */
  async 'network-lost'(page) {
    const made = await page.request.post('/api/projects', { data: { name: `Kept open ${Date.now().toString(36)}`, by: 'Ada Placeholder' } });
    const { id } = (await made.json()) as { id: string };
    await onMap(page);
    await page.waitForLoadState('networkidle');
    await page.context().setOffline(true);
    await t(page, 'offline-note').waitFor();
    await page.context().setOffline(false);
    await t(page, 'offline-note').waitFor({ state: 'detached' });
    await page.goto(`/#/p/${id}`);
    await t(page, 'first-run').waitFor();
    await page.waitForLoadState('networkidle');
    await page.context().setOffline(true);
    await t(page, 'service-away').waitFor();
    need(await t(page, 'first-run').isVisible(), 'the page went away with the service');
    await page.evaluate((to) => (location.hash = to), `/p/${id}/proforma/studies`);
    await t(page, 'proforma-studies').waitFor({ state: 'detached' });
    const said = (await page.locator('#of-main').innerText()).match(/not responding/g)?.length;
    need(said === 1, `a tool opened with the service away says so ${said ?? 0} times`);
    await page.context().setOffline(false);
    await t(page, 'proforma-studies').waitFor();
    await t(page, 'service-away').waitFor({ state: 'detached' });
    return 'the map and a project say that the service is out of reach as it goes and keep what they show; a tool opened then says it once, and loads as the service returns';
  },

  /** The ways back that are on a page, and the two zoom buttons, each pressed. */
  async 'ways-back'(page) {
    await onMap(page);
    const k = () => t(page, 'atlas-map').evaluate((e) => Number((e as HTMLElement).dataset.cam!.split(',')[2]));
    const was = await k();
    await t(page, 'zoom-in').click();
    await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>('[data-testid=atlas-map]')!.dataset.cam!.split(',')[2]) > n * 1.9, was);
    const near = await k();
    await t(page, 'zoom-out').click();
    await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>('[data-testid=atlas-map]')!.dataset.cam!.split(',')[2]) < n * 0.55, near);
    await onMap(page, '/#/site/jewell');
    await t(page, 'view-evidence').click();
    await t(page, 'back-to-map').click();
    await panel(page).waitFor();
    await at(page, '#/site/jewell');
    await t(page, 'compare-sites').click();
    await t(page, 'choose-second').getByRole('button', { name: 'Stop comparing' }).click();
    await at(page, '#/site/jewell');
    const named = await page.title();
    await t(page, 'go-directory').click();
    await page.waitForFunction(() => document.title === 'Directory · openFerment');
    need(/^\S.* · openFerment$/.test(named) && named !== 'Directory · openFerment', `the tab reads “${named}” on a plant`);
    await t(page, 'go-map').click();
    await panel(page).waitFor();
    await at(page, '#/site/jewell');
    // Wheeled into empty country, the map names the nearest plant and goes there.
    await onMap(page, '/#/');
    await page.mouse.move(700, 560);
    for (let i = 0; i < 16 && !(await t(page, 'show-nearest').count()); i++) {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(260);
    }
    await t(page, 'show-nearest').click();
    await t(page, 'show-nearest').waitFor({ state: 'detached' });
    return 'closer and farther, back from the evidence, out of a comparison, back from the projects to the same plant, and out of empty country';
  },
};
