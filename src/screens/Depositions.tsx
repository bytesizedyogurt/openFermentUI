// Depositions, a tab of Runbooks: the bench runs of this project, each by the runbook it tests and the minute it began.
import { ClipboardList } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { stamp } from '@/lib/proforma';
import { depositionStatusOf } from '@/lib/studies';
import { RUNBOOK_STATUS_LABEL } from '@/data/labels';
import { RUNBOOK_VIEW_TABS } from '@/data/tabs';
import { RunbookStatusIcon } from '@/components/RunbookBits';
import { Card, StateBlock, PageHeader } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';

export default function Depositions() {
  const depositions = useStore((s) => s.depositions);
  const runbooks = useStore((s) => s.runbooks);
  const protocols = useStore((s) => s.protocols);
  const newest = [...depositions].sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  return (
    <>
      <PageHeader
        eyebrow="Runbooks"
        title="Depositions"
        subtitle="Records of bench runs. Start one from a locked runbook."
      />
      <OwnerTabs tabs={RUNBOOK_VIEW_TABS} />

      {depositions.length === 0 ? (
        <Card>
          <StateBlock
            icon={<ClipboardList size={22} aria-hidden />}
            title="No depositions yet"
            body="To start one, open a locked runbook."
          />
        </Card>
      ) : (
        <Card className="px-4 py-1">
          <ul>
            {newest.map((d) => {
              const status = depositionStatusOf(d);
              const protocol = d.protocolId && (protocols.find((p) => p.id === d.protocolId)?.title ?? d.protocolId);
              return (
                <li key={d.id} className="py-3 border-b border-line/70 last:border-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <a href={href(`/runbooks/depositions/${d.id}`)} className="text-body text-ink hover:text-accent">
                      {runbooks.find((r) => r.id === d.runbookId)?.title ?? 'Bench run'} ·{' '}
                      <span className="font-num">{stamp(d.startedAt)}</span>
                    </a>
                    <span className="chip text-[11px] py-0 inline-flex items-center gap-1">
                      <RunbookStatusIcon status={status} size={11} />
                      {RUNBOOK_STATUS_LABEL[status]}
                    </span>
                    <span className="ml-auto font-num text-caption text-ink-soft shrink-0">
                      {d.entries.length} measured · {d.observations.length} observed
                    </span>
                  </div>
                  {protocol && <div className="text-body text-ink-soft mt-0.5">Protocol: {protocol}</div>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
