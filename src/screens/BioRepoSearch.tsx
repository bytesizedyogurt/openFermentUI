// BioRepo → Search: the papers' own words, searched (ADR-002).
//
// A question finds passages of the open project's documents through Sci RAG
// Kit (vector and keyword, no model asked), best first, each cited to its
// document and section and opening the reader at that passage. The question is
// in the address (`?q=`), so Back from a passage and a reload show its results
// again. Ask Postdoc hands the same question to Postdoc, which answers it in a
// conversation.
import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, MessageSquare, Search as SearchIcon } from 'lucide-react';
import { useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { IntakeDown, licenceWords } from '@/lib/intake';
import { searchLiterature, type SearchResponse } from '@/lib/literature';
import { Button, Callout, Card, EmptyState, PageHeader, SectionTitle, cx } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { BIOREPO_TABS } from '@/data/tabs';

function said(e: unknown): string {
  return e instanceof IntakeDown ? `${e.message} ${e.remedy}` : String(e instanceof Error ? e.message : e);
}

const readerLink = (documentId: string, passageId: string) => href(`/biorepo/paper/${documentId}?section=${encodeURIComponent(passageId)}`);

export default function BioRepoSearch() {
  const down = useStore((s) => s.serviceUp === false);
  const asked = useRoute().query.get('q') ?? '';
  const [query, setQuery] = useState(asked);
  // Counts the times the same question was asked again, which leaves the address as it is.
  const [again, setAgain] = useState(0);
  const [found, setFound] = useState<SearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    setQuery(asked);
    setProblem(null);
    if (!asked || down) return setFound(null);
    const ctrl = new AbortController();
    setSearching(true);
    searchLiterature(asked, { signal: ctrl.signal }).then(
      (answer) => {
        if (ctrl.signal.aborted) return;
        setFound(answer);
        setSearching(false);
      },
      (e: unknown) => {
        if (ctrl.signal.aborted) return;
        setFound(null);
        setProblem(said(e));
        setSearching(false);
      },
    );
    return () => ctrl.abort();
  }, [asked, again, down]);

  const search = (event: FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (q === asked) setAgain((n) => n + 1);
    else navigate(`/biorepo/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <div>
      <PageHeader
        eyebrow="BioRepo"
        title="Search the papers"
        subtitle="Search passages in this project's documents. Each result links to its document and section."
      />
      <OwnerTabs tabs={BIOREPO_TABS} />

      {down && (
        <div className="mb-4">
          <Callout kind="warn" title="The service is not responding">
            Search is unavailable. This page retries every few seconds.
          </Callout>
        </div>
      )}

      <Card className="p-3 mb-4">
        <form className="flex flex-wrap gap-2 items-center" onSubmit={search} aria-label="Search the papers">
          <input
            className="input flex-1 min-w-[240px]"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter a question or keywords"
            aria-label="Question"
            maxLength={2000}
          />
          <Button type="submit" variant="primary" size="sm" disabled={!query.trim() || searching}>
            {searching ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <SearchIcon size={14} aria-hidden />}
            Search
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!query.trim()}
            onClick={() => navigate(`/postdoc?q=${encodeURIComponent(query.trim())}`)}
          >
            <MessageSquare size={14} aria-hidden /> Ask Postdoc
          </Button>
        </form>
        {problem && !down && (
          <p className="text-caption text-signal-error mt-2" role="alert">
            {problem}
          </p>
        )}
      </Card>

      {found && found.hits.length === 0 && (
        <Card>
          <EmptyState
            icon={<SearchIcon size={20} />}
            title="Nothing found"
            body="No matching passages in this project's documents. Try other keywords, or add documents in Intake."
          />
        </Card>
      )}
      {found && found.hits.length > 0 && (
        <Card className="p-3">
          <SectionTitle
            right={<span className="text-caption text-ink-soft font-num">{found.hits.length}</span>}
          >
            Passages
          </SectionTitle>
          {found.degradedStages.length > 0 && (
            <p className="text-caption text-ink-soft mb-2">
              Some search methods did not respond ({found.degradedStages.join(', ')}). These results may be incomplete.
            </p>
          )}
          <ol className="divide-y divide-line" aria-label="Passages found">
            {found.hits.map((h) => (
              <li key={`${h.documentId}:${h.passageId}`} className="py-2">
                <a href={readerLink(h.documentId, h.passageId)} className="text-body leading-snug">
                  {h.title}
                </a>
                <div className="text-caption text-ink-soft">
                  {h.sectionPath ?? 'Text'}
                  {h.year ? ` · ${h.year}` : ''} · {licenceWords(h.licenceClass)}
                  {h.isTable ? ' · table' : ''}
                </div>
                <p className={cx('text-caption mt-1 whitespace-pre-wrap', h.isTable && 'font-num')}>
                  {h.text.length > 600 ? `${h.text.slice(0, 600)}…` : h.text}
                </p>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}
