/**
 * The first screen's regression: the map, the plants on it and a project given its place there, walked in a real Chromium
 * on the production build. Each file of scripts/atlas-cases/ keeps the cases of one part, as
 *
 *   export const cases: Record<string, (page: Page) => Promise<string>>
 *
 * A case has a blank browser profile and a page of 1280x800 that has gone nowhere yet: `page.goto('/#/site/<id>')` opens an
 * address. It throws what fails and answers what it saw. It waits for what a person can see. An error of the page fails
 * the case it happened in.
 *
 *   pnpm build && pnpm check:atlas             a service, a database and a data directory of its own, removed after
 *   pnpm check:atlas --origin <url>            a service that is already up
 *   pnpm check:atlas --only search,filters     the cases named
 *   pnpm check:atlas --list                    their names
 *   pnpm check:atlas --shots <folder>          a picture of the page each case ended on
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, type Browser, type Page } from 'playwright';

const ROOT = resolve(import.meta.dirname, '..');
const CORE = join(ROOT, 'core');
const DIST = join(ROOT, 'dist');
const HOST = '127.0.0.1';
/** The server the check makes its database on: the tests' (core/tests/conftest.py). */
const SERVER = process.env.OPENFERMENT_TEST_DATABASE_URL?.trim() || 'postgresql://openferment:openferment@127.0.0.1:5432/openferment_test';
/** Chromium's own noise. A request a case refuses is one the case speaks of itself. */
const IGNORE = [/Download the React DevTools/i, /favicon/i, /Failed to load resource/i];
/** A case may wait for a library plant's first build, up to a minute on a slow machine. */
const CASE_MS = 150_000;

type Cases = Record<string, (page: Page) => Promise<string>>;

const { values: asked } = parseArgs({ options: { origin: { type: 'string' }, only: { type: 'string' }, shots: { type: 'string' }, list: { type: 'boolean' } } });
const words = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n').slice(0, 6).join('\n    ');

async function allCases(): Promise<Cases> {
  const all: Cases = {};
  const folder = join(import.meta.dirname, 'atlas-cases');
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.ts')).sort()) {
    const { cases } = (await import(pathToFileURL(join(folder, file)).href)) as { cases?: Cases };
    for (const [name, walk] of Object.entries(cases ?? {})) {
      if (all[name]) throw new Error(`two cases are called ${name}`);
      all[name] = walk;
    }
  }
  return all;
}

const freePort = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, HOST, () => {
      const address = probe.address();
      probe.close(() => (typeof address === 'object' && address ? done(address.port) : fail(new Error('no port'))));
    });
  });
/** The project's Python, called directly when its environment exists: `uv run` would sync it first. */
function python(args: string[]): [string, string[]] {
  const own = join(CORE, '.venv', 'bin', 'python');
  return existsSync(own) ? [own, args] : ['uv', ['run', '--all-extras', 'python', ...args]];
}
function dbCommand(args: string[]): void {
  const [command, argv] = python(['-m', 'openferment_core.migrations', ...args]);
  const done = spawnSync(command, argv, { cwd: CORE, env: { ...process.env, OPENFERMENT_DATABASE_URL: SERVER }, encoding: 'utf8' });
  if (done.status !== 0) throw new Error(`db ${args.join(' ')} failed: ${(done.stderr || done.stdout).trim()}\n  Start PostgreSQL (\`pnpm db:up\`), or set OPENFERMENT_TEST_DATABASE_URL.`);
}

/** The real service on a free loopback port over dist/, with a fresh database and an empty key. `away` removes it all. */
async function ownService(): Promise<{ origin: string; away: () => Promise<void> }> {
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('no build in dist/. Run `pnpm build` first.');
  const port = await freePort();
  const origin = `http://${HOST}:${port}`;
  const dataDir = mkdtempSync(join(tmpdir(), 'openferment-atlas-'));
  const database = `openferment_atlas_${randomBytes(4).toString('hex')}`;
  let child: ChildProcess | null = null;
  const away = async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((r) => child!.once('exit', r));
      child.kill('SIGTERM');
      const patience = setTimeout(() => child!.kill('SIGKILL'), 10_000);
      await exited;
      clearTimeout(patience);
    }
    rmSync(dataDir, { recursive: true, force: true });
    try {
      dbCommand(['drop', database]);
    } catch (e) {
      console.log(`  (the check's database ${database} could not be dropped: ${words(e)})`);
    }
  };
  try {
    dbCommand(['reset', database]);
    const url = new URL(SERVER);
    url.pathname = `/${database}`;
    const [command, argv] = python(['-m', 'uvicorn', 'openferment_core.api:app', '--host', HOST, '--port', String(port), '--log-level', 'warning']);
    const log: string[] = [];
    const service = spawn(command, argv, {
      cwd: CORE,
      env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'OPENFERMENT_API_KEY' && k !== 'ANTHROPIC_API_KEY')), ANTHROPIC_API_KEY: '', OPENFERMENT_DIST_DIR: DIST, OPENFERMENT_DATA_DIR: dataDir, OPENFERMENT_DATABASE_URL: url.toString() },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child = service;
    for (const s of [service.stdout, service.stderr]) s?.on('data', (b: Buffer) => log.push(b.toString()));
    for (const end = Date.now() + 90_000; ; await new Promise((r) => setTimeout(r, 250))) {
      if (service.exitCode !== null || Date.now() > end) throw new Error(`the service ${service.exitCode === null ? 'did not answer within 90 s' : `exited with code ${service.exitCode}`}\n${log.join('').trim().split('\n').slice(-20).join('\n')}`);
      if (await fetch(`${origin}/api/health`).then((r) => r.status === 200, () => false)) return { origin, away };
    }
  } catch (e) {
    await away();
    throw e;
  }
}

async function main(): Promise<number> {
  const all = await allCases();
  if (asked.list) {
    console.log(Object.keys(all).join('\n'));
    return 0;
  }
  const wanted = asked.only ? asked.only.split(',').map((s) => s.trim()).filter(Boolean) : Object.keys(all);
  const unknown = wanted.filter((n) => !all[n]);
  if (unknown.length || !wanted.length) {
    console.error(`no case called ${unknown.join(', ')}. The cases are ${Object.keys(all).join(', ')}.`);
    return 1;
  }
  const shots = asked.shots ? resolve(asked.shots) : null;
  if (shots) mkdirSync(shots, { recursive: true });
  const own = asked.origin ? null : await ownService();
  const baseURL = own?.origin ?? asked.origin!.replace(/\/$/, '');
  let browser: Browser | null = null;
  let failed = 0;
  let leaving = false;
  const tidy = async () => {
    await browser?.close().catch(() => undefined);
    await own?.away();
  };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(s, () => {
      if (leaving) return;
      leaving = true;
      void tidy().finally(() => process.exit(130));
    });
  try {
    // The environment's installed Chromium, when the repository's Playwright expects a different build of it.
    const executablePath = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
    browser = await chromium.launch({ ...(existsSync(executablePath) ? { executablePath } : {}), handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
    for (const name of wanted) {
      const from = Date.now();
      const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && !IGNORE.some((i) => i.test(m.text())) && errors.push(m.text().slice(0, 300)));
      let clock: ReturnType<typeof setTimeout> | undefined;
      try {
        const late = new Promise<never>((_, fail) => (clock = setTimeout(() => fail(new Error(`it took longer than ${CASE_MS / 1000} s`)), CASE_MS)));
        const saw = await Promise.race([all[name](page), late]);
        if (errors.length) throw new Error(`the page said: ${errors.join(' | ')}`);
        console.log(`✓ ${name} (${((Date.now() - from) / 1000).toFixed(1)} s): ${saw}`);
      } catch (e) {
        if (leaving) break;
        failed += 1;
        console.log(`✗ ${name} (${((Date.now() - from) / 1000).toFixed(1)} s): ${words(e)}`);
      } finally {
        clearTimeout(clock);
        if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }).catch(() => undefined);
        await context.close().catch(() => undefined);
      }
    }
  } finally {
    if (!leaving) await tidy();
  }
  console.log(failed ? `\n✗ ${failed} of ${wanted.length} cases fail` : `\n✓ all ${wanted.length} cases pass`);
  return failed ? 1 : 0;
}

process.exit(await main());
