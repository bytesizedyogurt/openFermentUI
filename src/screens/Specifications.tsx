// The specifications of an engine and of the file format: one document of `docs/api` as the build holds it, with a
// contents list of its headings. `?section=<slug>` is a heading's address.
import { useEffect } from 'react';
import { Link2 } from 'lucide-react';
import { headingsOf, Markdown, type Heading } from '@/components/Markdown';
import { cx, StateBlock } from '@/components/ui';
import { SPECS } from '@/lib/specs';
import { useRead } from '@/lib/useRead';
import { href, useRoute } from '@/router';
import { useStore } from '@/store';

const addressOf = (doc: string, section?: string) => `/engines/specifications/${doc}${section ? `?section=${encodeURIComponent(section)}` : ''}`;

const scrollTo = (section: string) => document.getElementById(section)?.scrollIntoView({ block: 'start' });

function copyLink(address: string) {
  const at = `${window.location.origin}${window.location.pathname}${href(address)}`;
  const { toast } = useStore.getState();
  // A page served over plain HTTP from another host has no clipboard.
  (navigator.clipboard?.writeText(at) ?? Promise.reject()).then(
    () => toast({ kind: 'success', text: 'Link copied.' }),
    () => toast({ kind: 'info', text: `The browser blocked access to the clipboard. Copy this link: ${at}` }),
  );
}

function Text({ spec }: { spec: (typeof SPECS)[number] }) {
  const read = useRead(spec.load);
  const section = useRoute().query.get('section');
  // The page's tabs and the choice of document name the text, so its `#` line is left out.
  const md = read && typeof read === 'object' ? read.default.replace(/^# .*\n/, '') : null;

  useEffect(() => {
    if (!md || !section) return;
    let live = true;
    // A font that arrives after the scroll rewraps the text and moves the heading.
    void (document.fonts?.ready ?? Promise.resolve()).then(() => live && scrollTo(section));
    return () => {
      live = false;
    };
  }, [md, section]);

  if (read === null) return <StateBlock state="loading" title="Loading the specification." />;
  if (md === null) return <StateBlock state="failed" title="The specification did not load. Reload the page." />;

  const copy = (h: Heading) => (
    <button
      className="shrink-0 p-1 text-ink-soft hover:text-ink"
      onClick={() => copyLink(addressOf(spec.slug, h.slug))}
      aria-label={`Copy link to ${h.text}`}
      title={`Copy link to ${h.text}`}
    >
      <Link2 size={14} aria-hidden />
    </button>
  );

  return (
    <div className="flex items-start gap-8">
      <nav aria-label="Contents" className="sticky top-4 w-[240px] shrink-0 max-h-[calc(100vh-6rem)] overflow-y-auto">
        <ul className="text-table-dense">
          {headingsOf(md).map((h) => (
            <li key={h.slug}>
              <a
                className={cx('block py-0.5 break-words', h.depth === 3 && 'pl-3', h.slug === section ? 'text-accent' : 'text-ink-soft hover:text-ink')}
                aria-current={h.slug === section ? 'location' : undefined}
                href={href(addressOf(spec.slug, h.slug))}
                // The address of the section already named does not change, so the click scrolls.
                onClick={() => h.slug === section && scrollTo(h.slug)}
              >
                {h.text}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 max-w-[760px] flex-1 break-words">
        <p className="text-caption text-ink-soft">This text comes with this copy of the application.</p>
        <Markdown md={md} heading={copy} />
      </div>
    </div>
  );
}

export default function Specifications({ doc }: { doc?: string }) {
  const spec = SPECS.find((s) => s.slug === doc) ?? SPECS[0];
  return (
    <div data-testid="specifications">
      <nav aria-label="Documents" className="flex gap-2 mb-4">
        {SPECS.map((s) => (
          <a key={s.slug} className={cx('chip', s === spec && 'chip-active')} aria-current={s === spec ? 'page' : undefined} href={href(addressOf(s.slug))}>
            {s.name}
          </a>
        ))}
      </nav>
      {/* Keyed, so the other document's text is never shown under this one's name. */}
      <Text key={spec.slug} spec={spec} />
    </div>
  );
}
