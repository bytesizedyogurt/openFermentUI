/**
 * The continuous view, walked (ADR-020): a unit found by its tag, its duty traced and pinned; the glass taken outward to
 * the general reference, where the service says whether that view mattered to the duty, then inward to what the unit
 * holds, and home to the same trace each way; its utility loop drawn; and a change to an input the duty depends on,
 * refused with a message while it is no number, reviewed, run once on the engine, compared on the drawing and left
 * again.
 *
 * The unit and its input are read from the record, so the walk names no tag of a plant: the first user of a cooling loop
 * whose duty depends on a temperature a person can set. The number on the screen is worked out again here from the two
 * records the service serves, and the first record is read before and after to show that nothing in it moved.
 */
import type { Page } from 'playwright';
import type { FlowsheetSheet, ValueTrace } from '../src/lib/sheet';

type Influence = { verdict: { standing: string; title: string } };

export interface ViewWalk {
  page: Page;
  origin: string;
  project: string;
  /** The run's record on the sheet. */
  record: string;
  step: (name: string, body: () => Promise<string>) => Promise<void>;
  /** How long the engine may take over the alternative. */
  runTimeout: number;
}

/** The figures of a line of the screen, its typographic minus read as a sign. */
const figures = (text: string): number[] => (text.replace(/,/g, '').replace(/−/g, '-').match(/[-+]?\d+(?:\.\d+)?/g) ?? []).map(Number);

export async function walkView({ page, origin, project, record, step, runTimeout }: ViewWalk): Promise<void> {
  const by = (id: string) => page.getByTestId(id);
  const read = async <T>(path: string): Promise<T> => {
    const answered = await page.request.get(`${origin}/api/flowsheets/${encodeURIComponent(path.split('/')[0])}/${path.split('/').slice(1).join('/')}`, {
      headers: { 'X-OpenFerment-Project': project },
    });
    if (!answered.ok()) throw new Error(`GET ${path} answered ${answered.status()}`);
    return (await answered.json()) as T;
  };
  const before = await read<FlowsheetSheet>(`${record}/sheet`);
  let unit = '';
  let duty = '';
  let input: ValueTrace['settable'][number] | undefined;
  let loop = '';
  for (const l of before.loops.filter((x) => x.kind === 'cooling')) {
    for (const u of l.users) {
      const ref = before.units.find((x) => x.id === u.unitId)?.duty?.ref;
      if (!ref || input) continue;
      const trace = await read<ValueTrace>(`${record}/trace?ref=${encodeURIComponent(ref)}`);
      input = trace.settable.find((p) => p.relation === 'input' && p.unit === 'K');
      if (input) [unit, duty, loop] = [u.unitId, ref, l.id];
    }
  }

  const openDuty = async () => {
    await page.goto(`${origin}/#/p/${encodeURIComponent(project)}/sheet/${encodeURIComponent(record)}`);
    await by('sheet-canvas').waitFor();
    await page.keyboard.press('Control+k');
    await page.keyboard.type(unit);
    await page.getByRole('option').first().waitFor();
    await page.keyboard.press('Enter');
    await by('unit-panel').waitFor();
    await by('value-row').filter({ hasText: /duty/i }).first().click();
    await by('trace-panel').waitFor();
  };
  const equation = () => by('trace-equation').first().innerText();

  await step('A result held, outward and inward', async () => {
    if (!input) throw new Error('no user of a cooling loop has a duty that rests on a temperature a person can set');
    await openDuty();
    const worked = await equation();
    await by('pin-this').first().click();
    await by('held').first().waitFor();
    // Outward, to the general reference every plant has: the same question asked of the service and read on the screen.
    await by('look-wider').first().click();
    await by('scale-stage').waitFor();
    const said = await read<Influence>(`${record}/influence?of=reference:atmosphere&on=${encodeURIComponent(duty)}`);
    await by('ruler-stop').filter({ hasText: /atmosphere/i }).first().click();
    await by('scale-title').filter({ hasText: /atmosphere/i }).waitFor();
    if (!/general reference/i.test(await by('scale-standing').innerText())) throw new Error('the atmosphere stands with no word that it is general reference');
    await by('influence').first().getByText(said.verdict.title).first().waitFor();
    await by('held').first().waitFor();
    await by('scale-return').first().click();
    await by('trace-panel').waitFor();
    if ((await equation()) !== worked) throw new Error('coming back from outside changed what the trace says');
    // Inward, to the unit itself and then to what it holds.
    await by('look-closer').first().click();
    await by('scale-stage').waitFor();
    const built = await by('scale-title').innerText();
    await by('path-contents').click();
    const inside = await by('ruler-stop').count();
    await by('scale-return').first().click();
    await by('trace-panel').waitFor();
    if ((await equation()) !== worked) throw new Error('coming back from inside changed what the trace says');
    return `${unit}'s duty pinned; the atmosphere says “${said.verdict.title}”, as the service does; inward to ${built.replace(/\s+/g, ' ')}, then its contents, with ${inside} views on the ruler; both ways home to the same trace`;
  });

  await step('A utility loop', async () => {
    const held = before.loops.find((l) => l.id === loop);
    if (!held) throw new Error('the record holds no cooling loop with such a user');
    await by('utilities').click();
    await page.locator(`[data-testid="loop-choice"][data-loop="${loop}"]`).click();
    // The unit stays selected on its loop, its trace open. Escape steps back once a press: the trace, then the
    // selection, and with nothing selected the panel is the loop's own.
    await page.locator(`[data-testid="sheet-unit"][data-unit="${unit}"]`).waitFor();
    await page.keyboard.press('Escape');
    await by('unit-panel').waitFor();
    await page.keyboard.press('Escape');
    await by('loop-panel').waitFor();
    const [drawn, wanted] = [await by('sheet-unit').count(), new Set([...held.users.map((u) => u.unitId), ...(held.supplier ? [held.supplier] : [])]).size];
    if (drawn !== wanted) throw new Error(`the loop is drawn with ${drawn} units, and the record names ${wanted}`);
    return `${held.label.toLowerCase()} drawn with the ${wanted} units the record names on it, and its own panel beside it`;
  });

  await step('An alternative run and compared', async () => {
    if (!input || typeof input.value !== 'number') throw new Error('there is no input to change');
    await openDuty();
    const worked = await equation();
    await by('try-change').first().click();
    if (await by('try-change-go').count()) await by('try-change-go').first().click();
    const field = by('change-value').first();
    const held = Number(await field.inputValue());
    await field.fill('a word');
    if (await by('change-keep').isEnabled()) throw new Error('the draft took a word for a value');
    await field.fill(String(held - 1));
    await by('change-keep').click();
    await page.getByRole('button', { name: /^Review draft/ }).first().click();
    await by('draft-review').waitFor();
    await by('draft-run').click();
    await by('draft-done').waitFor({ timeout: runTimeout });
    await by('draft-compare').click();
    await by('compare-panel').waitFor();
    const row = by('pair-row').and(page.locator(`[data-ref="${duty}"]`)).first();
    await row.waitFor();
    const shown = await row.innerText();
    // The alternative's own record, by the run its name on the sheet states, and the difference worked out from it.
    const state = await page.request.get(`${origin}/api/runs`, { headers: { 'X-OpenFerment-Project': project } });
    const alternative = (await by('compare-names').innerText()).match(/Alternative, run\s+([0-9a-f]{6})/)?.[1];
    if (!alternative) throw new Error('the alternative stands on the screen with no run id');
    const rows = (await state.json()) as { id: string }[] | { runs: { id: string }[] };
    const id = (Array.isArray(rows) ? rows : rows.runs).map((r) => r.id).find((r) => r.replace(/^run-/, '').startsWith(alternative));
    if (!id) throw new Error(`the service lists no run ${alternative}`);
    const after = await read<FlowsheetSheet>(`${id.startsWith('run-') ? id : `run-${id}`}/sheet`);
    const of = (sheet: FlowsheetSheet) => sheet.units.find((u) => u.id === unit)?.duty?.value;
    const [a, b] = [of(before), of(after)];
    if (typeof a !== 'number' || typeof b !== 'number' || a === b) throw new Error(`the two records hold ${a} and ${b} for one duty`);
    const share = ((Math.abs(b) - Math.abs(a)) / Math.abs(a)) * 100;
    if (!figures(shown).some((n) => Math.abs(n - share) <= Math.abs(share) * 0.006)) throw new Error(`the screen says “${shown.replace(/\s+/g, ' ')}”, and the records give ${share.toPrecision(4)} %`);
    await by('compare-back').first().click();
    await by('trace-panel').waitFor();
    if ((await equation()) !== worked) throw new Error('the way back from the comparison ends on another trace');
    if (JSON.stringify(await read<FlowsheetSheet>(`${record}/sheet`)) !== JSON.stringify(before)) throw new Error('the first run’s record reads otherwise after the alternative ran');
    return `${unit}'s input moved by one degree and run as ${alternative}; its duty differs by ${share.toPrecision(3)} % on the screen and in the two records; one press back to the first trace, its record unchanged`;
  });
}
