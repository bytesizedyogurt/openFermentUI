// Figure grammar, at /settings/figures: the written definition of the grammar,
// and the encoding legend.
//
// The page draws over real results or not at all. When the service stores a
// computed ceiling or frontier (BioRepo → Computed results), the latest of each is
// drawn here alongside the records it is held against; with none kept, or no
// service, the legend is alone.
import { useEffect, useMemo, useState } from 'react';
import type { Artifact } from '@/lib/studies';
import { useStore } from '@/store';
import { href } from '@/router';
import { listArtifacts } from '@/lib/artifacts';
import { productOfBasis, productWords, yieldsOnSugar, type FrontierPointOut } from '@/lib/geneos';
import { CeilingGap, EncodingLegend, Frontier } from '@/components/figures';

const UNIT = 'g g⁻¹';

const inputOf = (a: Artifact, name: string): string | null => {
  const v = a.inputs.find((i) => i.name === name)?.value;
  return v == null ? null : String(v);
};

/** The newest artifact a tool kept, or null. */
const latest = (all: Artifact[], tool: string): Artifact | null =>
  all.filter((a) => a.tool === tool).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0] ?? null;

export function FiguresSection() {
  // The newest ceiling and frontier the service keeps, drawn alongside the
  // records they are held against.
  const records = useStore((s) => s.records);
  const [artifacts, setArtifacts] = useState<Artifact[] | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    listArtifacts(ctrl.signal).then(
      (all) => setArtifacts(Array.isArray(all) ? all : []),
      () => !ctrl.signal.aborted && setArtifacts([]),
    );
    return () => ctrl.abort();
  }, []);

  const ceiling = artifacts ? latest(artifacts, 'geneos.ceiling') : null;
  const frontier = artifacts ? latest(artifacts, 'geneos.frontier') : null;
  const frontierPoints = frontier && Array.isArray(frontier.output.points) ? (frontier.output.points as FrontierPointOut[]) : null;

  const ceilingFigure = useMemo(() => {
    if (!ceiling || typeof ceiling.output.gPerG !== 'number') return null;
    const product = String(ceiling.output.product ?? productOfBasis(ceiling.inputs));
    const substrate = String(ceiling.output.substrate ?? inputOf(ceiling, 'substrate') ?? '');
    const model = String(ceiling.output.modelId ?? inputOf(ceiling, 'model') ?? 'model');
    const words = productWords(product);
    const found = yieldsOnSugar(records, substrate, product);
    return {
      product,
      substrate,
      words,
      on: found.on,
      elsewhere: found.elsewhere,
      ceilings: [{ value: ceiling.output.gPerG as number, model: `${model} ceiling`, provenance: ceiling.provenance }],
    };
  }, [ceiling, records]);

  const drawn = (ceilingFigure ? 1 : 0) + (frontierPoints ? 1 : 0);

  return (
    <div className="space-y-4" data-testid="figure-gallery">
      <section>
        <h2 className="font-medium text-reading mb-1.5">Chart symbols</h2>
        <p className="text-body text-ink-soft mb-2">
          Points show measurements and records. Straight rules show calculated limits. Curves show simulations. Shape,
          fill and dash show provenance, so charts can be read without color. A filled point is always a measured or
          reported value.
        </p>
        <EncodingLegend />
      </section>
      {artifacts === null ? (
        <p className="text-caption text-ink-soft">Loading saved results…</p>
      ) : drawn === 0 ? (
        <p className="text-body text-ink-soft" data-testid="figures-legend-only">
          No saved results to display. Calculate a maximum yield in{' '}
          <a className="text-accent hover:underline" href={href('/geneos/model')}>
            geneOS → Maximum yield
          </a>{' '}
          to see example charts here.
        </p>
      ) : (
        <p className="text-body text-ink-soft" data-testid="figures-from-artifacts">
          Examples use the newest results in{' '}
          <a className="text-accent hover:underline" href={href('/biorepo/artifacts')}>
            BioRepo → Computed results
          </a>
          .
        </p>
      )}
      {ceilingFigure && (
        <CeilingGap
          title={`Reported ${ceilingFigure.words.reported} and maximum yield on ${ceilingFigure.substrate}`}
          records={ceilingFigure.on}
          unit={UNIT}
          quantity={ceilingFigure.words.quantity}
          ceilings={ceilingFigure.ceilings}
          sugar={{ name: ceilingFigure.substrate, elsewhere: ceilingFigure.elsewhere }}
          csvName={`ceiling-gap-${ceilingFigure.product}-${ceilingFigure.substrate}`}
        />
      )}
      {frontier && frontierPoints && (
        <Frontier
          title={`Maximum ${productWords(productOfBasis(frontier.inputs)).short} yield and growth rate`}
          points={frontierPoints.map((p) => ({ growth: p.growth, product: p.gPerG }))}
          growthUnit="h⁻¹"
          productUnit={UNIT}
          productLabel={productWords(productOfBasis(frontier.inputs)).quantity}
          model={inputOf(frontier, 'model') ?? 'model'}
          csvName="frontier-latest"
        />
      )}
    </div>
  );
}
