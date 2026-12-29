// A computed value a claim depends on.
//
// The value is the artifact's, carried in the plan's `evidence`; the model
// cited it by id and wrote none of it. Its provenance is computed from its
// basis on the service, and the basis opens to every input and where each
// came from, with a link to the stored artifact that replays it, or to the
// flowsheet record when the basis is an SFF file (lib/artifacts.artifactPath).
import { ExternalLink } from 'lucide-react';
import { artifactPath } from '@/lib/artifacts';
import type { ExtractionRecord } from '@/lib/review';
import type { Evidence } from '@/lib/postdoc';
import type { BasisInput } from '@/lib/studies';
import { useStore } from '@/store';
import { CeilingGap } from './figures';
import { productOfBasis, productWords, yieldsOnSugar } from '@/lib/geneos';
import { fmt } from '@/engine/units';
import { stampsIn } from '@/lib/proforma';
import { href } from '@/router';
import { ProvenanceBadge, Tick } from './Provenance';

/** A source's kind in words, its note or the package it names, and who set it. */
function sourceWords({ source: s }: BasisInput): string {
  const kinds: Record<typeof s.kind, string> = {
    record: 'record',
    artifact: 'computed result',
    model: 'library',
    assumption: 'assumed',
    'model-estimate': 'estimated',
    deposition: 'bench reading',
    convention: 'convention',
  };
  const what = s.kind === 'model' ? s.id : s.note && stampsIn(s.note.replace(/^estimated on /, 'on '));
  return [kinds[s.kind], s.by && `by ${s.by}`].filter(Boolean).join(' ') + (what ? `: ${what}` : '');
}

/**
 * A ceiling drawn alongside every reported yield of its product: an ethanol ceiling alongside
 * ethanol yields. The product is the one the ceiling's basis names.
 */
function InlineCeiling({ evidence }: { evidence: Evidence }) {
  const records = useStore((s) => s.records);
  // Held against the ceiling: the yields of its product measured on the sugar it was computed for.
  const sugar = String(evidence.basis.inputs.find((i) => i.name === 'substrate')?.value ?? '');
  const product = productOfBasis(evidence.basis.inputs);
  const yields = yieldsOnSugar(records as ExtractionRecord[], sugar, product).on;
  const model = evidence.basis.inputs.find((i) => i.name === 'model')?.source.id ?? 'model';
  return (
    <div className="mt-2" data-testid="inline-ceiling">
      <CeilingGap
        title="Reported yields and maximum yield"
        records={yields}
        unit={evidence.unit}
        quantity={productWords(product).quantity}
        ceilings={[{ value: Number(evidence.value), model: `${model} maximum`, basis: evidence.basis, provenance: evidence.provenance }]}
        csvName={`ceiling-${evidence.id}`}
      />
    </div>
  );
}

export function EvidenceCard({ evidence, reads }: { evidence: Evidence; /** The value as the page around the card writes it. */ reads?: string | null }) {
  const b = evidence.basis;
  return (
    <Tick p={evidence.provenance} className="py-1 pl-2.5" title={`${evidence.id} · ${b.tool}`}>
      <div data-testid="evidence-card">
        <div className="text-caption text-ink-soft">{evidence.label}</div>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-num text-reading text-ink">
            {reads ? <span title={`${evidence.value} ${evidence.unit}`}>{reads}</span> : <>{fmt(evidence.value)} {evidence.unit}</>}
          </span>
          {evidence.interval && (
            <span className="font-num text-caption text-ink-soft">
              {fmt(evidence.interval.low)}–{fmt(evidence.interval.high)} {evidence.unit}
            </span>
          )}
          <ProvenanceBadge p={evidence.provenance} compact />
        </div>
        <details className="mt-0.5">
          <summary className="cursor-pointer text-caption text-ink-soft hover:text-accent">
            Basis: <span title={b.tool}>{b.toolVersion}</span>
          </summary>
          <ul className="mt-1 space-y-0.5 text-caption">
            {b.inputs.map((i) => (
              <li key={`${i.name}-${sourceWords(i)}`} className="flex flex-wrap gap-x-2">
                <span className="text-ink">{i.name}</span>
                <span className="font-num text-ink">
                  {typeof i.value === 'number' ? fmt(i.value) : i.value} {i.unit}
                </span>
                <span className="text-ink-soft" title={i.source.id ?? undefined}>{sourceWords(i)}</span>
              </li>
            ))}
          </ul>
          <a
            className="mt-1 inline-flex items-center gap-1 text-caption text-ink-soft hover:text-accent"
            href={href(artifactPath(b.artifactId))}
          >
            Open computed result <ExternalLink size={10} aria-hidden />
          </a>
        </details>
        {evidence.figure === 'ceiling' && typeof evidence.value === 'number' && <InlineCeiling evidence={evidence} />}
      </div>
    </Tick>
  );
}
