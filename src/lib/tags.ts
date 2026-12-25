// The units and streams a text names, by the tags of the record it was
// written about.
//
// A claim names a unit or a stream by its tag as the record writes it, and the
// page that shows the record can point at it. Only a tag the record holds is
// read as one, whole and as written: `R303` in a record that lists R303, and
// never the `R303` of `R303_1`. A tag that is also a plain word or a plain
// number (`water`, `34`) is one only straight after the word unit or stream.

/** A piece of a text: words, or a tag with the ref of the thing it names. */
export type TaggedPiece = string | { text: string; ref: string };

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/** Whether a tag names its thing alone: it holds a letter and a digit, or letters around an underscore. */
const standsAlone = (tag: string) => /[A-Za-z]/.test(tag) && /[\d_]/.test(tag);

/**
 * `text` in pieces, each tag of `refs` (`unit:<id>`, `stream:<key>`) among
 * them. A tag a unit and a stream share is the one the word before it says,
 * and the unit when no word does.
 */
export function taggedPieces(text: string, refs: ReadonlySet<string>): TaggedPiece[] {
  const tags = new Map<string, { unit: boolean; stream: boolean }>();
  for (const ref of refs) {
    const i = ref.indexOf(':');
    const kind = ref.slice(0, i);
    const tag = ref.slice(i + 1);
    // A value's ref names its unit's or stream's, which the set holds itself.
    if ((kind !== 'unit' && kind !== 'stream') || !tag || !text.includes(tag)) continue;
    const held = tags.get(tag) ?? { unit: false, stream: false };
    held[kind] = true;
    tags.set(tag, held);
  }
  if (!tags.size) return [text];
  const longestFirst = [...tags.keys()].sort((a, b) => b.length - a.length);
  const found = new RegExp(`(?<![\\w.-])(?:(units?|streams?)(\\s+))?(${longestFirst.map(escaped).join('|')})(?!\\w)(?![.,]\\d)(?!-\\w)`, 'gi');
  const out: TaggedPiece[] = [];
  let at = 0;
  for (const m of text.matchAll(found)) {
    const [whole, noun, space, tag] = m;
    const held = tags.get(tag);
    // The search reads the noun in any case; a tag is read as it is written.
    if (!held || (!noun && !standsAlone(tag))) continue;
    const said = noun?.toLowerCase().startsWith('stream') ? 'stream' : noun ? 'unit' : null;
    if (said && !held[said] && !standsAlone(tag)) continue;
    const kind = said && held[said] ? said : held.unit ? 'unit' : 'stream';
    const from = (m.index ?? 0) + (noun ? noun.length + space.length : 0);
    if (from > at) out.push(text.slice(at, from));
    out.push({ text: tag, ref: `${kind}:${tag}` });
    at = (m.index ?? 0) + whole.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
