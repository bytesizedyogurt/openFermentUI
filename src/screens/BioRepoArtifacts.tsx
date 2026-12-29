// BioRepo → Computed results: what the service computed, saved with the inputs it was computed from, and replayable.
//
// Every value here was computed by the running service; none is a paper's number. Its provenance is the one the
// service computed from its inputs (`basis_provenance`), shown as it arrived. With the service down this view says so
// and shows no stand-in.
import { useEffect, useState } from 'react';
import { Box, RotateCcw } from 'lucide-react';
import type { Artifact, BasisSource } from '@/lib/studies';
import { ArtifactRefused, ArtifactsDown, artifactPath, getArtifact, headline, listArtifacts, replayArtifact, toolName, type ReplayResult, type Titles } from '@/lib/artifacts';
import { plantTitle } from '@/lib/library';
import { libraryShelf, listComparisons } from '@/lib/studies';
import { stamp, stampsIn } from '@/lib/proforma';
import { href } from '@/router';
import { useStore } from '@/store';
import { CitationChip } from '@/components/Chip';
import { depositionPath } from '@/components/ReadingOrigin';
import { ProvenanceBadge, Tick } from '@/components/Provenance';
import { Button, Callout, Card, EmptyState, PageHeader, SectionTitle } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { BIOREPO_TABS } from '@/data/tabs';

type Load<T> = { state: 'loading' } | { state: 'down'; error: ArtifactsDown } | { state: 'refused'; why: string } | { state: 'ok'; data: T };

/** Whether the service was away when the page last read it: what this page shows is read again as that changes. */
const useAway = () => useStore((s) => s.serviceUp === false);

function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, key: string): Load<T> {
  const [result, setResult] = useState<Load<T>>({ state: 'loading' });
  const down = useAway();
  useEffect(() => {
    const ctrl = new AbortController();
    setResult({ state: 'loading' });
    load(ctrl.signal).then(
      (data) => !ctrl.signal.aborted && setResult({ state: 'ok', data }),
      (e: unknown) => {
        if (ctrl.signal.aborted) return;
        if (e instanceof ArtifactRefused) setResult({ state: 'refused', why: e.message });
        else setResult({ state: 'down', error: e instanceof ArtifactsDown ? e : new ArtifactsDown(String(e)) });
      },
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, down]);
  return result;
}

function ServiceDown({ error }: { error: ArtifactsDown }) {
  return (
    <EmptyState
      icon={<Box size={28} />}
      title="Computed results did not load"
      body={
        <>
          {error.message} {error.remedy}
        </>
      }
    />
  );
}

export default function BioRepoArtifacts({ artifactId }: { artifactId?: string }) {
  return artifactId ? <ArtifactPage id={artifactId} /> : <ArtifactList />;
}

/** The titles of the project's comparisons and the library's plants, by id, as All runs and the plant chooser show them. */
function useTitles(): Titles {
  const [titles, setTitles] = useState<Titles>({ comparisons: new Map(), plants: new Map() });
  const down = useAway();
  useEffect(() => {
    const ctrl = new AbortController();
    listComparisons(ctrl.signal).then(
      (all) => setTitles((t) => ({ ...t, comparisons: new Map(all.map((c) => [c.id, c.title])) })),
      () => undefined,
    );
    libraryShelf(ctrl.signal).then(
      (shelf) => setTitles((t) => ({ ...t, plants: new Map((shelf.plants ?? []).map((p) => [p.id, plantTitle(p)])) })),
      () => undefined,
    );
    return () => ctrl.abort();
  }, [down]);
  return titles;
}

/** The page a saved run or comparison opens on, alongside its artifact; null for an artifact of another tool. */
function ownPage(a: Artifact): { to: string; words: string } | null {
  if (a.tool === 'library.run' || a.tool.startsWith('engine.') || a.tool.startsWith('proforma.')) return { to: `/proforma/runs/${a.id}`, words: 'Open the run' };
  if (a.tool === 'study.comparison') return { to: `/proforma/comparisons/${a.id}`, words: 'Open the comparison' };
  return null;
}

function ArtifactList() {
  // Every artifact the service lists.
  const load = useLoad((signal) => listArtifacts(signal), 'list');
  const shown = load.state === 'ok' ? load.data : [];
  const titles = useTitles();
  return (
    <div>
      <PageHeader
        eyebrow="BioRepo"
        title="Computed results"
        subtitle="Each result is saved with its inputs and their sources. Open one to inspect or recalculate it."
      />
      <OwnerTabs tabs={BIOREPO_TABS} />
      {load.state === 'loading' && <p className="text-body text-ink-soft">Loading…</p>}
      {load.state === 'down' && <ServiceDown error={load.error} />}
      {load.state === 'refused' && <Callout kind="warn">{load.why}</Callout>}
      {load.state === 'ok' && shown.length === 0 && (
        <EmptyState
          icon={<Box size={28} />}
          title="Nothing computed yet"
          body="Computed results, such as unit conversions, maximum yields, fitted rates and prices, appear here."
        />
      )}
      {load.state === 'ok' && shown.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full border-collapse text-body" data-testid="artifact-table">
            <thead>
              <tr className="border-b border-line text-caption text-ink-soft">
                <th className="text-left font-medium px-3 py-2">Result</th>
                <th className="text-left font-medium px-3 py-2">Calculation</th>
                <th className="text-left font-medium px-3 py-2">Provenance</th>
                <th className="text-left font-medium px-3 py-2">Computed</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => {
                const h = headline(a, titles);
                return (
                  <tr key={a.id} className="border-b border-line last:border-0">
                    <td className="px-3 py-2">
                      <Tick p={a.provenance}>
                        <a className="text-accent hover:underline" href={href(`/biorepo/artifacts/${a.id}`)}>
                          {h.label ?? toolName(a.tool)}
                        </a>
                        {h.value !== null && (
                          <span className="font-num text-ink-soft ml-2">
                            {h.value}
                            {h.unit ? ` ${h.unit}` : ''}
                          </span>
                        )}
                      </Tick>
                    </td>
                    <td className="px-3 py-2">{toolName(a.tool)}</td>
                    <td className="px-3 py-2">
                      <ProvenanceBadge p={a.provenance} compact />
                    </td>
                    <td className="px-3 py-2 font-num text-caption text-ink-soft whitespace-nowrap">{stamp(a.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function SourceChip({ source }: { source: BasisSource }) {
  switch (source.kind) {
    case 'record':
      return source.id ? <CitationChip recordId={source.id} /> : <span className="text-ink-soft">a record, unnamed</span>;
    case 'artifact':
      return source.id ? (
        <a className="chip" href={href(artifactPath(source.id))} title={source.id}>
          {source.note || 'computed result'}
        </a>
      ) : (
        <span className="text-ink-soft">a computed result, unnamed</span>
      );
    case 'model-estimate':
      return (
        <span className="chip">
          estimated by {source.by ?? 'model not recorded'}
          {source.note ? ` — ${stampsIn(source.note.replace(/^estimated on /, 'on '))}` : ''}
        </span>
      );
    case 'assumption':
      return (
        <span className="chip">
          assumed by {source.by ?? 'name not recorded'}
          {source.note ? ` — ${source.note}` : ''}
        </span>
      );
    case 'deposition': {
      // A reading (`<deposition id>/<entry id>`) or a whole deposition's series: each opens the deposition's record.
      const [deposition, entry] = (source.id ?? '').split('/');
      return deposition ? (
        <a className="chip" href={href(depositionPath(deposition, entry))} title={source.id ?? undefined}>
          {[entry ? 'bench reading' : 'deposition', source.note && stampsIn(source.note), source.by && `recorded by ${source.by}`].filter(Boolean).join(', ')}
        </a>
      ) : (
        <span className="chip">deposition, unnamed</span>
      );
    }
    case 'model':
      return <span className="chip font-mono">library {source.id ?? ''}</span>;
    case 'convention':
      return <span className="chip !whitespace-normal">convention{source.note ? ` — ${source.note}` : ''}</span>;
  }
}

function ArtifactPage({ id }: { id: string }) {
  const load = useLoad((signal) => getArtifact(id, signal), id);
  const titles = useTitles();
  const own = load.state === 'ok' ? ownPage(load.data) : null;
  const [replay, setReplay] = useState<{ busy: boolean; result?: ReplayResult; error?: string }>({ busy: false });

  const run = async () => {
    setReplay({ busy: true });
    try {
      setReplay({ busy: false, result: await replayArtifact(id) });
    } catch (e) {
      setReplay({ busy: false, error: e instanceof ArtifactsDown ? `${e.message} ${e.remedy}` : String((e as Error).message) });
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="BioRepo"
        title={load.state === 'ok' ? (headline(load.data, titles).label ?? toolName(load.data.tool)) : 'Computed result'}
        actions={
          own && (
            <a className="btn btn-sm" href={href(own.to)}>
              {own.words}
            </a>
          )
        }
      />
      <OwnerTabs tabs={BIOREPO_TABS} />
      {load.state === 'loading' && <p className="text-body text-ink-soft">Loading…</p>}
      {load.state === 'down' && <ServiceDown error={load.error} />}
      {load.state === 'refused' && <Callout kind="warn">{load.why}</Callout>}
      {load.state === 'ok' && <ArtifactBody a={load.data} replay={replay} onReplay={run} />}
    </div>
  );
}

/** The replay's differences in the output itself, the tool's version left out. */
function outputDifferences(r: ReplayResult): number {
  return r.differences.filter((d) => d.path !== 'toolVersion').length;
}

function ArtifactBody({
  a,
  replay,
  onReplay,
}: {
  a: Artifact;
  replay: { busy: boolean; result?: ReplayResult; error?: string };
  onReplay: () => void;
}) {
  const h = headline(a);
  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
          {h.value !== null && (
            <span className="font-num text-section-title" data-testid="artifact-value">
              {h.value}
              {h.unit ? ` ${h.unit}` : ''}
            </span>
          )}
          <ProvenanceBadge p={a.provenance} />
        </div>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 mt-3 text-body">
          <dt className="text-ink-soft">Calculation</dt>
          <dd>{toolName(a.tool)}</dd>
          <dt className="text-ink-soft">Computed</dt>
          <dd className="font-num">{stamp(a.createdAt)}</dd>
        </dl>
      </Card>

      <section>
        <SectionTitle>Inputs</SectionTitle>
        <Card className="overflow-x-auto">
          <table className="w-full border-collapse text-body" data-testid="artifact-inputs">
            <thead>
              <tr className="border-b border-line text-caption text-ink-soft">
                <th className="text-left font-medium px-3 py-2">Input</th>
                <th className="text-left font-medium px-3 py-2">Value</th>
                <th className="text-left font-medium px-3 py-2">Source</th>
              </tr>
            </thead>
            <tbody>
              {a.inputs.map((i, n) => (
                <tr key={`${i.name}-${n}`} className="border-b border-line last:border-0">
                  <td className="px-3 py-2">{i.name}</td>
                  <td className="px-3 py-2 font-num">
                    {/* A saved run given as an input goes by the first six characters of its id, as the flowsheet names it. */}
                    {i.source.kind === 'artifact' && i.value === i.source.id ? i.source.id.slice(0, 6) : String(i.value)}
                    {i.unit && i.unit !== '1' ? ` ${i.unit}` : ''}
                  </td>
                  <td className="px-3 py-2">
                    <SourceChip source={i.source} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section>
        <SectionTitle
          right={
            <Button onClick={onReplay} disabled={replay.busy} size="sm">
              <RotateCcw size={14} className="mr-1" />
              {replay.busy ? 'Recalculating…' : 'Recalculate'}
            </Button>
          }
        >
          Output
        </SectionTitle>
        {replay.result && (
          <div className="mb-3 space-y-2" data-testid="replay-result">
            {/* A replay computes with the tool installed now; when its version
                moved since the artifact was kept, the first difference says so. */}
            {replay.result.differences
              .filter((d) => d.path === 'toolVersion')
              .map((d) => (
                <Callout key="version" kind="info">
                  Saved with {String(d.stored)}. Recalculated with {String(d.replayed)}, the installed version.
                </Callout>
              ))}
            {replay.result.identical ? (
              <Callout kind="info">The recalculated output is identical.</Callout>
            ) : replay.result.withinTolerance && replay.result.tolerance ? (
              <Callout kind="info">
                The recalculated output matches within the stated precision ({replay.result.tolerance.why}).{' '}
                {outputDifferences(replay.result)} number{outputDifferences(replay.result) === 1 ? '' : 's'} changed in
                the last saved digit.
              </Callout>
            ) : (
              <Callout kind="warn">
                The recalculated output differs from the saved output:
                <ul className="list-disc ml-5 mt-1">
                  {replay.result.differences.map((d, n) => (
                    <li key={n} className="font-mono text-caption">
                      {d.path || 'output'}: stored {JSON.stringify(d.stored)}, recalculated {JSON.stringify(d.replayed)}
                    </li>
                  ))}
                </ul>
              </Callout>
            )}
          </div>
        )}
        {replay.error && (
          <div className="mb-3">
            <Callout kind="warn">{replay.error}</Callout>
          </div>
        )}
        <Card className="p-3">
          <details>
            <summary className="cursor-pointer">Raw output</summary>
            <pre className="mt-2 font-mono text-caption whitespace-pre-wrap break-all">{JSON.stringify(a.output, null, 2)}</pre>
          </details>
        </Card>
      </section>
    </div>
  );
}
