// Component attribution. When a named component does work, this says which
// one.
//
// The names are the ones the Directory gives its tools (src/data/nav.ts). A page's
// title says where the reader is; this tag says which tool produced a particular
// piece of work.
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

/** The names a tag carries. A union, so a typo is a compile error. */
export type ComponentName = 'Intake' | 'fermOS' | 'pureOS' | 'Proforma' | 'Deposition';

/** One line per name, shown on hover. */
const COMPONENT_ROLE: Record<ComponentName, string> = {
  Intake: 'Document import and parameter extraction',
  fermOS: 'Fermentation: fits, forecasts, simulations and vessel sizing',
  pureOS: 'Downstream processing: trains and their runs',
  Proforma: 'BioSTEAM plants and flowsheets, scenario economics and runs',
  Deposition: 'Bench measurements and observations',
};

/**
 * `pureOS · finished`. The component is the subject; `action` is what it
 * did, in the platform's own words.
 *
 * Use it where a component visibly acts and the reader benefits from knowing
 * which one. Do not scatter it: a tag on every card is decoration, and
 * decoration is how a naming layer stops being read.
 */
export function ComponentTag({
  component,
  action,
  className,
  title,
}: {
  component: ComponentName;
  action?: string;
  className?: string;
  /** Overrides the default role tooltip when the context needs something sharper. */
  title?: string;
}) {
  return (
    <span
      className={cx(
        // No border and no background — that absence is the family marker.
        'relative inline-flex items-baseline gap-1 font-num text-[11px] leading-tight text-ink-soft',
        className,
      )}
      title={title ?? `${component} — ${COMPONENT_ROLE[component]}`}
    >
      <span className="sr-only">Produced by </span>
      <span className="text-ink/75">{component}</span>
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
