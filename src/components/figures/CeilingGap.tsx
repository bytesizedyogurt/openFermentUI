// What was reported, alongside the most a reaction network allows. An
// EvidenceStrip of a yield field with each computed ceiling as a dotted rule
// labelled with its model. The distance between the points and the rules is
// the figure's whole message, so it prints no derived percentage. A point
// above a rule is ringed, for a reviewer to check its basis.
import type { ComputedBasis, Provenance } from '@/lib/studies';
import type { ExtractionRecord } from '@/lib/review';
import { EvidenceStrip, toTable as stripTable, type EvidenceStripProps } from './EvidenceStrip';
import type { FigureTable } from './FigureFrame';

/** The two fixed sentences every ceiling carries. */
export const CEILING_NOTES = [
  'Maximum yield from flux balance analysis: the most product this reaction network can make from this feed under the constraints listed. It does not include time or a vessel.',
  'A genome-scale maximum uses every reaction in the reconstruction, including routes a cell may not use at a significant rate. Reported yields above the line are marked for review.',
];

export interface Ceiling {
  value: number;
  /** The model that made it. */
  model: string;
  basis?: ComputedBasis;
  /** Its own provenance: computed, or assumed for a stand-in network. */
  provenance?: Provenance;
}

export interface CeilingGapProps {
  title: string;
  records: ExtractionRecord[];
  unit: string;
  quantity: string;
  ceilings: Ceiling[];
  groupBy?: EvidenceStripProps['groupBy'];
  csvName?: string;
  /** The sugar the ceiling is on, and how many records of the field name another sugar or none (lib/geneos `yieldsOnSugar`). */
  sugar?: { name: string; elsewhere: number };
}

function asStrip(props: CeilingGapProps): EvidenceStripProps {
  return {
    title: props.title,
    records: props.records,
    unit: props.unit,
    quantity: props.quantity,
    groupBy: props.groupBy ?? 'organism',
    rules: props.ceilings.map((c) => ({ value: c.value, label: c.model, provenance: c.provenance ?? 'computed' })),
    flagAbove: true,
    basis: props.ceilings.map((c) => c.basis).filter((b): b is ComputedBasis => Boolean(b)),
    csvName: props.csvName ?? 'ceiling-gap',
    notes: CEILING_NOTES,
    empty: {
      what:
        props.sugar && props.sugar.elsewhere > 0
          ? `no reported yield on ${props.sugar.name}; ${props.sugar.elsewhere} record${props.sugar.elsewhere === 1 ? '' : 's'} of this field report a different sugar or none.`
          : 'no reported yield for this field in the project.',
      where: 'Extract reported yields from documents in Intake. Calculate maximum yields in geneOS → Model.',
    },
  };
}

export function toTable(props: CeilingGapProps): FigureTable {
  return stripTable(asStrip(props));
}

export function CeilingGap(props: CeilingGapProps) {
  return <EvidenceStrip {...asStrip(props)} />;
}
