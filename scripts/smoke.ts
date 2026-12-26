/**
 * The stage 1 smoke: the app starts and every rail entry opens (execution
 * prompt §10, stage 1 gate), and so do the screens beyond the rail that an
 * empty project opens too (`ALSO`: the studies of stage 5, Settings, the
 * catalogues' other tabs, the flowsheets, the protocols and the
 * depositions). The service runs with no model key whatever the shell or
 * core/.env holds, as the proof's does (an empty key stands over
 * core/.env's, which the service loads without overriding what is set), so
 * every screen opens with none, and Postdoc's says so in words; its empty
 * list of conversations says the service keeps each one with the project
 * (alpha 2.2 E.19).
 *
 * It runs the real service on loopback with dist/ mounted, so the page and its
 * /api calls share one origin the way the host serves them, and opens each
 * entry of RAIL (src/data/nav.ts) in Chromium. An entry fails on a console
 * error, an uncaught exception, the screen boundary's card, the not-found page,
 * a near-empty render, or a 500 from the service. The service writes into a
 * fresh temporary data directory and a database of the smoke's own, made on
 * the server OPENFERMENT_TEST_DATABASE_URL names (the tests' server) and
 * dropped at the end, so a smoke run never touches core/data/ or another
 * database. A project is made through the API first, and every screen must
 * open inside it.
 *
 * The map comes before all of them (ADR-021): the bare address, a site, its case and a pair draw it with no rail, name
 * or dialog, and no way on until a project has been opened in this browser; a project's own map stands at its address,
 * and Resume then opens that project.
 *
 *   pnpm build && pnpm smoke
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { SITES } from '../src/atlas/sites';
import { PROJECTS, RAIL } from '../src/data/nav';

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
/** Screens beyond the rail that open on an empty project (execution prompt §9.1 step 5), each with the test id its screen draws. */
const ALSO = [
  { label: 'Studies', to: '/proforma/studies', testid: 'proforma-studies' },
  { label: 'Settings', to: '/settings' },
  { label: 'Products', to: '/catalogues/products', testid: 'catalogues' },
  { label: 'Skills', to: '/catalogues/skills', testid: 'catalogues' },
  { label: 'Lessons', to: '/catalogues/lessons', testid: 'catalogues' },
  { label: 'Flowsheets', to: '/flowsheets', testid: 'flowsheets-held' },
  { label: 'Protocols', to: '/runbooks/protocols' },
  { label: 'Depositions', to: '/runbooks/depositions' },
];
/** What a screen says with no model key: Postdoc's callout, which the service's health makes it draw. */
const NO_KEY: Record<string, string> = { '/postdoc': 'postdoc-no-key' };
/** Where a screen says its rows are kept, on the empty project the smoke opens: Postdoc's list of conversations. */
const KEPT_WHERE: Record<string, { testid: string; words: RegExp }> = {
  '/postdoc': { testid: 'live-conversations-none', words: /\bThe service keeps each conversation with the project\b/ },
};
const SCREENS: { label: string; to: string; testid?: string }[] = [...RAIL.map((e) => ({ label: e.label, to: e.to, ...(e.to === PROJECTS ? { testid: 'home-start' } : {}) })), ...ALSO];
/** The map's addresses, each with what it draws. `<project>` is the smoke's own. */
const MAPS = [
  { to: '/', testid: 'atlas-map' },
  { to: `/site/${SITES[0].id}`, testid: 'site-panel' },
  { to: `/case/${SITES[0].id}`, testid: 'case-page' },
  { to: `/compare/${SITES[0].id}/${SITES[1].id}`, testid: 'compare-page' },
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
          if (await page.getByTestId('rail-map').isVisible().catch(() => false)) {
            if (!(await page.getByTestId('rail-map').evaluate((e) => !!e.closest('[inert]')))) problems.push('the rail stands beside it');
          }
          if ('again' in map) {
            await page.getByTestId('resume').click();
            await page.getByTestId('first-run').waitFor({ timeout: 8000 });
            const went = await page.evaluate(() => window.location.hash);
            if (went !== `#/p/${project}`) problems.push(`Resume went to ${went}`);
            await page.getByTestId('rail-map').click();
            await page.getByTestId('back-to-project').click();
            await page.getByTestId('atlas').waitFor({ state: 'detached', timeout: 8000 });
          } else if (at === `/p/${project}/map`) {
            // Opened by the address, the project is the one this browser goes on with.
            await page.waitForFunction((p) => Object.values(localStorage).some((v) => v.includes(p)), project, { timeout: 8000 });
          } else {
            // Nobody has opened a project in this browser, so there is none to go on with.
            await page.getByTestId('my-projects').waitFor({ timeout: 8000 });
            if (await page.getByTestId('resume').count()) problems.push('it offers to resume a project nobody opened here');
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
        const label = `${entry.label.padEnd(10)} #${entry.to}`;
        try {
          await page.goto(`${origin}/#${entry.to}`, { waitUntil: 'networkidle' });
          await page.waitForTimeout(500);
          if (await page.locator('[data-testid="screen-error"]').count()) {
            problems.push(`the screen could not be drawn: ${await page.locator('[data-testid="screen-error"]').innerText()}`);
          }
          const text = (await page.locator('#of-main').innerText().catch(() => '')).trim();
          if (text.length < MIN_TEXT) problems.push(`the main region drew ${text.length} characters`);
          // The one project the service holds opens by itself, and the top bar names it.
          if (await page.locator('[data-testid="project-needed"]').count()) problems.push('no project is open');
          const open = (await page.locator('[data-testid="project-switch"]').innerText().catch(() => '')).trim();
          if (open !== PROJECT.name) problems.push(`the top bar names the project ${JSON.stringify(open)}, not ${PROJECT.name}`);
          if (/Route not found/i.test(text)) problems.push('the path opened the not-found page');
          if (entry.testid && !(await page.locator(`[data-testid="${entry.testid}"]`).count())) problems.push(`the path drew no ${entry.testid} screen`);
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
      : `\nthe map's ${MAPS.length} addresses and all ${SCREENS.length} screens open with no model key: ${RAIL.length} rail entries and ${ALSO.length} more, Postdoc's saying it runs with none and that the service keeps each conversation`,
  );
  return failures.length ? 1 : 0;
}

process.exit(await main());
