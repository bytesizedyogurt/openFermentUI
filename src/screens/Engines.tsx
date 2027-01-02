// Engines, two tabs: the installed engines, as `GET /api/engines` lists them (each one's versions, worker, models,
// last conformance verdict and the command that runs its checks), and the specifications.
import type { ReactNode } from 'react';
import { Copy } from 'lucide-react';
import { Button, Card, PageHeader, StateBlock } from '@/components/ui';
import { toolOf } from '@/components/JobsTray';
import { OwnerTabs } from '@/components/OwnerTabs';
import { TOOLS, linkTo } from '@/data/nav';
import { ENGINE_TABS } from '@/data/tabs';
import { stamp } from '@/lib/proforma';
import { listEngines, type EngineInfo } from '@/lib/studies';
import { useRead } from '@/lib/useRead';
import { useRoute } from '@/router';
import { useStore } from '@/store';
import { plural } from '@/workspace/format';
import Specifications from './Specifications';

/** A worker's state in words. A state this page does not know is written as the service gave it. */
const WORKER_STATE: Record<string, string> = {
  ready: 'running',
  cold: 'starts at the first request',
  starting: 'starting',
  failed: 'failed to start',
};

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-caption text-ink-soft">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

/** The last verdict, its checks folded under it with the failed ones first. */
function Conformance({ engine }: { engine: EngineInfo }) {
  const verdict = engine.conformance;
  if (!verdict) return <>Never checked here</>;
  const all = plural(verdict.checks.length, 'check');
  const failed = verdict.checks.filter((c) => !c.ok).length;
  return (
    <>
      <details>
        <summary className="cursor-pointer">
          <span className={failed ? 'text-signal-error font-medium' : undefined}>{failed ? `${failed} of ${all} failed` : `All ${all} passed`}</span>
          , <span className="font-num">{stamp(verdict.at)}</span> by {verdict.by}
        </summary>
        <ul className="mt-2 space-y-2">
          {[...verdict.checks]
            .sort((a, b) => Number(a.ok) - Number(b.ok))
            .map((c) => (
              <li key={c.number}>
                <p>
                  <span className="font-num">{c.number}.</span> {c.check}
                </p>
                <p className="text-caption text-ink-soft">
                  <span className={c.ok ? 'text-ink' : 'text-signal-error font-medium'}>{c.ok ? 'Passed' : 'Failed'}</span>: {c.said}
                </p>
              </li>
            ))}
        </ul>
      </details>
      {engine.conformanceCurrent === false && (
        <p className="mt-1">
          Checked at version <span className="font-num">{verdict.version}</span>. The installed version is unchecked.
        </p>
      )}
    </>
  );
}

function copyCommand(command: string) {
  const { toast } = useStore.getState();
  // A page served over plain HTTP from another host has no clipboard.
  (navigator.clipboard?.writeText(command) ?? Promise.reject()).then(
    () => toast({ kind: 'success', text: 'Command copied.' }),
    () => toast({ kind: 'info', text: `The browser blocked access to the clipboard. Copy this command: ${command}` }),
  );
}

export function EngineCard({ engine }: { engine: EngineInfo }) {
  const project = useStore((s) => s.projectId);
  const title = <h2 className="text-section-title font-semibold">{engine.name}</h2>;
  // An engine that failed to load, or was set aside, comes with neither a command nor a note.
  if (engine.error && !engine.checkCommand && !engine.checkNote)
    return (
      <Card className="p-4">
        {title}
        <p className="mt-1 font-medium">This engine cannot be used.</p>
        <p className="text-signal-error break-words">{engine.error}</p>
      </Card>
    );
  const tool = TOOLS.find((t) => t.label === toolOf(engine.name));
  const versions = Object.entries(engine.version)
    .map(([name, v]) => `${name} ${v}`)
    .join(' · ');
  const command = engine.checkCommand && `uv run ${engine.checkCommand}`;
  // The note says what to put in the command's placeholder, such as `<file>`.
  const blank = command?.match(/<[^<>]+>/)?.[0];
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between gap-4">
        {title}
        {tool && (
          <a className="text-table-dense text-accent hover:underline" href={linkTo(tool.to, project)}>
            Open {tool.label}
          </a>
        )}
      </div>
      {engine.error && <p className="text-signal-error break-words">{engine.error}</p>}
      <dl className="mt-2 grid grid-cols-[140px_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-body">
        {versions && (
          <Part label="Versions">
            <span className="font-num">{versions}</span>
          </Part>
        )}
        <Part label="Worker">
          {engine.worker ? (
            <>
              <span className="font-num">{engine.worker}</span>, {WORKER_STATE[engine.workerStatus] ?? engine.workerStatus}
            </>
          ) : (
            'Computes in the service’s process'
          )}
        </Part>
        {(engine.things.length > 0 || engine.thingsAre) && (
          <Part label="What it models">
            {engine.things.length > 0 ? (
              <details>
                <summary className="cursor-pointer">{plural(engine.things.length, 'model')}</summary>
                <ul className="mt-1">
                  {engine.things.map((t) => (
                    <li key={t.id}>{t.title}</li>
                  ))}
                </ul>
              </details>
            ) : (
              engine.thingsAre
            )}
          </Part>
        )}
        <Part label="Conformance">
          <Conformance engine={engine} />
        </Part>
        <Part label="To run the checks">
          {command ? (
            <>
              <p>
                In the folder <span className="font-num">core</span>, run:
              </p>
              <code className="my-1 block rounded-input bg-surface-0 px-2 py-1 font-num text-table-dense">{command}</code>
              {engine.checkNote && (
                <p className="text-caption text-ink-soft">
                  {blank && (
                    <>
                      <span className="font-num">{blank}</span>:{' '}
                    </>
                  )}
                  {engine.checkNote}
                </p>
              )}
              <Button size="sm" className="mt-1.5" onClick={() => copyCommand(command)}>
                <Copy size={13} aria-hidden /> Copy command
              </Button>
            </>
          ) : (
            engine.checkNote
          )}
        </Part>
      </dl>
    </Card>
  );
}

function InstalledEngines() {
  const engines = useRead(listEngines);
  if (engines === null) return <StateBlock state="loading" title="Loading the engines. A worker that is starting takes longer." />;
  if (typeof engines === 'string') return <StateBlock state="failed" title="The engines did not load." body={engines} />;
  if (engines.length === 0) return <StateBlock title="No engines installed yet." body="Install an engine’s package and restart the service." />;
  return (
    <div className="space-y-4">
      {engines.map((e) => (
        <EngineCard key={`${e.name} ${e.entryPoint}`} engine={e} />
      ))}
    </div>
  );
}

export default function Engines() {
  const [, view, doc] = useRoute().segments;
  return (
    <>
      <PageHeader title="Engines" />
      <OwnerTabs tabs={ENGINE_TABS} />
      {view === 'specifications' ? (
        <Specifications doc={doc} />
      ) : (
        <div data-testid="engines">
          <InstalledEngines />
        </div>
      )}
    </>
  );
}
