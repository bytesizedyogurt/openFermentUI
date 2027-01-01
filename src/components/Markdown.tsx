// Minimal markdown renderer with first-class citation chips. Chips are written
// [[record-id]] in a text and become the real CitationChip component — never
// post-hoc decoration.
import React, { type ReactNode } from 'react';
import { CitationChip } from './Chip';
import { cx } from './ui';

const CHIP_RE = /\[\[([A-Za-z0-9\-]+)\]\]/g;
// Bold, italic, code, and a link to an https address, which may hold a pair of brackets as a DOI does.
const TOKEN_RE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https:\/\/(?:[^\s()]|\([^\s()]*\))+\))/g;
const LINK_RE = /^\[[^\]]+\]\(https:\/\/\S+\)$/;

export function inlineMarkdown(text: string, key = ''): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  // Split on chips first, then apply emphasis within the literal segments.
  const parts = text.split(CHIP_RE);
  parts.forEach((part, idx) => {
    if (idx % 2 === 1) {
      const id = part;
      out.push(
        id.startsWith('r-') ? (
          <CitationChip key={`${key}-c${idx}`} recordId={id} />
        ) : (
          <CitationChip key={`${key}-c${idx}`} paperId={id} />
        ),
      );
      return;
    }
    // bold, italic, code, link
    const tokens = part.split(TOKEN_RE);
    for (const t of tokens) {
      if (!t) continue;
      if (t.startsWith('**') && t.endsWith('**'))
        out.push(
          <strong key={`${key}-b${i}`} className="font-semibold">
            {inlineMarkdown(t.slice(2, -2), `${key}-b${i++}`)}
          </strong>,
        );
      else if (t.startsWith('*') && t.endsWith('*') && t.length > 2)
        out.push(
          <em key={`${key}-i${i++}`} className="italic">
            {t.slice(1, -1)}
          </em>,
        );
      else if (t.startsWith('`') && t.endsWith('`'))
        out.push(
          <code key={`${key}-m${i++}`} className="font-num text-[0.92em] bg-surface-0 px-1 rounded-input">
            {t.slice(1, -1)}
          </code>,
        );
      else if (LINK_RE.test(t)) {
        const cut = t.indexOf('](');
        out.push(
          <a
            key={`${key}-a${i}`}
            href={t.slice(cut + 2, -1)}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-dotted underline-offset-2 hover:decoration-solid"
          >
            {inlineMarkdown(t.slice(1, cut), `${key}-a${i++}`)}
          </a>,
        );
      } else out.push(<React.Fragment key={`${key}-t${i++}`}>{t}</React.Fragment>);
    }
  });
  return out;
}

// A fence is three backticks at any indent; bare backticks close it.
const FENCE_OPEN = /^(\s*)```[^`]*$/;
const FENCE_CLOSE = /^\s*```\s*$/;
const BULLET = /^\s*[-*]\s+/;
const NUMBER = /^\s*\d+\.\s+/;
const indentOf = (line: string) => line.length - line.trimStart().length;
const isItem = (line: string) => BULLET.test(line) || NUMBER.test(line);

// Whether a line ends the paragraph above it. Inside a list item a numbered line does so only as "1.", so a
// sentence that wraps before "2." stays whole.
const startsBlock = (line: string, inItem = false) =>
  FENCE_OPEN.test(line) ||
  (inItem ? BULLET.test(line) || /^\s*1\.\s+/.test(line) : isItem(line)) ||
  line.trim().startsWith('|') ||
  /^#{2,4}\s/.test(line) ||
  line.trim().startsWith('> ');

// A row's cells. `\|` is a pipe inside a cell.
const cellsOf = (row: string) =>
  row
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((c) => c.trim().replace(/\\\|/g, '|'));

export interface Heading {
  depth: 2 | 3;
  text: string;
  slug: string;
}

/** The `##` and `###` headings outside fences, by line number. */
function headingLines(lines: string[]): Map<number, Heading> {
  const found = new Map<number, Heading>();
  const used = new Set<string>();
  let fenced = false;
  lines.forEach((line, i) => {
    if (fenced) fenced = !FENCE_CLOSE.test(line);
    else if (FENCE_OPEN.test(line)) fenced = true;
    else {
      const match = line.match(/^(#{2,3})\s+(.*)$/);
      if (!match) return;
      const text = match[2].replace(/[`*]/g, '').trim();
      const base = text.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-');
      let slug = base;
      for (let n = 1; used.has(slug); n++) slug = `${base}-${n}`;
      used.add(slug);
      found.set(i, { depth: match[1].length as 2 | 3, text, slug });
    }
  });
  return found;
}

export const headingsOf = (md: string): Heading[] => [...headingLines(md.split('\n')).values()];

interface BlockOptions {
  inItem?: boolean;
  headings?: Map<number, Heading>;
  heading?: (h: Heading) => ReactNode;
}

function blocksOf(lines: string[], { inItem, headings, heading }: BlockOptions): ReactNode[] {
  const blocks: ReactNode[] = [];
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];

    // fenced code
    const fence = line.match(FENCE_OPEN);
    if (fence) {
      const indent = new RegExp(`^\\s{0,${fence[1].length}}`);
      const code: string[] = [];
      for (i++; i < lines.length && !FENCE_CLOSE.test(lines[i]); i++) code.push(lines[i].replace(indent, ''));
      i++;
      blocks.push(
        <pre key={k++} className="my-3 overflow-x-auto rounded-input bg-surface-0 p-3 font-num text-table-dense">
          {code.join('\n')}
        </pre>,
      );
      continue;
    }

    // table
    if (line.trim().startsWith('|') && lines[i + 1]?.includes('---')) {
      const header = cellsOf(line);
      const align = cellsOf(lines[i + 1]).map((c) => (c.endsWith(':') ? 'right' : 'left'));
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(cellsOf(lines[i]));
        i++;
      }
      blocks.push(
        <div key={k++} className="overflow-x-auto my-3">
          <table className="w-full border-collapse text-body">
            <thead>
              <tr className="border-b border-line">
                {header.map((h, hi) => (
                  <th
                    key={hi}
                    className={cx(
                      'text-caption font-medium text-ink-soft px-2 py-1.5',
                      align[hi] === 'right' ? 'text-right' : 'text-left',
                    )}
                  >
                    {inlineMarkdown(h, `th${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-line/60">
                  {r.map((c, ci) => (
                    <td
                      key={ci}
                      className={cx(
                        'px-2 py-1.5 align-top',
                        align[ci] === 'right' && 'text-right font-num',
                      )}
                    >
                      {inlineMarkdown(c, `t${ri}${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // list, bulleted or numbered
    if (isItem(line)) {
      const marker = BULLET.test(line) ? BULLET : NUMBER;
      const items: string[][] = [];
      while (i < lines.length && marker.test(lines[i])) {
        // An item holds the later lines indented under it. A nested marker is two or more spaces deeper.
        const own = indentOf(lines[i]);
        let end = i + 1;
        for (let j = end; j < lines.length; j++) {
          if (lines[j].trim() === '') continue;
          if (indentOf(lines[j]) < own + (isItem(lines[j]) ? 2 : 1)) break;
          end = j + 1;
        }
        const under = lines.slice(i + 1, end);
        const cut = Math.min(...under.filter((l) => l.trim()).map(indentOf));
        items.push([lines[i].replace(marker, ''), ...under.map((l) => l.slice(cut))]);
        i = end;
      }
      const List = marker === BULLET ? 'ul' : 'ol';
      blocks.push(
        <List key={k++} className={cx(marker === BULLET ? 'list-disc' : 'list-decimal', 'pl-5 my-2 space-y-1')}>
          {items.map((it, ii) => {
            // The first paragraph is the item's own words; what follows is drawn as blocks inside the item.
            let n = FENCE_OPEN.test(it[0]) ? 0 : 1;
            while (n > 0 && n < it.length && it[n].trim() !== '' && !startsBlock(it[n], true)) n++;
            return (
              <li key={ii}>
                {inlineMarkdown(it.slice(0, n).join(' '), `l${ii}`)}
                {blocksOf(it.slice(n), { inItem: true })}
              </li>
            );
          })}
        </List>,
      );
      continue;
    }

    // heading
    if (/^#{2,4}\s+/.test(line)) {
      const level = line.match(/^#+/)![0].length;
      const size = level === 2 ? 'text-section-title' : 'text-reading';
      const words = inlineMarkdown(line.replace(/^#+\s+/, ''), `h${k}`);
      const entry = headings?.get(i);
      if (entry && heading) {
        const Title = entry.depth === 2 ? 'h2' : 'h3';
        blocks.push(
          <div key={k++} className="flex items-start justify-between gap-2 mt-4 mb-1">
            <Title id={entry.slug} className={cx('min-w-0 font-semibold', size)}>
              {words}
            </Title>
            {heading(entry)}
          </div>,
        );
      } else {
        blocks.push(
          <div key={k++} className={cx('font-semibold mt-4 mb-1', size)}>
            {words}
          </div>,
        );
      }
      i++;
      continue;
    }

    // blockquote
    if (line.trim().startsWith('> ')) {
      const quoted: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoted.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={k++}
          className="border-l-2 border-line pl-3 my-2 text-ink-soft font-serif italic"
        >
          {inlineMarkdown(quoted.join(' '), `q${k}`)}
        </blockquote>,
      );
      continue;
    }

    // blank
    if (line.trim() === '') {
      i++;
      continue;
    }

    // paragraph
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i], inItem)) {
      para.push(lines[i]);
      i++;
    }
    // Guarantee forward progress. A line the paragraph loop refuses to consume
    // and no earlier branch claimed — most often a table's header row that has
    // streamed in before its |---| separator — would otherwise spin here
    // forever, allocating empty blocks until the tab dies. Render it as plain
    // text; the next token completes the table and it re-renders properly.
    if (para.length === 0) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={k++} className="my-2 leading-relaxed">
        {inlineMarkdown(para.join(' '), `p${k}`)}
      </p>,
    );
  }

  return blocks;
}

/** With `heading`, each `##` and `###` is an `h2` or `h3` with its slug as id, and the returned control beside it. */
export function Markdown({ md, className, heading }: { md: string; className?: string; heading?: (h: Heading) => ReactNode }) {
  const lines = md.split('\n');
  const headings = heading && headingLines(lines);
  return <div className={cx('text-body', className)}>{blocksOf(lines, { headings, heading })}</div>;
}
