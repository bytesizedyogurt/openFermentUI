// What a model's record gives to draw: the layout with height, a unit drawn by a rule, and the marks that run along its
// streams (docs/FIELD-TO-MARKET-PLAN.md, 6.7 and 7.3 to 7.5).
import type { Page } from 'playwright';

const say = (ok: boolean, words: string) => {
  if (!ok) throw new Error(words);
};
interface Length {
  metres: number;
  words: string;
}
interface Size {
  unitId: string;
  diameter: Length | null;
  length: Length | null;
  lying: boolean | null;
  drawing: { family: string; diameter: number; length: number; lying: boolean; size: string | null; tubes: number | null; words: string } | null;
}
const PLANT = { jewell: 'corn', sarina: 'sugarcane', panipat: 'cornstover' } as const;
type Site = keyof typeof PLANT;

async function open(page: Page, where = '/') {
  await page.addInitScript('window.__name = (f) => f');
  await page.goto(`/#${where}`);
}
async function sizesOf(page: Page, site: Site): Promise<{ sizes: Size[]; units: number }> {
  for (let i = 0; i < 90; i++) {
    const answer = await page.evaluate(async (n) => {
      const r = await fetch(`/api/library/${n}/preview`);
      const b = (await r.json()) as { sizes?: Size[]; sheet?: { units: unknown[] } | null };
      return b.sheet ? { sizes: b.sizes!, units: b.sheet.units.length } : null;
    }, PLANT[site]);
    if (answer) return answer;
    await page.waitForTimeout(1000);
  }
  throw new Error(`the preview of ${PLANT[site]} never came`);
}
const settle = async (page: Page) => {
  await page.waitForFunction(() => !document.querySelector('.st-air, canvas[data-carry]'));
  await page.waitForTimeout(250);
};
/** How a vessel stands in the picture of a layout with height, as layout25.ts has it. */
const DEPTH = 0.5;

export const cases: Record<string, (page: Page) => Promise<string>> = {
  'layout-sizes': async (page) => {
    await open(page);
    const seen: string[] = [];
    for (const site of ['jewell', 'sarina', 'panipat'] as const) {
      const { sizes, units } = await sizesOf(page, site);
      const by = new Map(sizes.map((s) => [s.unitId, s]));
      await open(page, `/site/${site}/model?lens=layout`);
      const layout = page.getByTestId('layout');
      await layout.waitFor();
      await settle(page);
      say((await page.getByTestId('layout-note').innerText()) === 'Arranged by openFerment so sizes can be read. No plot plan of this plant is published.', 'the note reads otherwise');
      const known = sizes.filter((s) => s.drawing || (s.diameter && s.length)).length;
      const stands = (await layout.getAttribute('data-stands')) === 'true';
      say(stands === known >= 0.4 * units, `${site} has ${known} of ${units} units with an outline and ${stands ? 'stands' : 'lies flat'}`);
      const glass = (await layout.boundingBox())!;
      const count = { up: 0, lying: 0, ruled: 0, unstated: 0 };
      for (let zoom = 0; zoom < 2; zoom++) {
        const k = Number(await layout.getAttribute('data-k'));
        const bar = page.getByTestId('layout-bar');
        const [metres, px] = [Number(await bar.getAttribute('data-metres')), (await bar.locator('b').boundingBox())!.width];
        say(Math.abs(px - metres * k) < 1.5, `the scale bar draws ${metres} m as ${px} px at ${k} px a metre`);
        const drawn = await page.getByTestId('token').evaluateAll((l) =>
          l.map((e) => {
            const d = (e as HTMLElement).dataset;
            const body = e.querySelector<SVGGraphicsElement>('[data-body]')!;
            const b = body.getBBox();
            const s = body.getCTM()!.a;
            return { id: d.unit!, as: d.as!, ruled: !!d.ruled, w: b.width * s, h: b.height * s, says: e.querySelector('title')!.textContent!, hatched: !!e.querySelector('.st-top-hatch') };
          }),
        );
        if (zoom === 0) say(drawn.length === units, `${drawn.length} of ${units} units are on the layout`);
        for (const t of drawn) {
          const s = by.get(t.id);
          say(!/null|undefined|NaN/.test(t.says), `${t.id} says ${t.says}`);
          if (t.as === 'unsized') {
            say(!s?.diameter && !s?.drawing && /unstated/.test(t.says), `${t.id} has a size and is drawn without one`);
            count.unstated += 1;
            continue;
          }
          const [d, l] = s?.diameter ? [s.diameter.metres, s.length?.metres ?? null] : [s!.drawing!.diameter, s!.drawing!.length];
          say(t.ruled === !s!.diameter, `${t.id} hides whether a rule drew it`);
          say(!t.ruled || (t.says.includes(s!.drawing!.words) && (!stands || t.hatched)), `${t.id} is drawn by a rule and keeps quiet about it`);
          // Standing up, a vessel is as wide as it is and as high as it is with its rim; lying flat it is seen from above.
          if (t.as === 'circle') {
            say(Math.abs(t.w - d * k) <= 1.5, `${t.id}: ${d} m across is drawn as ${(t.w / k).toFixed(2)} m`);
            if (l && stands) say(Math.abs(t.h - (l + d * DEPTH) * k) <= 1.5, `${t.id}: ${l} m high is drawn as ${(t.h / k).toFixed(2)} m with its rim`);
            count.up += 1;
          } else {
            if (!stands) say(Math.abs(t.w - l! * k) <= 1.5 && Math.abs(t.h - d * k) <= 1.5, `${t.id}: ${l} by ${d} m is drawn as ${(t.w / k).toFixed(2)} by ${(t.h / k).toFixed(2)} m`);
            else say(t.w > 0.9 * l! * k * Math.cos((18 * Math.PI) / 180) && t.w < (l! + d) * k + 2, `${t.id}: ${l} m long is drawn over ${(t.w / k).toFixed(2)} m`);
            count.lying += 1;
          }
          if (t.ruled) count.ruled += 1;
        }
        await page.mouse.move(glass.x + glass.width / 2, glass.y + glass.height / 2);
        await page.mouse.wheel(0, -100);
        await page.waitForTimeout(120);
      }
      if (stands) {
        const tags = await page.getByTestId('layout-tag').count();
        say(tags === 5, `${tags} units carry their name and height`);
        const [man, k] = [await page.getByTestId('layout-man').evaluate((e) => (e as SVGGElement).getBBox().height), Number(await layout.getAttribute('data-k'))];
        say(Math.abs(man - 1.8) < 0.05 && k > 0, `the person stands ${man.toFixed(2)} m tall`);
      }
      say(!/\b(m²|m2|acre|hectare)\b/.test(await layout.innerText()), 'the layout gives an area of ground');
      seen.push(`${PLANT[site]} ${stands ? 'stands' : 'lies flat'}: ${count.up} upright, ${count.lying} lying, ${count.ruled} of them by a rule, ${count.unstated} unstated`);
    }
    return `at two scales each, ${seen.join('; ')}`;
  },

  'cutaway-says': async (page) => {
    await open(page);
    const { sizes } = await sizesOf(page, 'jewell');
    const of = (family: string) => sizes.filter((s) => s.drawing?.family === family);
    const some = [...of('vessel').slice(0, 2), ...of('exchanger').slice(0, 2), ...of('pump').slice(0, 2)];
    say(some.length === 6, `the record gives ${some.length} drawings of the six looked for`);
    for (const s of some) {
      await open(page, `/site/jewell/model/unit/${s.unitId}`);
      const drawn = page.getByTestId('drawn');
      await drawn.waitFor();
      await settle(page);
      const rule = s.drawing!;
      say((await drawn.getAttribute('data-family')) === rule.family, `${s.unitId} is drawn as something else`);
      say((await page.getByTestId('drawn-says').innerText()) === rule.words, `${s.unitId} prints another rule`);
      say((await page.getByTestId('ruled-edge').count()) > 0, `${s.unitId} hides which side a rule worked out`);
      if (rule.family === 'exchanger') say((await page.getByTestId('tube-end').textContent())!.startsWith(rule.tubes!.toLocaleString('en')), `${s.unitId} draws another count of tubes`);
      if (rule.family === 'pump') say((await page.locator('[data-testid=pump-size][data-on]').getAttribute('data-size')) === rule.size, `${s.unitId} picks out another pump`);
    }
    return `${some.map((s) => s.unitId).join(', ')} each print their rule and hatch the side it worked out`;
  },

  'recorded-alone': async (page) => {
    await open(page);
    const { sizes, units } = await sizesOf(page, 'jewell');
    await open(page, '/site/jewell/model?lens=layout');
    await page.getByTestId('layout').waitFor();
    await settle(page);
    const ruled = await page.locator('[data-testid=token][data-ruled]').count();
    say(ruled > 20, `${ruled} units stand by a rule`);
    await page.getByTestId('recorded-alone').check();
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=layout]')!.dataset.stands === 'false');
    say((await page.locator('[data-testid=token][data-ruled]').count()) === 0, 'a size worked out by a rule stays');
    const unstated = await page.locator('[data-testid=token][data-as=unsized]').count();
    const known = sizes.filter((s) => s.diameter).length;
    say(unstated === units - known, `${unstated} units are unstated where the record sizes ${known} of ${units}`);
    const one = sizes.find((s) => s.drawing?.family === 'vessel')!;
    await page.evaluate((h) => (window.location.hash = h), `/site/jewell/model/unit/${one.unitId}`);
    await page.getByTestId('unit-glass').waitFor();
    await settle(page);
    say((await page.getByTestId('drawn').count()) === 0, `${one.unitId} is still drawn by a rule`);
    await page.getByTestId('recorded-alone').uncheck();
    await page.getByTestId('drawn').waitFor();
    return `the switch takes ${ruled} worked-out sizes off the layout and the drawing off ${one.unitId}, and gives them back`;
  },

  'flows-rest': async (page) => {
    await open(page);
    await sizesOf(page, 'jewell');
    await open(page, '/site/jewell/model');
    const flow = page.getByTestId('flow');
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=flow]')?.dataset.rests === 'false');
    const main = Number(await flow.getAttribute('data-streams'));
    say(/follow the main route.*speeds by mass/.test(await page.getByTestId('flow-key').innerText()) && main > 0, 'the key speaks of marks that are elsewhere');
    const ink = () => flow.evaluate((c) => ((c as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height).data as unknown as number[]).reduce((n, v, i) => n + (i % 4 === 3 && v ? 1 : 0), 0));
    say((await ink()) > 100, 'nothing runs along the main route');
    const box = (await page.getByTestId('model-sheet').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    // Read in the frame the marks go to rest: they come back a moment after the hand leaves.
    const left = page.evaluate(
      () =>
        new Promise<number>((done) => {
          const c = document.querySelector<HTMLCanvasElement>('[data-testid=flow]')!;
          const eyes = new MutationObserver(() => {
            if (c.dataset.rests !== 'true') return;
            eyes.disconnect();
            queueMicrotask(() => done(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.reduce((n, v, i) => n + (i % 4 === 3 && v ? 1 : 0), 0)));
          });
          eyes.observe(c, { attributes: true });
        }),
    );
    await page.mouse.wheel(0, -60);
    say((await left) === 0, 'marks stay on the glass while the sheet moves');
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=flow]')?.dataset.rests === 'false');
    await page.locator('[data-testid=model-reads][data-reads=flow]').click();
    await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>('[data-testid=flow]')?.dataset.streams) > n, main);
    const all = Number(await flow.getAttribute('data-streams'));
    say(all <= 40, `${all} streams move at a time`);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByTestId('flow-head').first().waitFor({ state: 'attached' });
    say((await flow.count()) === 0, 'marks run for a person who asked for less motion');
    const heads = await page.getByTestId('flow-head').count();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await flow.waitFor();
    await open(page, '/site/jewell/board');
    await page.getByTestId('board-step').first().waitFor();
    await settle(page);
    await page.waitForFunction(() => !document.querySelector('[data-testid=model-stage]'));
    say((await flow.count()) === 0, 'marks run on the board, where the published process stands');
    return `${main} streams of the main route and ${all} of the Flow reading run, rest under a hand, and stand as ${heads} arrowheads with motion reduced; the board stays still`;
  },

  'flows-yield': async (page) => {
    await open(page);
    await sizesOf(page, 'jewell');
    await open(page, '/site/jewell/model');
    await page.getByTestId('flow').waitFor();
    await page.evaluate(() => {
      const drag = () => {
        const until = performance.now() + 45;
        while (performance.now() < until);
        if ((window as unknown as { slow: boolean }).slow) requestAnimationFrame(drag);
      };
      (window as unknown as { slow: boolean }).slow = true;
      requestAnimationFrame(drag);
    });
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=flow-key]')?.dataset.state === 'yielded', undefined, { timeout: 8000 });
    await page.evaluate(() => ((window as unknown as { slow: boolean }).slow = false));
    say((await page.getByTestId('flow').count()) === 0, 'the marks go on where the machine is too slow');
    await page.locator('[data-testid=model-reads][data-reads=flow]').click();
    await page.waitForTimeout(400);
    say((await page.getByTestId('flow').count()) === 0 && (await page.getByTestId('flow-head').count()) > 0, 'the marks come back in the same session');
    return 'frames of 45 ms stop the marks, and arrowheads stand in their place for the session';
  },
};
