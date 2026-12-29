// Labels and orders the screens read: words for an enum, never a value.
// alpha 2.0 kept these when it deleted the seed files they lived in
// (src/data/products.ts and runbooks.ts at tag alpha-1.0; ADR-010).
import type { ProductCategory, ProductLocation, SkillCriticality } from '@/lib/catalogues';
import type { RunbookStatus } from '@/lib/studies';

/**
 * A product's class as the products catalogue stores it: the classes pureOS's proposer reads (the
 * generated `CatalogueEntry.category`), each a protein, a small molecule or a polymer.
 */
export const PRODUCT_CATEGORY_LABEL: Record<ProductCategory, string> = {
  molecular_biology_enzyme: 'Molecular biology enzyme',
  diagnostic: 'Diagnostic antigen',
  research_protein: 'Research protein',
  food_protein: 'Food protein',
  hmo: 'Human milk oligosaccharide',
  sweet_protein: 'Sweet protein',
  structural_protein: 'Structural protein',
  terpene: 'Terpene',
  glycoside: 'Glycoside',
  industrial_enzyme: 'Industrial enzyme',
  therapeutic_protein: 'Therapeutic protein',
  biopolymer: 'Biopolymer',
};

/** Where the cells leave a product, as the proposer's rules split on it. */
export const PRODUCT_LOCATION_LABEL: Record<ProductLocation, string> = {
  secreted: 'Secreted by the cells',
  intracellular: 'Retained inside the cells',
};

/** A skill's criticality, as Guild's checks weigh it. */
export const SKILL_CRITICALITY_LABEL: Record<SkillCriticality, string> = {
  routine: 'Routine',
  critical: 'Critical: an error can injure someone or lose a batch',
};

export const RUNBOOK_STATUS_ORDER: RunbookStatus[] = [
  'running',
  'blocked_unverified',
  'needs_review',
  'awaiting_budget',
  'complete',
  'cache_hit',
  'draft',
];

export const RUNBOOK_STATUS_LABEL: Record<RunbookStatus, string> = {
  running: 'Running',
  blocked_unverified: 'Blocked · unverified input',
  needs_review: 'Needs review',
  awaiting_budget: 'Awaiting budget',
  complete: 'Complete',
  cache_hit: 'Resolved from cache',
  draft: 'Draft',
};

/** One line saying what the state means, shown under each board column. */
export const RUNBOOK_STATUS_NOTE: Record<RunbookStatus, string> = {
  running: 'The calculation is running. Stages update as they finish.',
  blocked_unverified:
    'A stage needs a value that has no source. Attach a source or mark the value as an assumption to continue.',
  needs_review: 'A person must review this result.',
  awaiting_budget: 'The cost is estimated. Nothing runs until someone approves it.',
  complete: 'All stages are complete.',
  cache_hit: 'Results were reused from saved artifacts in BioRepo.',
  draft: 'Not started.',
};
