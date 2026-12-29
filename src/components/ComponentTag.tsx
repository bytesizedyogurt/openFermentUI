// Component attribution. When a named component does work, this says which
// one.
//
// openFerment's architecture has named components (Settings → Architecture),
// and was reversed those names are also what the rail says. This tag still has
// a separate job from the label above it: the label names the surface you are
// based on, and the tag names the component that produced a particular piece
// of work. It answers "who did this", not "where am I" — so it survives the
// rename unchanged, and it must not be mistaken for a heading.
//
// A VISUAL FAMILY OF ITS OWN. The screen already has a labelled vocabulary and
// this must not read as it:
//
//   provenance  ProvenanceBadge — `chip`: 1px border, surface-1 background,
//               a lucide icon, coloured by confidence.
//   attribution this — NO border, NO background, monospace, ink-soft.
//
// The distinction is structural rather than chromatic, so it survives both
// themes and holds for a reader who cannot separate the hues: the badge is
// enclosed and this is not. Being unenclosed is also what makes it quiet
// enough to sit alongside work without competing with it.
import { cx } from './ui';

/**
 * The named components. A union rather than a string so a typo is a compile error and
 * the naming layer is real in the codebase rather than a convention people
 * remember.
 */
export type ComponentName =
  | 'Postdoc'
  | 'Intake'
  | 'BioRepo'
  | 'geneOS'
  | 'fermOS'
  | 'pureOS'
  | 'Proforma'
  | 'Primer'
  | 'Audit'
  | 'Witness'
  | 'Common Seal'
  | 'Guild'
  | 'Runbook'
  | 'Deposition'
  | 'Catalogues';

/**
 * One line per component, shown on hover and to screen readers. A name with no
 * explanation is worse than no name — it reads as jargon rather than as
 * architecture.
 */
export const COMPONENT_ROLE: Record<ComponentName, string> = {
  Postdoc: 'AI assistant: plans, searches and answers with citations',
  Intake: 'Document import and parameter extraction',
  BioRepo: 'Project records, review decisions and document search',
  geneOS: 'Organism engineering: host, parts, pathway, model and strain design',
  fermOS: 'Reactor: kinetics, transport, operating mode and scale. Control is not built.',
  pureOS: 'Downstream processing: harvest, capture, polish, recovery, formulation and storage',
  Proforma: 'BioSTEAM plants and flowsheets, scenario economics and studies',
  Primer: 'Lessons on how to use openFerment',
  Audit: 'Provenance and exclusions from averages',
  Witness: 'Extraction precision and recall against reviewer annotations',
  'Common Seal': 'Timestamping and attestation (not built)',
  Guild: 'Extraction review, roles and training records',
  Runbook: 'Predictions to test at the bench',
  Deposition: 'Bench measurements and observations',
  Catalogues: 'Strains, products, skills and lessons in a project',
};

/**
 * `geneOS · homology sweep`. The component is the subject; `action` is what it
 * did, in the platform's own words.
 *
 * Use it where a component visibly acts and the reader benefits from knowing
 * which one. Do not scatter it: a tag on every card is decoration, and
 * decoration is how a naming layer stops being read.
 */
export function ComponentTag({
  component,
  unnamed,
  action,
  className,
  title,
}: {
  component?: ComponentName;
  /**
   * For work done by code that has no name (COMPONENTS.md, "Named nothing
   * yet"). The unit engine lost its name when Primer moved to the Learn
   * screens, and its refusals still need attributing: saying "the unit engine
   * refused this" is honest, and leaving the refusal unattributed or crediting
   * it to a component that no longer does that job is not.
   */
  unnamed?: string;
  action?: string;
  className?: string;
  /** Overrides the default role tooltip when the context needs something sharper. */
  title?: string;
}) {
  const who = component ?? unnamed ?? '';
  return (
    <span
      className={cx(
        // No border and no background — that absence is the family marker.
        'relative inline-flex items-baseline gap-1 font-num text-[11px] leading-tight text-ink-soft',
        className,
      )}
      title={title ?? (component ? `${component} — ${COMPONENT_ROLE[component]}` : who)}
    >
      <span className="sr-only">Produced by </span>
      <span className={cx('text-ink/75', !component && 'font-sans italic')}>{who}</span>
      {action && (
        <>
          <span aria-hidden className="opacity-45">
            ·
          </span>
          <span>{action}</span>
        </>
      )}
    </span>
  );
}
