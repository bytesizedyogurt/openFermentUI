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

export const RUNBOOK_STATUS_ORDER: RunbookStatus[] = ['draft', 'running', 'needs_review', 'complete'];

/** A runbook's states, and a deposition's (`depositionStatusOf`). */
export const RUNBOOK_STATUS_LABEL: Record<RunbookStatus, string> = {
  draft: 'Draft',
  running: 'At the bench',
  needs_review: 'To compare',
  complete: 'Compared',
};

/** One line saying what the state means, shown under each board column. */
export const RUNBOOK_STATUS_NOTE: Record<RunbookStatus, string> = {
  draft: 'No bench run has started.',
  running: 'A bench run is open.',
  needs_review: 'A closed bench run is waiting to be compared with the predictions.',
  complete: 'An outcome is recorded.',
};
