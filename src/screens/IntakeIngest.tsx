// Documents (ADR-002). A document enters the open project's literature on the
// left (CollectCard): a paper, a report or a strain entry by its identifier, a
// file, or pasted text, split into passages and embedded on this machine by
// Sci RAG Kit. The list on the right has every document of the project, newest
// first, as the overlay brings it, with its extraction: one structured model
// response over the document's passages, every candidate anchored to a verbatim
// quote (extract.py).
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { Candidate } from '@/lib/review';
import { useStore } from '@/store';
import { href } from '@/router';
import { fetchSourceName, licenceWords } from '@/lib/intake';
import { stamp } from '@/lib/proforma';
import { projectDocuments, type LiteratureDocument } from '@/lib/literature';
import { OwnerTabs } from '@/components/OwnerTabs';
import { CollectCard } from '@/components/CollectCard';
import { ExtractButton } from '@/components/ExtractButton';
import { INTAKE_TABS } from '@/data/tabs';
import { useUnread } from '@/components/NoProject';
import { Callout, Card, EmptyState, PageHeader, SectionTitle } from '@/components/ui';

const NO_CANDIDATES: Candidate[] = [];

export default function IntakeIngest() {
  const papers = useStore((s) => s.papers);
  const unread = useUnread();
  const candidates = useStore((s) => s.overlay?.candidates ?? NO_CANDIDATES);
  const projectId = useStore((s) => s.projectId);
  const serviceUp = useStore((s) => s.serviceUp);
  const overlayProblem = useStore((s) => s.overlayProblem);

  // Who added each document and when, which the overlay's papers do not carry. Read again as the papers change.
  const [links, setLinks] = useState<ReadonlyMap<string, LiteratureDocument>>(new Map());
  const [linksLost, setLinksLost] = useState(false);
  useEffect(() => {
    if (serviceUp !== true || !projectId) return;
    const ctrl = new AbortController();
    projectDocuments(ctrl.signal).then(
      (all) => {
        setLinks(new Map(all.map((d) => [d.documentId, d])));
        setLinksLost(false);
      },
      () => !ctrl.signal.aborted && setLinksLost(true),
    );
    return () => ctrl.abort();
  }, [serviceUp, projectId, papers]);

  // Every paper the store keeps is a document the project has (ADR-002).
  const held = useMemo(() => {
    const added = (id: string) => links.get(id)?.linkedAt ?? '';
    return [...papers].sort((a, b) => added(b.id).localeCompare(added(a.id)));
  }, [papers, links]);
  const extracted = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of candidates) counts.set(c.paperId, (counts.get(c.paperId) ?? 0) + 1);
    return counts;
  }, [candidates]);

  return (
    <>
      <PageHeader
        eyebrow="Intake"
        title="Documents"
        subtitle={
          <>
            Import a paper from Europe PMC, a report from OSTI, a strain entry from the Saccharomyces Genome Database,
            a file or pasted text. openFerment saves the document&rsquo;s stated licence and splits its text into
            passages for search. A paper already in another project is linked to the existing copy.
          </>
        }
      />
      <OwnerTabs tabs={INTAKE_TABS} />

      {serviceUp === false && (
        <div className="mb-4">
          <Callout kind="warn" title="The service is not responding">
            Documents cannot be added or extracted. This page retries every few seconds.
          </Callout>
        </div>
      )}

      {serviceUp !== false && overlayProblem && (
        <div className="mb-4">
          <Callout kind="warn" title="The project's documents and records did not load">
            {overlayProblem} See the service log for details.
          </Callout>
        </div>
      )}

      <div className="grid grid-cols-[380px_minmax(0,1fr)] gap-5 items-start">
        <CollectCard />

        <Card className="p-3">
          <SectionTitle
            right={
              held.length > 0 && (
                <span className="text-caption text-ink-soft font-num">
                  {held.length} document{held.length === 1 ? '' : 's'}
                </span>
              )
            }
          >
            The project&rsquo;s documents
          </SectionTitle>
          {held.length > 0 && (
            <p className="text-caption text-ink-soft mb-3">
              Extract uses the AI model to find reported measurements. A value is refused if its quote does not match
              the document text. The other values wait in the Review queue.
            </p>
          )}
          {linksLost && (
            <p className="text-caption text-signal-error mb-3" role="alert">
              The names of who added each document did not load. Reload this page to try again.
            </p>
          )}
          {held.length === 0 ? (
            unread ? (
              <p className="text-body text-ink-soft">
                {serviceUp === false || overlayProblem ? 'The documents did not load.' : 'Loading…'}
              </p>
            ) : (
              <EmptyState title="No documents yet" body="Add a document with the form on this page." />
            )
          ) : (
            <ul className="divide-y divide-line" aria-label="Documents in this project">
              {held.map((p) => {
                const n = extracted.get(p.id) ?? 0;
                const by = links.get(p.id)?.linkedBy;
                return (
                  <li key={p.id} className="py-2 flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <a href={href(`/biorepo/paper/${p.id}`)} className="text-body leading-snug">
                        {p.title}
                      </a>
                      <div className="text-caption text-ink-soft">
                        {fetchSourceName(p.source)}
                        {p.year ? ` · ${p.year}` : ''} · <span className="font-num">{p.sections.length}</span>{' '}
                        passage{p.sections.length === 1 ? '' : 's'}
                        {p.licenceClass ? ` · ${licenceWords(p.licenceClass)}` : ''}
                        {by ? ` · added by ${by}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-2 text-caption">
                      {p.extraction ? (
                        <span
                          className="inline-flex items-center gap-1 text-ink-soft"
                          title={`Extracted ${stamp(p.extraction.at)} by ${p.extraction.models.join(' → ') || 'a model that was not recorded'}`}
                        >
                          <CheckCircle2 size={13} aria-hidden /> <span className="font-num">{p.extraction.kept}</span> saved,{' '}
                          <span className="font-num">{p.extraction.refused}</span> refused
                        </span>
                      ) : n > 0 ? (
                        <span className="inline-flex items-center gap-1 text-ink-soft">
                          <CheckCircle2 size={13} aria-hidden /> <span className="font-num">{n}</span> candidate
                          {n === 1 ? '' : 's'}
                        </span>
                      ) : (
                        <span className="text-ink-soft">not extracted</span>
                      )}
                      <ExtractButton paper={p} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
