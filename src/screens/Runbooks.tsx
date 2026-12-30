// The runbook board: every runbook in the column of its state, each with what the state means. A runbook moves from
// Draft as the bench takes it, by its lock and its depositions (src/lib/studies.ts `runbookStatusOf`).
import { useMemo } from 'react';
import { GitBranch } from 'lucide-react';
import { depositionStatusOf, runbookStatusOf, type Runbook, type RunbookStatus } from '@/lib/studies';
import { useStore } from '@/store';
import { href } from '@/router';
import { PRODUCT_CATEGORY_LABEL, RUNBOOK_STATUS_LABEL, RUNBOOK_STATUS_NOTE, RUNBOOK_STATUS_ORDER } from '@/data/labels';
import { RunbookStatusIcon } from '@/components/RunbookBits';
import { Card, StateBlock, LinkButton, PageHeader, SectionTitle, cx } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { RUNBOOK_VIEW_TABS } from '@/data/tabs';

function RunbookCard({ r, status }: { r: Runbook; status: RunbookStatus }) {
  const products = useStore((s) => s.products);
  const product = r.productId ? products.find((p) => p.id === r.productId) : undefined;
  return (
    <a
      href={href(`/runbooks/${r.id}`)}
      className="card p-3 block transition-colors hover:!border-accent/45 hover:!bg-accent-wash/40"
    >
      <span className="font-medium leading-snug">{r.title}</span>
      {product && (
        <div className="text-caption text-ink-soft mt-1 truncate">
          {product.name}
          {product.category && ` · ${PRODUCT_CATEGORY_LABEL[product.category]}`}
        </div>
      )}
      {/* Every runbook past Draft is locked, so the word stands in Draft alone. */}
      {status === 'draft' && r.lockedAt != null && <div className="text-caption text-ink-soft mt-1">locked</div>}
    </a>
  );
}

export default function Runbooks() {
  const runbooks = useStore((s) => s.runbooks);
  const depositions = useStore((s) => s.depositions);

  const columns = useMemo(() => {
    const placed = runbooks.map((r) => ({ r, status: runbookStatusOf(r, depositions) }));
    return RUNBOOK_STATUS_ORDER.map((status) => ({ status, items: placed.filter((p) => p.status === status).map((p) => p.r) })).filter(
      (c) => c.items.length > 0,
    );
  }, [runbooks, depositions]);

  // A deposition is compared with its runbook, so one whose runbook is not here waits for nothing.
  const waiting = useMemo(
    () => depositions.filter((d) => depositionStatusOf(d) === 'needs_review' && runbooks.some((r) => r.id === d.runbookId)).length,
    [runbooks, depositions],
  );

  return (
    <>
      <PageHeader title="Runbooks" subtitle="A runbook is a set of predictions to test at the bench." />
      <OwnerTabs tabs={RUNBOOK_VIEW_TABS} />

      {runbooks.length === 0 ? (
        <Card data-testid="runbooks-empty">
          <StateBlock
            icon={<GitBranch size={22} aria-hidden />}
            title="No runbooks yet"
            body="Ask Postdoc to draft a runbook, or create one from a run's page."
            action={
              <div className="flex flex-wrap gap-2 justify-center">
                <LinkButton to="/postdoc/new">Draft a runbook in Postdoc</LinkButton>
                <LinkButton to="/proforma/studies">Choose a run in All runs</LinkButton>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          <div className="flex items-center gap-5 mb-4 text-caption text-ink-soft">
            <span>
              <span className="font-num text-ink">{runbooks.length}</span> runbook{runbooks.length === 1 ? '' : 's'}
            </span>
            <span>
              <span className={cx('font-num', waiting > 0 ? 'text-signal-warn' : 'text-ink')}>{waiting}</span> bench run
              {waiting === 1 ? '' : 's'} to compare
            </span>
          </div>

          <div className="grid grid-cols-4 gap-5">
            {columns.map(({ status, items }) => (
              <section key={status} aria-labelledby={`col-${status}`}>
                <SectionTitle right={<span className="font-num text-caption text-ink-soft">{items.length}</span>}>
                  <span id={`col-${status}`} className="inline-flex items-center gap-2">
                    <RunbookStatusIcon status={status} />
                    {RUNBOOK_STATUS_LABEL[status]}
                  </span>
                </SectionTitle>
                <p className="text-caption text-ink-soft mb-2 leading-snug">{RUNBOOK_STATUS_NOTE[status]}</p>
                <div className="space-y-3">
                  {items.map((r) => (
                    <RunbookCard key={r.id} r={r} status={status} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
