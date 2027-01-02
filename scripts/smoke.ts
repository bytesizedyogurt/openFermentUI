/**
 * The smoke: the app starts, and every tool and view that Find lists (src/data/nav.ts) opens on an empty project, with
 * the screens beside them (`ALSO`: the Directory and Settings). The map, the flowsheet and Goods have cases of their
 * own (`MAPS`).
 * The service runs with no model key whatever the shell or core/.env holds, as the proof's does (an empty key is over
 * core/.env's, which the service loads without overriding what is set), so every screen opens with none, and Postdoc's says so; its empty list of conversations says the service
 * stores each one with the project.
 *
 * It runs the real service on loopback with dist/ mounted, so the page and its
 * /api calls share one origin the way the host serves them, and opens each
 * of them in Chromium. A screen fails on a console error, an uncaught
 * exception, the screen boundary's card, the not-found page, a near-empty
 * render, or a 500 from the service. The service writes into a
 * fresh temporary data directory and a database of the smoke's own, made on
 * the server OPENFERMENT_TEST_DATABASE_URL names (the tests' server) and
 * dropped at the end, so a smoke run never touches core/data/ or another
 * database. A project is made through the API first, and every screen must
 * open inside it.
 *
 * The map comes before all of them (ADR-021): the bare address, a site, its case and a pair draw it with no name asked
 * and no dialog, and the bar names the service's one project, which opens by itself; a project's own map is at its
 * address, and the project's name in the bar then opens its flowsheet.
 *
 *   pnpm build && pnpm smoke
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { SITES } from '../src/atlas/sites';
import { DIRECTORY, HELD, TOOLS, VIEWS } from '../src/data/nav';

const ROOT = resolve(import.meta.dirname, '..');
const CORE = join(ROOT, 'core');
const DIST = join(ROOT, 'dist');
/** The service binds loopback only (CLAUDE.md; guard.py). */
const HOST = '127.0.0.1';
/** Chromium's own noise, which says nothing about the app. */
const IGNORE = [/Download the React DevTools/i, /favicon/i];
/** Fewer characters than this on a screen means it drew nothing. */
const MIN_TEXT = 60;
/** The server the smoke makes its database on: the tests' (core/tests/conftest.py). */
const SERVER = process.env.OPENFERMENT_TEST_DATABASE_URL?.trim() || 'postgresql://openferment:openferment@127.0.0.1:5432/openferment_test';
const PROJECT = { name: 'Smoke', by: 'Smoke Test' };
/** Screens with no card or view in the registry. */
const ALSO = [
  { label: 'Directory', to: DIRECTORY },
  { label: 'Settings', to: '/settings' },
  { label: 'Your name and data', to: '/settings/corpus' },
  { label: 'About', to: '/settings/about' },
  { label: 'Guild policy', to: '/settings/guild' },
  { label: 'Figure grammar', to: '/settings/figures' },
  { label: 'Interface kit', to: '/settings/kit' },
];
/** The test id a screen draws, where it has one. */
const DRAWS: Record<string, string> = {
  [DIRECTORY]: 'directory',
  '/intake/projects': 'projects',
  '/proforma/studies': 'proforma-studies',
  '/catalogues': 'catalogues',
  '/catalogues/products': 'catalogues',
  '/catalogues/skills': 'catalogues',
  '/catalogues/lessons': 'catalogues',
  '/flowsheets': 'flowsheets-held',
  '/engines': 'engines',
  '/engines/specifications': 'specifications',
  '/postdoc/answers': 'postdoc-answers',
  '/settings/about': 'about',
  '/settings/figures': 'figure-gallery',
  '/settings/kit': 'kit',
};
/** What a screen says with no model key: Postdoc's callout, which the service's health makes it draw. */
const NO_KEY: Record<string, string> = { '/postdoc': 'postdoc-no-key' };
/** Where a screen says its rows are kept, on the empty project the smoke opens: Postdoc's list of conversations. */
const KEPT_WHERE: Record<string, { testid: string; words: RegExp }> = {
  '/postdoc': { testid: 'live-conversations-none', words: /\bConversations are saved with the project\b/ },
};
/** What a screen says of its rows on the empty project the smoke opens. */
const SAYS_EMPTY: Record<string, string> = { '/postdoc/answers': 'No questions yet' };
/** Registry addresses whose pages belong to the map and the flowsheet. */
const OWN_CASES = new Set(['/', '/sheet', '/good']);
const OPENED = { tools: TOOLS.filter((t) => !OWN_CASES.has(t.to)), views: VIEWS.filter((v) => !OWN_CASES.has(v.to)) };
const SCREENS = [...OPENED.tools, ...OPENED.views, ...ALSO].map(({ label, to }) => ({ label, to, testid: DRAWS[to] }));
/** The map's addresses, each with what it draws. `<project>` is the smoke's own. */
const MAPS = [
  { to: '/', testid: 'atlas-map' },
  { to: `/site/${SITES[0].id}`, testid: 'site-panel' },
  { to: `/case/${SITES[0].id}`, testid: 'case-page' },
  { to: `/compare/${SITES[0].id}/${SITES[1].id}`, testid: 'compare-page' },
  { to: '/good', testid: 'chain-panel' },
  { to: '/p/<project>/map', testid: 'project-note' },
];

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, HOST, () => {
      const address = probe.address();
      probe.close(() => (typeof address === 'object' && address ? done(address.port) : fail(new Error('no port'))));
    });
  });
}

/**
 * The project's Python, with `args`. Its environment is called directly when
 * it exists: `uv run` would sync it first, and that re-points the editable
 * install when the environment is shared with another checkout.
 */
function python(args: string[]): [string, string[]] {
  const own = join(CORE, '.venv', 'bin', 'python');
  return existsSync(own) ? [own, args] : ['uv', ['run', '--all-extras', 'python', ...args]];
}

/** `address` naming database `name` on the same server. */
function onServer(address: string, name: string): string {
  const url = new URL(address);
  url.pathname = `/${name}`;
  return url.toString();
}

/** Run one database command (`python -m openferment_core.migrations`) against SERVER. */
function dbCommand(args: string[]): void {
  const [command, argv] = python(['-m', 'openferment_core.migrations', ...args]);
  const done = spawnSync(command, argv, { cwd: CORE, env: { ...process.env, OPENFERMENT_DATABASE_URL: SERVER }, encoding: 'utf8' });
  if (done.status !== 0) throw new Error(`db ${args.join(' ')} failed: ${(done.stderr || done.stdout).trim()}`);
}

function startService(port: number, dataDir: string, database: string, log: string[]): ChildProcess {
  const [command, argv] = python(['-m', 'uvicorn', 'openferment_core.api:app', '--host', HOST, '--port', String(port), '--log-level', 'warning']);
  const child = spawn(command, argv, {
    cwd: CORE,
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'OPENFERMENT_API_KEY' && k !== 'ANTHROPIC_API_KEY')),
      ANTHROPIC_API_KEY: '',
      OPENFERMENT_DIST_DIR: DIST,
      OPENFERMENT_DATA_DIR: dataDir,
      OPENFERMENT_DATABASE_URL: onServer(SERVER, database),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (b: Buffer) => log.push(b.toString()));
  child.stderr?.on('data', (b: Buffer) => log.push(b.toString()));
  return child;
}

async function waitForHealth(origin: string, child: ChildProcess, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`the service exited with code ${child.exitCode}`);
    try {
      const response = await fetch(`${origin}/api/health`);
      if (response.status === 200) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`the service did not answer /api/health within ${timeoutMs / 1000} s`);
}

/**
 * The Directory draws the registry once, and a planned address opens its own row and no other, with its box inside the
 * smallest window the app is written for (1,024 by 700 px).
 */
async function plannedRows(page: Page, origin: string): Promise<void> {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto(`${origin}/#${DIRECTORY}`);
  await page.getByTestId('tool-card').first().waitFor();
  const drawn = (await Promise.all(['tool-card', 'view-row', 'planned-row'].map((id) => page.getByTestId(id).count()))).join();
  const held = [TOOLS.length, VIEWS.length, HELD.length].join();
  if (drawn !== held) throw new Error(`the Directory draws ${drawn} cards, views and planned rows, and the registry holds ${held}`);
  const open = page.locator('[data-testid="planned-row"][aria-expanded="true"]');
  for (const p of HELD) {
    await page.goto(`${origin}/#${p.to}`);
    const row = open.filter({ has: page.getByText(p.label, { exact: true }) });
    await row.waitFor();
    if ((await open.count()) !== 1) throw new Error(`${p.to} opens ${await open.count()} rows`);
    const id = await row.getAttribute('aria-controls');
    const says = await page.locator(`#${id}`).innerText();
    if (!says.includes(p.does) || !says.includes('Waiting for:')) throw new Error(`${p.label} says ${JSON.stringify(says)}`);
    await page.waitForFunction((box) => document.getElementById(box!)!.getBoundingClientRect().bottom <= window.innerHeight, id, { timeout: 3000 }).catch(() => {
      throw new Error(`${p.label} opens its box below the window`);
    });
  }
  await page.goto(`${origin}/#/planned/none`);
  await open.waitFor({ state: 'detached' });
  await page.getByTestId('directory').waitFor();
}

/** A tool whose rows were read stays readable under the notice once the service has gone. */
async function lostService(page: Page, origin: string): Promise<void> {
  let gone = false;
  await page.route('**/api/**', (r) => (gone ? r.abort() : r.continue()));
  await page.goto(`${origin}/#/settings`, { waitUntil: 'networkidle' });
  gone = true;
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByTestId('service-away').waitFor();
  await page.evaluate(() => (location.hash = '/runbooks'));
  await page.waitForTimeout(1000);
  if (!(await page.getByRole('heading', { level: 1, name: 'Runbooks' }).isVisible())) throw new Error('Runbooks is blank');
}

/** The strains come once the service answers, with no reload. */
async function lostReply(page: Page, origin: string): Promise<void> {
  let lost = 0;
  await page.route('**/api/catalogues**', (r) => (lost++ < 8 ? r.abort() : r.continue()));
  await page.goto(`${origin}/#/geneos/hosts`);
  await page.getByText(/did not load/).first().waitFor();
  await page.getByRole('heading', { level: 1, name: 'geneOS' }).waitFor();
}

async function main(): Promise<number> {
  if (!existsSync(join(DIST, 'index.html'))) {
    console.error('✗ no build in dist/. Run `pnpm build` first.');
    return 1;
  }
  const port = await freePort();
  const origin = `http://${HOST}:${port}`;
  const dataDir = mkdtempSync(join(tmpdir(), 'openferment-smoke-'));
  const database = `openferment_smoke_${randomBytes(4).toString('hex')}`;
  try {
    dbCommand(['reset', database]);
  } catch (e) {
    console.error(`✗ ${String(e)}\n  Start PostgreSQL (\`pnpm db:up\`), or set OPENFERMENT_TEST_DATABASE_URL.`);
    rmSync(dataDir, { recursive: true, force: true });
    return 1;
  }
  const serviceLog: string[] = [];
  const service = startService(port, dataDir, database, serviceLog);
  const failures: string[] = [];

  try {
    await waitForHealth(origin, service);
    console.log(`✓ the service answers at ${origin}, serving dist/, on database ${database}`);
    const made = await fetch(`${origin}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(PROJECT),
    });
    if (made.status !== 201) throw new Error(`making the project answered ${made.status}: ${await made.text()}`);
    const project = ((await made.json()) as { id: string }).id;
    console.log(`✓ project ${project} made through the API`);

    // The environment's installed Chromium, when the repository's Playwright
    // expects a different build of it.
    const executablePath = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
    const browser = await chromium.launch(existsSync(executablePath) ? { executablePath } : {});
    try {
      // One browser through them all, so the bare address is seen once by a browser that remembers nothing and once after.
      const person = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      for (const map of [...MAPS, { ...MAPS[0], again: true }]) {
        const page = await person.newPage();
        const problems: string[] = [];
        page.on('console', (m) => m.type() === 'error' && !IGNORE.some((re) => re.test(m.text())) && problems.push(`console: ${m.text()}`));
        page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
        const at = map.to.replace('<project>', project);
        const label = `The map    #${at}${'again' in map ? ', after a project' : ''}`;
        try {
          await page.goto(`${origin}/#${at}`, { waitUntil: 'networkidle' });
          await page.getByTestId(map.testid).waitFor({ timeout: 8000 });
          if (await page.getByRole('dialog').count()) problems.push('something opened over it');
          if (await page.getByText(/your name|no project is open/i).count()) problems.push('it speaks of a name or a missing project');
          if ('again' in map) {
            await page.getByTestId('go-project').click();
            await page.getByTestId('first-run').waitFor({ timeout: 8000 });
            const went = await page.evaluate(() => window.location.hash);
            if (went !== `#/p/${project}`) problems.push(`the project's name went to ${went}`);
            await page.getByTestId('go-map').click();
            await page.getByTestId('atlas-map').waitFor({ timeout: 8000 });
            await page.getByTestId('go-project').click();
            await page.getByTestId('atlas').waitFor({ state: 'detached', timeout: 8000 });
          } else if (at === `/p/${project}/map`) {
            // Opened by the address, the project is the one this browser goes on with.
            await page.waitForFunction((p) => Object.values(localStorage).some((v) => v.includes(p)), project, { timeout: 8000 });
          } else {
            // The one project the service has opens by itself.
            await page.getByTestId('go-project').getByText(PROJECT.name).waitFor({ timeout: 8000 });
            const stays = await page.evaluate(() => window.location.hash || '#/');
            if (stays !== `#${at}`) problems.push(`the address became ${stays}`);
          }
          if (problems.length) throw new Error(problems.slice(0, 6).join('\n    '));
          console.log(`✓ ${label}`);
        } catch (e) {
          failures.push(label);
          console.log(`✗ ${label}\n    ${String(e).slice(0, 400)}`);
        }
        await page.close();
      }
      await person.close();
      for (const entry of SCREENS) {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const problems: string[] = [];
        page.on('console', (m) => {
          if (m.type() === 'error' && !IGNORE.some((re) => re.test(m.text()))) problems.push(`console: ${m.text()}`);
        });
        page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
        page.on('response', (r) => {
          if (r.status() >= 500 && r.url().startsWith(`${origin}/api/`)) problems.push(`${r.status()} from ${r.url().slice(origin.length)}`);
        });
        const label = `${entry.label.padEnd(17)} #${entry.to}`;
        try {
          await page.goto(`${origin}/#${entry.to}`, { waitUntil: 'networkidle' });
          await page.waitForTimeout(500);
          if (await page.locator('[data-testid="screen-error"]').count()) {
            problems.push(`the screen could not be drawn: ${await page.locator('[data-testid="screen-error"]').innerText()}`);
          }
          const text = (await page.locator('#of-main').innerText().catch(() => '')).trim();
          if (text.length < MIN_TEXT) problems.push(`the main region drew ${text.length} characters`);
          // The one project the service has opens by itself, and the bar names it.
          if (await page.locator('[data-testid="no-project"]').count()) problems.push('no project is open');
          const open = (await page.locator('[data-testid="go-project"]').innerText({ timeout: 5000 }).catch(() => '')).trim();
          if (open !== PROJECT.name) problems.push(`the bar names the project ${JSON.stringify(open)}, and it is ${PROJECT.name}`);
          if (/Page not found/i.test(text)) problems.push('the path opened the not-found page');
          const empty = SAYS_EMPTY[entry.to];
          if (empty && !text.includes(empty)) problems.push(`the screen does not say “${empty}”`);
          if (entry.testid && !(await page.locator(`[data-testid="${entry.testid}"]`).count())) problems.push(`the path drew no ${entry.testid} screen`);
          const next = await page.locator('.btn-primary:visible').allInnerTexts();
          if (next.length > 1 && entry.to !== '/settings/kit') problems.push(`the screen shows ${next.length} lime actions: ${next.join(', ')}`);
          const noKey = NO_KEY[entry.to];
          if (noKey && !(await page.locator(`[data-testid="${noKey}"]`).count())) problems.push('the screen does not say it runs with no model key');
          const kept = KEPT_WHERE[entry.to];
          if (kept) {
            const words = (await page.locator(`[data-testid="${kept.testid}"]`).innerText({ timeout: 5000 }).catch(() => '')).replace(/\s+/g, ' ').trim();
            if (!kept.words.test(words)) problems.push(`the screen does not say the service keeps its rows: ${JSON.stringify(words)}`);
          }
          if (problems.length) {
            failures.push(label);
            console.log(`✗ ${label}`);
            for (const p of problems.slice(0, 6)) console.log(`    ${p.slice(0, 240)}`);
          } else {
            console.log(`✓ ${label} (${text.length} characters)`);
          }
        } catch (e) {
          failures.push(label);
          console.log(`✗ ${label}\n    ${String(e).slice(0, 240)}`);
        }
        await page.close();
      }
      const cases: [string, (page: Page, origin: string) => Promise<void>][] = [
        [`Each planned address opens its row (${HELD.length})`, plannedRows],
        ['A lost service leaves what was read on screen', lostService],
        ['A lost reply is asked for again', lostReply],
      ];
      for (const [label, run] of cases)
        try {
          await run(await browser.newPage({ viewport: { width: 1440, height: 900 } }), origin);
          console.log(`✓ ${label}`);
        } catch (e) {
          failures.push(label);
          console.log(`✗ ${label}\n    ${String(e).slice(0, 400)}`);
        }
    } finally {
      await browser.close();
    }
  } catch (e) {
    failures.push(String(e));
    console.log(`✗ ${String(e)}`);
    const tail = serviceLog.join('').trim().split('\n').slice(-20).join('\n');
    if (tail) console.log(`  the service said:\n${tail}`);
  } finally {
    if (service.exitCode === null && service.signalCode === null) {
      const exited = new Promise((r) => service.once('exit', r));
      service.kill('SIGTERM');
      await exited;
    }
    rmSync(dataDir, { recursive: true, force: true });
    try {
      dbCommand(['drop', database]);
    } catch (e) {
      console.log(`  (the smoke's database ${database} was left behind: ${String(e)})`);
    }
  }

  console.log(
    failures.length
      ? `\n${failures.length} failed of ${SCREENS.length + MAPS.length + 1} addresses`
      : `\nthe map's ${MAPS.length} addresses and all ${SCREENS.length} screens open with no model key: ${OPENED.tools.length} tools, ${OPENED.views.length} views and ${ALSO.length} more, Postdoc's saying it runs with none and that the service keeps each conversation`,
  );
  return failures.length ? 1 : 0;
}

process.exit(await main());
