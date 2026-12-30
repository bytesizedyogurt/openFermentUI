// A flowsheet file's page: an SFF record of the project, as the toolkit checked and
// scored it, and its graph, units as nodes and streams as edges. A run's file,
// a library plant's, or one a person imported.
import { useEffect, useState } from 'react';
import { Download, Network } from 'lucide-react';
import { stamp } from '@/lib/proforma';
import { SffGraph } from '@/components/SffGraph';
import { Button, Callout, Card, LinkButton, PageHeader } from '@/components/ui';
import { downloadFlowsheet, fileTitle, getFlowsheet, missingWords, type SFFFlowsheet } from '@/lib/studies';
import { href } from '@/router';

/** The toolkit's words for what became of a check, as the page says them, in the order it says them. */
const STATUS_WORDS: Record<string, string> = { pass: 'passed', fail: 'failed', skip: 'skipped' };

/** What the toolkit's check found: its counts by status, and the findings that did not pass, in a table that opens. */
function ValidationFound({ validation }: { validation: SFFFlowsheet['validation'] }) {
  const counts = Object.keys(STATUS_WORDS).flatMap((status) => {
    const n = Object.values(validation.summary).reduce((sum, byStatus) => sum + (byStatus[status] ?? 0), 0);
    return n ? [`${n} ${STATUS_WORDS[status]}`] : [];
  });
  const failing = validation.findings.filter((x) => x.status !== 'pass');
  if (counts.length === 0 && failing.length === 0) return null;
  return (
    <div className="mt-2 text-body" data-testid="flowsheet-findings">
      {counts.length > 0 && <p className="text-ink-soft">Checks: {counts.join(', ')}.</p>}
      {failing.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-accent">
            {failing.length === 1 ? 'The check that' : <>The {failing.length} checks that</>} failed or {failing.length === 1 ? 'was' : 'were'} skipped
          </summary>
          <table className="mt-2 w-full text-caption">
            <thead>
              <tr className="text-left text-ink-soft border-b border-line">
                <th className="py-1 pr-2 font-medium">Check</th>
                <th className="py-1 pr-2 font-medium">Severity</th>
                <th className="py-1 pr-2 font-medium">Result</th>
                <th className="py-1 pr-2 font-medium">Message</th>
              </tr>
            </thead>
            <tbody>
              {failing.map((x, i) => (
                <tr key={`${x.checkId}-${x.path}-${i}`} className="border-b border-line/60 align-top">
                  <td className="py-1 pr-2 font-num whitespace-nowrap">{x.checkId}</td>
                  <td className="py-1 pr-2">{x.severity}</td>
                  <td className="py-1 pr-2">{STATUS_WORDS[x.status] ?? x.status}</td>
                  <td className="py-1 pr-2" title={x.path}>
                    {x.message}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

export function FlowsheetPage({ recordId }: { recordId: string }) {
  const [f, setF] = useState<SFFFlowsheet | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    setF(null);
    setProblem(null);
    getFlowsheet(recordId, ac.signal)
      .then(setF)
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setProblem(missingWords(e, 'flowsheet file') ?? (e instanceof Error ? e.message : String(e)));
      });
    return () => ac.abort();
  }, [recordId]);
  return (
    <div className="space-y-4" data-testid="flowsheet-page">
      <PageHeader
        title={f ? fileTitle(f.title) : problem ? 'Flowsheet file unavailable' : 'Flowsheet file'}
        subtitle={f && `Flowsheet file, saved ${stamp(f.createdAt)}`}
        actions={
          <>
            {f && (
              <>
                <LinkButton variant="primary" to={`/sheet/${f.id}`}>
                  <Network size={14} /> Open flowsheet
                </LinkButton>
                <Button onClick={() => downloadFlowsheet(f.id).catch((e: unknown) => setProblem(e instanceof Error ? e.message : String(e)))}>
                  <Download size={14} /> Download file
                </Button>
              </>
            )}
            <LinkButton to="/flowsheets">All flowsheet files</LinkButton>
          </>
        }
      />
      {problem && <Callout kind="warn">{problem}</Callout>}
      {f && (
        <Card className="p-4">
            <p className="text-body">
              {f.validation.valid ? 'Valid' : 'Not valid'} against SFF {f.validation.schemaVersion}. Completeness score{' '}
              <span className="font-num">{f.completeness.score == null ? '—' : f.completeness.score.toFixed(2)}</span> for the data
              BioSTEAM needs to rebuild, simulate and cost the plant. {!f.graph && `${f.units} units and ${f.streams} streams. `}
              {f.runArtifactId ? (
                <a className="text-accent hover:underline" href={href(`/proforma/runs/${f.runArtifactId}`)}>
                  Open the run that wrote it
                </a>
              ) : (
                `Source: ${f.source}.`
              )}
            </p>
          <ValidationFound validation={f.validation} />
          <div className="mt-3">
            {f.graph ? <SffGraph graph={f.graph} /> : <p className="text-caption text-ink-soft">No flowsheet diagram available.</p>}
          </div>
        </Card>
      )}
    </div>
  );
}
