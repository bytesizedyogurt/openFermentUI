// Depositions, as a Runbooks tab.
//
// A Deposition stopped being a rail destination and became a view inside
// Runbooks, which is where it belongs: a deposition is the inbound account of
// what happened when a runbook's claim was tested, and it is launched from the
// runbook that predicted it.
//
// THIS LIST IS OFTEN EMPTY, AND SAYS SO HONESTLY. Depositions are written at
// the bench and saved with the project on the service; one written while the
// service is away waits in this browser until it is sent. An empty list means
// nobody in this project has run anything yet, and the screen says so.
import { ClipboardList } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { Card, EmptyState, LinkButton, PageHeader, cx } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { RUNBOOK_TABS } from '@/data/tabs';
import { ComponentTag } from '@/components/ComponentTag';
import type { Deposition } from '@/lib/studies';

const STATE_TONE: Record<Deposition['state'], string> = {
  staged: 'text-ink-soft',
  running: 'text-accent',
  closed: 'text-ink-soft',
};

export default function Depositions() {
  const depositions = useStore((s) => s.depositions);
  const runbooks = useStore((s) => s.runbooks);
  const protocols = useStore((s) => s.protocols);

  const runbookTitle = (id: string | null | undefined) =>
    runbooks.find((r) => r.id === id)?.title ?? null;
  const protocolTitle = (id: string | null | undefined) =>
    protocols.find((p) => p.id === id)?.title ?? null;

  return (
    <>
      <PageHeader
        eyebrow="Runbooks"
        title="Depositions"
        subtitle="Records of bench runs. Start one from a locked runbook, with or without a protocol."
      />
      <OwnerTabs tabs={RUNBOOK_TABS} />

      {depositions.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList size={22} />}
            title="No depositions in this project yet"
            body="To start one, open a locked runbook. If you have no runbook, ask Postdoc to draft one, or create one from a run's page."
            action={
              <div className="flex flex-wrap gap-2 justify-center">
                <LinkButton to="/postdoc/new">Draft a runbook in Postdoc</LinkButton>
                <LinkButton to="/proforma/studies">Choose a run in All runs</LinkButton>
                <LinkButton to="/runbooks">Open the runbook board</LinkButton>
              </div>
            }
          />
        </Card>
      ) : (
        <Card className="px-4 py-1">
          <ul>
            {depositions.map((d) => {
              const rb = runbookTitle(d.runbookId);
              const pr = protocolTitle(d.protocolId);
              return (
                <li key={d.id} className="py-3 border-b border-line/70 last:border-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <a
                      href={href(`/runbooks/depositions/${d.id}`)}
                      className="font-num text-body text-ink hover:text-accent"
                    >
                      {d.id}
                    </a>
                    <span className={cx('chip text-[11px] py-0', STATE_TONE[d.state])}>
                      {d.state}
                    </span>
                    <span className="ml-auto font-num text-caption text-ink-soft shrink-0">
                      {d.entries.length} measured · {d.observations.length} observed
                    </span>
                  </div>
                  <div className="text-body text-ink-soft mt-0.5">
                    {pr ?? d.protocolId ?? 'Measurements recorded without a protocol'}
                    {rb && <> · testing {rb}</>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div className="mt-5">
        <ComponentTag
          component="Deposition"
          action={`${depositions.length} in this project`}
        />
      </div>
    </>
  );
}
