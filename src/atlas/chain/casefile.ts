// A case to take away: one HTML file with a plant's chain, the tables and the words it rests on, and the general model's
// record, which opens in any browser with no service and no network. It reads what the page reads and is as pure, so the
// checks can open one (ADR-024).
import type { components } from '@/api/types.gen';
import type { FigureQuestion } from '@/lib/questions';
import type { Ground } from '../map/ground';
import { dateWord } from '../sites';
import type { ReferenceSite, SiteSource } from '../sites/types';
import { dateOf, partAsOf, sift, stands } from './asof';
import { MONTHS, monthName, monthOf } from './layers';
import { picture } from './picture';
import type { Mark, Part } from './types';
import type { Book, Figure, Spoken } from './work';

type Preview = components['schemas']['LibraryPreview'];
export interface CaseFile {
  site: ReferenceSite;
  book: Book;
  /** The day it is taken away, and the day it is seen from, if that is another. */
  made: string;
  edition: string;
  day: string | null;
  /** Without the name of whoever asked: a file goes further than a person who raised a question may mean to. */
  questions: Omit<FigureQuestion, 'by'>[];
  /** The general model as the service drew it. Null where it had not been read. */
  preview: Preview | null;
  /** The world, and the closer ground round the plant. */
  grounds: Ground[];
}

const MARKS: Record<Mark, string> = { said: 'Stated by the plant or its owner', record: 'Public record', worked: 'Calculated by openFerment', if: 'Calculated with an assumption', unknown: 'Unknown' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const slug = (s: string) => s.replace(/[^\w-]+/g, (x) => `.${[...x].map((c) => c.codePointAt(0)!.toString(36)).join('')}.`);
const link = (url: string, words: string) => (/^https?:\/\//.test(url) ? `<a href="${esc(url)}" rel="noreferrer">${esc(words)}</a>` : esc(words));
const mark = (m: Mark) => `<i class="m ${m}" title="${MARKS[m]}"></i><span class="sr">${MARKS[m]}: </span>`;
/** A day of any year, as “11-01”. */
const yearDay = (d: string) => dateWord(`2000-${d}`).replace(/ 2000$/, '');
const num = (v: number | null, blank = 'unpublished') => (v === null ? `<span class="soft">${esc(blank)}</span>` : v.toLocaleString('en-US', { maximumFractionDigits: 6 }));

export function caseFile({ site, book, made, edition, day, questions, preview, grounds }: CaseFile): string {
  /** Everything a page of the file names, so that each has its own place in it. */
  const figures = new Map<string, Figure>();
  const words = new Set<string>();
  const tables = new Set<string>();
  const cell = (f: Figure) => f.read?.from === 'table' && f.id.includes('/');
  const cite = (f: Figure, bare = false): string => {
    const text = esc(bare ? f.number : f.words);
    if (cell(f)) {
      const [table, row] = f.id.split('/');
      tables.add(table);
      return `<a class="n" href="#r-${slug(`${table}/${row}`)}">${text}</a>`;
    }
    figures.set(f.id, f);
    return `<a class="n" href="#f-${slug(f.id)}">${text}</a>`;
  };
  const rests = (keys: string[] = []) => keys.map((k) => (words.add(k), `<a class="src" href="#w-${slug(k)}">source</a>`)).join(' ');
  const said = (s: Spoken, keys?: string[]) => `${mark(s.mark)}${s.parts.map((p) => ('text' in p ? esc(p.text) : cite(p.figure, p.bare))).join('')} ${rests(keys)}`;
  const heldWords = (h: { later: number; undated: number }, what: string) =>
    h.later || h.undated ? `<p class="soft">Left out as of ${esc(dateWord(day))}: ${[h.later && `${h.later} ${what} from later evidence`, h.undated && `${h.undated} from pages without a date`].filter(Boolean).join(', ')}.</p>` : '';

  const part = (p0: Part, month?: string): string => {
    const { shown: p, ...held } = partAsOf(book, p0, day);
    const head = `<h4>${esc(p0.head)}${'note' in p0 && p0.note ? ` <small>${esc(p0.note)}</small>` : ''}</h4>`;
    const foot = heldWords(held, 'part');
    if (!p) return `<section>${head}${foot}</section>`;
    const list = (rows: string[]) => `<ul>${rows.map((r) => `<li>${r}</li>`).join('')}</ul>`;
    const bars = (rows: { name: string; figure: Figure }[]) => {
      const most = Math.max(...rows.map((r) => r.figure.value ?? 0));
      return `<table class="bars">${rows.map((r) => `<tr><th>${esc(r.name)}</th><td>${cite(r.figure)}</td><td class="bar"><i style="width:${most ? (((r.figure.value ?? 0) / most) * 100).toFixed(1) : 0}%"></i></td></tr>`).join('')}</table>`;
    };
    const cells = (g: Extract<Part, { as: 'bars' }>['rows'], show: Extract<Part, { as: 'bars' }>['show']) => book.rows(g).map((r) => ({ name: [r.name, r.of].filter(Boolean).join(', '), figure: book.cell(g.table, r.id, g.column, show) }));
    const year = (rows: NonNullable<Extract<Part, { as: 'steps' }>['year']>) => list(rows.map((r) => `<b>${esc(r.name)}</b> ${esc([...r.spans.map((s) => `${yearDay(s.from)} to ${yearDay(s.to)}${s.most ? `, mostly ${yearDay(s.most[0])} to ${yearDay(s.most[1])}` : ''}`)].join('; '))} ${rests(r.rests)}`));
    let body = '';
    if (p.as === 'lines') body = list(p.lines.map((l) => said(book.line(l), l.rests)));
    if (p.as === 'stats') body = list(p.stats.map((s) => `${mark(book.figure(s.figure).mark)}${cite(book.figure(s.figure))} ${esc(s.under)}`));
    if (p.as === 'bars' || p.as === 'series') body = bars(cells(p.rows, p.show));
    if (p.as === 'said') body = bars(p.bars.map((b) => ({ name: b.label, figure: book.figure(b.figure) })));
    if (p.as === 'split') body = `<p>${cite(book.figure(p.whole))} in total</p>${bars(p.slices.map((s) => ({ name: s.label, figure: book.figure(s.figure) })))}`;
    if (p.as === 'steps') body = `<ol>${p.steps.map((s) => `<li><b>${esc(s.name)}</b>${list(s.lines.map((l) => said(book.line(l), l.rests)))}</li>`).join('')}</ol>${p.year ? `${p.yearOf ? `<p class="soft">${esc(p.yearOf)}</p>` : ''}${year(p.year)}` : ''}`;
    if (p.as === 'months') body = `${month ? `<p>The map above is coloured by ${monthName(month)}.</p>` : ''}${bars(MONTHS.map((name, i) => ({ name, figure: book.cell(p.table, p.row, `m${String(i + 1).padStart(2, '0')}`) })))}${p.year ? year(p.year) : ''}`;
    if (p.as === 'model') body = `<p>${esc(p.says)} <a href="#model">The model’s own record</a> is separate from the published information.</p>`;
    return `<section>${head}${body}${foot}</section>`;
  };

  // ── the views, and what each names ─────────────────────────────────
  const views = book.chain.views.map((v) => {
    const tabs = v.tabs?.length ? v.tabs : [undefined];
    const month = monthOf(v);
    const unknown = book.unknowns(v.id);
    return `<section class="view" id="v-${v.id}"><h2>${esc(v.title)}</h2>${tabs.map((t, i) => `${t && i ? `<h3>${esc(t.title)}</h3>` : ''}${picture(book, v, t?.id, day, grounds)}${[...(i ? [] : v.parts), ...(t?.parts ?? [])].map((p) => part(p, month)).join('')}`).join('')}${
      unknown.length ? `<section><h4>Unknown <small>no answer in the public sources reviewed</small></h4><ul>${unknown.map((u) => `<li>${mark('unknown')}${esc(u.asks)} <span class="soft">Evidence needed: ${esc(u.settles)}</span></li>`).join('')}</ul></section>` : ''
    }</section>`;
  });
  const card = (['in', 'made', 'out'] as const).map((side) => {
    const { shown, ...held } = sift(book.chain.card[side].map((l) => ({ l, s: book.line(l) })), (x) => x.s, day);
    return `<tr><th>${{ in: 'Feedstock', made: 'Production', out: 'Products' }[side]}</th><td>${shown.map((x) => `<p>${said(x.s, x.l.rests)}</p>`).join('')}${heldWords(held, 'sentences')}</td></tr>`;
  });
  const differ = sift(book.chain.differ, (d) => d.sides.map((s) => book.figure(s.figure)).find((f) => stands(f, day) !== 'out') ?? book.figure(d.sides[0].figure), day).shown.map((d) => `<li>${esc(d.says)}<ul>${d.sides.map((s) => `<li>${mark(book.figure(s.figure).mark)}${cite(book.figure(s.figure))} ${esc(s.who)}</li>`).join('')}</ul></li>`);

  // ── what they rest on ──────────────────────────────────────────────
  const sourceLine = (s: SiteSource | null, locator?: string) => (s ? `<p class="soft">${link(s.url, s.title)}, ${esc(s.publisher)}, ${esc(dateWord(s.date))}${locator ? `. ${esc(locator)}` : ''}</p>` : '');
  const quoted = (r: Extract<Figure['read'], { from: 'words' }>) => `${r.asWritten ? `<p class="soft">As written: ${esc(r.asWritten)}</p>` : ''}${r.quote ? `<blockquote>${esc(r.quote)}</blockquote>` : ''}${r.translated ? `<p class="soft">In English: ${esc(r.translated)}</p>` : ''}${sourceLine(r.source, r.locator)}`;
  const entry = (f: Figure): string => {
    const t = f.read?.from === 'table' ? f.read : null;
    if (t) tables.add(t.id);
    return `<article id="f-${slug(f.id)}"><h4>${esc(f.words)}</h4><p>${mark(f.mark)}${esc(f.says)}${f.when ? `, ${esc(f.when)}` : ''}${f.si ? ` <span class="soft">(about ${esc(f.si)})</span>` : ''}</p>${f.supposes ? `<p><b>Assumption:</b> ${esc(f.supposes)}</p>` : ''}${
      f.sum ? `<p>${esc(f.sum)}.</p>${f.inputs.length ? `<ul>${f.inputs.map((x) => `<li>${esc(x.says)}: ${x.read?.from === 'given' ? esc(x.number) : cite(x)}</li>`).join('')}</ul>` : ''}${f.holes.length ? `<p class="soft">Not included because no value was published: ${esc(f.holes.join(', '))}.</p>` : ''}` : ''
    }${f.read?.from === 'words' ? quoted(f.read) : ''}${t ? `<p class="soft">Row <a href="#r-${slug(`${t.id}/${t.row.id}`)}">${esc(t.row.name)}</a>, column ${esc(t.column.says)}: ${num(t.cell, t.table.blank)} ${esc(t.column.unit)}</p>` : ''}</article>`;
  };
  // An entry may name another, so the list grows as it is written.
  const entries: string[] = [];
  for (const f of figures.values()) entries.push(entry(f));
  const statements = [...words].map((k) => {
    const r = book.rest(k);
    return `<article id="w-${slug(k)}"><h4>${mark(r.mark)}${esc(r.says)}</h4>${quoted(r.read)}</article>`;
  });
  for (const f of figures.values()) if (f.read?.from === 'table') tables.add(f.read.id);
  const kept = [...tables].sort().filter((id) => stands(dateOf(book.table(id).paper.released), day) === 'out');
  const sheets = kept.map((id) => {
    const t = book.table(id);
    const p = t.paper;
    return `<details id="t-${slug(id)}"><summary><b>${esc(t.says)}</b>, ${esc(t.when)} <span class="soft">${esc(p.credit)}, ${t.rows.length} rows</span></summary><dl><dt>Source</dt><dd>${link(p.url, p.title)}, ${esc(p.publisher)}</dd><dt>Edition</dt><dd>${esc(p.edition)}</dd><dt>Published</dt><dd>${esc(dateWord(p.released))}</dd><dt>Accessed</dt><dd>${esc(dateWord(p.readOn))}</dd><dt>Terms</dt><dd>${esc(p.terms)}</dd><dt>Changes</dt><dd>${esc(p.changes)}</dd><dt>SHA-256</dt><dd><code>${esc(p.sha256)}</code></dd></dl>${t.note ? `<p class="soft">${esc(t.note)}</p>` : ''}<div class="wide"><table><tr><th>${esc(t.row)}</th>${t.columns.map((c) => `<th>${esc(c.says)} <small>${esc(c.unit)}</small></th>`).join('')}</tr>${t.rows.map((r) => `<tr id="r-${slug(`${id}/${r.id}`)}"><th>${esc([r.name, r.of].filter(Boolean).join(', '))}</th>${r.values.map((v) => `<td>${num(v, t.blank)}</td>`).join('')}</tr>`).join('')}</table></div></details>`;
  });
  const facts = sift(site.facts, (f) => dateOf(f.date), day);
  const stated = facts.shown.map((f) => `<article id="d-${slug(f.key)}"><h4>${esc(f.label)}</h4><p>${esc(f.says)}</p>${f.quote ? `<blockquote>${esc(f.quote)}</blockquote>` : '<p class="soft">This document has not been read. It is listed as a possible source.</p>'}${f.translated ? `<p class="soft">In English: ${esc(f.translated)}</p>` : ''}${sourceLine(site.sources.find((s) => s.id === f.source) ?? null, f.locator)}</article>`);

  // ── the general model, apart ───────────────────────────────────────
  const sheet = preview?.sheet;
  const flow = (s: NonNullable<typeof sheet>['streams'] extends (infer U)[] | undefined ? U : never) => s.values?.find((v) => v.ref.endsWith(':massFlow'));
  const beside = site.model;
  const model = !beside ? '' : `<section class="model" id="model"><h2>Example model</h2><p>${esc(beside.name)}, from the BioSTEAM library, at the library’s default size. ${esc(beside.why)} <b>It represents no specific facility.</b> None of these numbers is a published figure for ${esc(site.name)}.</p>${
    sheet
      ? `<p class="soft">${esc(preview!.package)}, ${esc(preview!.simulator)}, built ${esc(preview!.builtAt)}.</p><details><summary>${sheet.units?.length ?? 0} units</summary><table><tr><th>Unit</th><th>Type</th></tr>${(sheet.units ?? []).map((u) => `<tr><th>${esc(u.id)}</th><td>${esc(u.type)}</td></tr>`).join('')}</table></details><details><summary>${sheet.streams?.length ?? 0} streams</summary><table><tr><th>Stream</th><th>From</th><th>To</th><th>Mass flow</th></tr>${(sheet.streams ?? []).map((s) => `<tr><th>${esc(s.id || s.key)}</th><td>${esc(s.from)}</td><td>${esc(s.to)}</td><td>${typeof flow(s)?.value === 'number' ? `${num(flow(s)!.value as number)} ${esc(flow(s)!.unit)}` : ''}</td></tr>`).join('')}</table></details>`
      : '<p>The model had not loaded when this file was made, so its data is not included.</p>'
  }</section>`;

  const asked = questions.length ? `<section id="questions"><h2>Questions</h2><ul>${questions.map((q) => `<li>${esc(q.words)}<br><span class="soft">About ${esc(q.about)}. ${esc(dateWord(q.at.slice(0, 10)))}.</span></li>`).join('')}</ul></section>` : '';
  const data = JSON.stringify({ made, edition, asOf: day, site: { ...site, facts: facts.shown }, chain: day ? undefined : book.chain, tables: Object.fromEntries(kept.map((id) => [id, book.table(id)])), questions, model: preview }).replace(/</g, '\\u003c');
  const nav = [...book.chain.views.map((v) => [`v-${v.id}`, v.title]), ['figures', 'All figures'], ['words', 'Source statements'], ['tables', 'Data tables'], ...(beside ? [['model', 'Example model']] : [])];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(site.name)}: openFerment case file</title><style>${STYLE}</style></head><body><main>
<header><p class="soft">openFerment case file, exported ${esc(dateWord(made))}${day ? `, using documents published by ${esc(dateWord(day))}` : ''}. Reference sites edition ${esc(edition)}.</p><h1>${esc(site.name)}</h1><p>${esc(site.place)}. ${day ? '' : esc(site.summary)}</p><table class="card">${card.join('')}</table>
<nav>${nav.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join(' ')}</nav>
<ul class="key">${(Object.keys(MARKS) as Mark[]).map((m) => `<li><i class="m ${m}"></i>${MARKS[m]}</li>`).join('')}</ul></header>
${views.join('\n')}
${differ.length ? `<section id="differ"><h2>Sources disagree</h2><ul>${differ.join('')}</ul></section>` : ''}
${asked}
<section id="figures"><h2>All figures</h2><p class="soft">Each figure links to its source or shows its calculation.</p>${entries.join('\n')}</section>
<section id="words"><h2>Source statements</h2>${statements.join('\n')}<h3>Statements about this plant</h3>${stated.join('\n')}${heldWords(facts, 'statements')}</section>
<section id="tables"><h2>Data tables</h2><p class="soft">Complete, exactly as the map stores them, each with its publisher’s terms.</p>${sheets.join('\n')}</section>
${model}
<footer class="soft"><p>This file works offline. Map data: Natural Earth, public domain. Machine-readable data is at the end of this file, in the element with id <code>case</code>.</p></footer>
</main><script type="application/json" id="case">${data}</script><script>addEventListener('hashchange',o);function o(){var e=document.getElementById(decodeURIComponent(location.hash.slice(1)));for(var d=e;d;d=d.parentElement)if(d.tagName==='DETAILS')d.open=true;if(e)e.scrollIntoView()}o()</script></body></html>`;
}

const STYLE = `:root{color-scheme:light dark;--ink:#17201c;--soft:#5b6761;--line:#d9dfda;--paper:#fbfcfa;--record:#1f7a82;--if:#b8740e;--model:#6b46c9;--land:#eef0ea;--sea:#dfe9ec;--drawn:#a5552a}
@media(prefers-color-scheme:dark){:root{--ink:#e8ede9;--soft:#a3afa8;--line:#34403a;--paper:#151c18;--record:#6cc3cb;--if:#f0b45a;--model:#b7a0f5;--land:#27312c;--sea:#1b2629;--drawn:#d98a5c}}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 "IBM Plex Sans",system-ui,sans-serif}main{max-width:820px;margin:0 auto;padding:28px 18px 80px}h1{font-size:27px;line-height:1.2;margin:.2em 0}h2{font-size:21px;margin:2.2em 0 .5em;padding-top:.6em;border-top:2px solid var(--ink)}h3{font-size:17px;margin:1.6em 0 .4em}h4{font-size:15px;margin:1.2em 0 .3em}h4 small,.soft{color:var(--soft);font-weight:400;font-size:13px}p{margin:.35em 0}ul,ol{margin:.3em 0;padding-left:1.2em}li{margin:.25em 0}a{color:inherit;text-underline-offset:3px}a.n{font-weight:600;font-variant-numeric:tabular-nums;text-decoration-style:dotted}a.src{font-size:12px;color:var(--soft)}
table{border-collapse:collapse;font-size:13.5px}th,td{padding:4px 10px 4px 0;text-align:left;vertical-align:top;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums}th{font-weight:500}.wide{overflow-x:auto}.bars{width:100%}.bars td.bar{width:45%}.bars i{display:block;height:7px;margin-top:7px;background:var(--record)}.card th{white-space:nowrap}
blockquote{margin:.4em 0;padding:.2em 0 .2em 12px;border-left:3px solid var(--line)}article{padding:.2em 0 .7em;border-bottom:1px solid var(--line)}article:target,tr:target{background:color-mix(in srgb,var(--record) 14%,transparent)}dl{display:grid;grid-template-columns:90px 1fr;font-size:13px;gap:2px 10px}dd{margin:0;overflow-wrap:anywhere}details{margin:.6em 0}summary{cursor:pointer}nav{display:flex;flex-wrap:wrap;gap:4px 16px;margin:1em 0}
.m{display:inline-block;width:10px;height:10px;margin-right:6px;border-radius:2px;background:var(--ink)}.m.record{background:var(--record)}.m.worked{background:linear-gradient(135deg,transparent 50%,var(--record) 50%);box-shadow:inset 0 0 0 1.5px var(--record)}.m.if{border-radius:50%;background:var(--if)}.m.unknown{background:none;box-shadow:inset 0 0 0 1.5px var(--soft)}.key{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:2px 16px;font-size:13px}.sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}
.model{color:var(--model)}.model h2{border-color:var(--model)}figure{margin:1em 0}figure svg{display:block;width:100%;height:auto;border-radius:8px;background:var(--sea)}figcaption{font-size:12.5px;color:var(--soft)}code{font-size:11.5px;overflow-wrap:anywhere}@media print{nav,script{display:none}details{display:block}}`;
