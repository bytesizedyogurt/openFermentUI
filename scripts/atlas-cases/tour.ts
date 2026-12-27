// The way down as it is played, and two plants looked at as one (docs/FIELD-TO-MARKET-PLAN.md, 6.8 and 6.9).
import type { Page } from 'playwright';

const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
async function open(page: Page, where = '/') {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${where}`);
}
async function built(page: Page) {
  for (let i = 0; i < 90; i++) {
    const has = await page.evaluate(async () => !!((await (await fetch('/api/library/corn/preview')).json()) as { sheet?: unknown }).sheet);
    if (has) return;
    await page.waitForTimeout(1000);
  }
  throw new Error('the preview of corn never came');
}
const hash = (page: Page) => page.evaluate(() => window.location.hash.slice(1));
const at = (page: Page) => page.getByTestId('tour').getAttribute('data-stop');
const stands = (page: Page, stop: string) => page.locator(`[data-testid=tour][data-stop=${stop}][data-stands]`).waitFor({ timeout: 15_000 });
const WAY = ['markets', 'industry', 'supply', 'board', 'step', 'model', 'unit', 'inside', 'back'];

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'tour-plays': async (page) => {
    await open(page);
    await built(page);
    const from = Date.now();
    await open(page, '/site/jewell/tour');
    const seen: { stop: string; hash: string; says: string }[] = [];
    for (const stop of WAY) {
      await stands(page, stop);
      seen.push({ stop, hash: await hash(page), says: await page.getByTestId('tour-line').innerText() });
      if (stop === 'inside') await page.locator('[data-testid=unit-view]:not([data-stop$=vessel])').first().waitFor();
    }
    await page.getByTestId('tour').waitFor({ state: 'detached', timeout: 10_000 });
    const s = (Date.now() - from) / 1000;
    const of = (stop: string) => seen.find((x) => x.stop === stop)!;
    say(['markets', 'industry', 'supply'].every((x) => of(x).hash === '/'), 'the first three stops leave the map');
    say(of('board').hash === '/site/jewell/board' && of('back').hash === of('board').hash && (await hash(page)) === of('board').hash, 'the tour does not end on the board');
    say(of('step').hash.startsWith('/site/jewell/step/') && of('model').hash.startsWith('/site/jewell/model?job=') && of('unit').hash.startsWith('/site/jewell/model/unit/'), 'a stop stands at another address');
    say(seen.every((x) => x.says.length > 20 && !/undefined|null|NaN/.test(x.says)), 'a line is empty');
    say(['markets', 'industry', 'supply'].every((x) => /\d/.test(of(x).says)), `a stop of the industry has no figure: ${of('markets').says} ${of('industry').says} ${of('supply').says}`);
    // The way back from the board is the map the tour set out from.
    await page.goBack();
    await page.waitForFunction(() => window.location.hash === '#/');
    await open(page, '/site/costa-pinto/tour');
    await stands(page, 'markets');
    const line = await page.getByTestId('tour-line').innerText();
    say(/^Markets\. The company said this ethanol went to Europe\. .* 5 % abroad in 2025\.$/.test(line), line);
    // The browser's own Back is a hand like any other.
    await page.keyboard.press('Space');
    for (const next of ['industry', 'supply', 'board', 'step']) {
      await page.keyboard.press('ArrowRight');
      await stands(page, next);
    }
    await page.goBack();
    await page.getByTestId('tour').waitFor({ state: 'detached' });
    say((await hash(page)) === '/site/costa-pinto/board', `Back in the tour stands at ${await hash(page)}`);
    say(s > 20 && s < 75, `the tour took ${s.toFixed(0)} s`);
    return `nine stops in ${s.toFixed(0)} s, each at its own address, from “${of('markets').says}” to the board again`;
  },

  'tour-without-chain': async (page) => {
    // Where the files of the industry cannot be read, the tour says what the plant's own documents say: each place with its
    // own time, and a statement about a company as one.
    await page.route(/costa-pinto-[\w-]+\.js/, (r) => r.abort());
    await open(page, '/site/costa-pinto/tour');
    await stands(page, 'markets');
    const line = await page.getByTestId('tour-line').innerText();
    say(line === 'Raízen Costa Pinto. Ethanol to Europe, from 2016 to June 2024, and the company’s ethanol to the United States, by August 2021.', line);
    return line;
  },
  'tour-hands-over': async (page) => {
    await open(page);
    await built(page);
    // Chosen from the world: closing the panel gives that view back, and a tour that starts from the panel goes its own way.
    await page.locator('[data-testid=map-point][data-id=jewell]').click();
    const cam = async () => (await page.getByTestId('atlas-map').getAttribute('data-cam'))!.split(',').map(Number);
    await page.getByTestId('panel-tour').click();
    await stands(page, 'markets');
    await page.keyboard.press('Space');
    const world = await cam();
    await page.waitForTimeout(4600);
    say((await at(page)) === 'markets', 'a paused tour went on');
    say((await cam()).every((v, i) => Math.abs(v - world[i]) < 1e-6), 'the map left the first stop while it was held');
    for (const next of ['industry', 'supply', 'board', 'step']) {
      await page.keyboard.press('ArrowRight');
      await stands(page, next);
    }
    await page.keyboard.press('ArrowLeft');
    await stands(page, 'board');
    await page.keyboard.press('ArrowRight');
    await stands(page, 'step');
    const step = await hash(page);
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, 3);
    await page.getByTestId('tour').waitFor({ state: 'detached' });
    await page.waitForTimeout(500);
    say((await hash(page)) === step, `a touch left ${step} for ${await hash(page)}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.location.hash.endsWith('/board'));
    // The map it opened over offers it again.
    await page.keyboard.press('Escape');
    await page.getByTestId('play-tour').click();
    await stands(page, 'markets');
    say((await cam()).every((v, i) => Math.abs(v / world[i] - 1) < 0.02), `the first stop stands at ${(await cam()).join()} from the map and at ${world.join()} from the panel`);
    await page.getByTestId('tour-close').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /^(play-tour|atlas-map)$/.test((document.activeElement as HTMLElement | null)?.dataset.testid ?? ''));
    return `space holds it, the arrows step both ways, and a touch takes over at ${step}`;
  },

  'tour-stills': async (page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await built(page);
    await open(page, '/site/jewell/tour');
    await stands(page, 'markets');
    await page.waitForTimeout(4600);
    say((await at(page)) === 'markets', 'the stills go on by themselves');
    say((await page.getByTestId('tour-pause').count()) === 0, 'there is a pause where nothing plays');
    for (const stop of WAY.slice(1)) {
      await page.getByTestId('tour-next').click();
      await stands(page, stop);
      say((await page.locator('.st-air, .st-leaf').count()) === 0, `${stop} came with travel`);
    }
    say((await page.getByTestId('tour-next').innerText()).trim() === 'Done', 'the last still offers another');
    await page.getByTestId('tour-next').click();
    await page.getByTestId('tour').waitFor({ state: 'detached' });
    return 'nine stills, each with its line and a press to the next';
  },

  'lanes-linked': async (page) => {
    await open(page, '/compare/jewell/panipat/boards');
    await page.getByTestId('lanes').waitFor();
    const step = page.locator('[data-testid=lanes-row][data-site=jewell] td[data-job=ferment] [data-testid=lanes-step]').first();
    await step.hover();
    say((await page.locator('[data-testid=lanes-row] td[data-lit]').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.job).join())) === 'ferment,ferment', 'the job is lit in one lane alone');
    const b = (await step.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.keyboard.down('Control');
    for (let i = 0; i < 3; i++) {
      await page.mouse.wheel(0, -5);
      await page.waitForTimeout(40);
    }
    await page.waitForFunction(() => !!document.querySelector<HTMLElement>('[data-testid=lanes-close]')?.style.clipPath);
    say(!(await hash(page)).endsWith('ferment'), 'a light push opened the job at once');
    await page.getByTestId('lanes-close').waitFor({ state: 'detached' });
    const push = async (by: number, done: () => Promise<boolean>) => {
      for (let i = 0; i < 40 && !(await done()); i++) {
        await page.mouse.wheel(0, by);
        await page.waitForTimeout(16);
      }
    };
    await push(-14, async () => (await hash(page)).endsWith('/boards/ferment'));
    say((await hash(page)) === '/compare/jewell/panipat/boards/ferment', `a push went to ${await hash(page)}`);
    const sides = await page.getByTestId('lanes-side').evaluateAll((l) => l.map((e) => ({ site: (e as HTMLElement).dataset.site, facts: e.querySelectorAll('[data-testid=lanes-fact]').length, x: Math.round(e.getBoundingClientRect().x) })));
    say(sides.length === 2 && sides[0].x < sides[1].x && sides.every((s) => s.facts > 0), `the sides hold ${JSON.stringify(sides)}`);
    await page.waitForTimeout(1200);
    await push(14, async () => (await hash(page)).endsWith('/boards'));
    await page.keyboard.up('Control');
    say((await hash(page)) === '/compare/jewell/panipat/boards', `a push out went to ${await hash(page)}`);
    await page.getByTestId('lanes-close').waitFor({ state: 'detached' });
    await step.click();
    await page.locator('[data-testid=lanes][data-job=ferment]').waitFor();
    // What is typed in the search is typed there.
    await page.getByTestId('atlas-find').click();
    await page.keyboard.type('corn-et');
    await page.keyboard.press('ArrowLeft');
    say((await page.getByTestId('atlas-find').inputValue()) === 'corn-et' && (await hash(page)).endsWith('/boards/ferment'), 'the lanes took a key from the search');
    await page.getByTestId('atlas-find').fill('');
    await page.getByTestId('lanes-return').click();
    await page.waitForFunction(() => window.location.hash.endsWith('/boards'));
    return `a job lights in both lanes, a push opens it at both plants with ${sides.map((s) => s.facts).join(' and ')} facts of their own, and a push out returns`;
  },
};
