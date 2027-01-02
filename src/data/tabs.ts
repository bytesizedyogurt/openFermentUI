// The tabs of each tool, defined once so every view of a tool shows the same set.
import type { OwnerTab } from '@/components/OwnerTabs';
import { PROJECTS } from './nav';

export const BIOREPO_TABS: OwnerTab[] = [
  { label: 'Papers', to: '/biorepo' },
  { label: 'Search', to: '/biorepo/search' },
  { label: 'Computed results', to: '/biorepo/artifacts' },
];

export const STUDIES_TABS: OwnerTab[] = [
  { label: 'All runs', to: '/proforma/studies' },
  { label: 'Comparisons', to: '/proforma/studies/comparisons' },
  { label: 'Result ranges', to: '/proforma/studies/ranges' },
  { label: 'Results to recheck', to: '/proforma/studies/recheck' },
  { label: 'Check an export', to: '/proforma/studies/check' },
];

export const INTAKE_TABS: OwnerTab[] = [
  { label: 'Documents', to: '/intake/ingest' },
  { label: 'Extracted values', to: '/intake' },
  { label: 'Extraction scores', to: '/biorepo/witness' },
  { label: 'Flowsheet files', to: '/flowsheets' },
  { label: 'Projects', to: PROJECTS },
];

/** The tabs on the protocol list, which opens at its address alone. */
export const RUNBOOK_TABS: OwnerTab[] = [
  { label: 'Runbooks', to: '/runbooks' },
  { label: 'Protocols', to: '/runbooks/protocols' },
  { label: 'Depositions', to: '/runbooks/depositions' },
  { label: 'Prediction ledger', to: '/runbooks/ledger' },
];
/** The tabs of the board, the depositions and the prediction ledger. */
export const RUNBOOK_VIEW_TABS = RUNBOOK_TABS.filter((t) => t.to !== '/runbooks/protocols');

// The project's lessons keep /primer, so every link to it that exists today
// still lands on it; a person's path sits alongside it.
export const PRIMER_TABS: OwnerTab[] = [
  { label: 'Lessons', to: '/primer' },
  { label: 'My path', to: '/primer/path' },
  { label: 'Practice', to: '/primer/practice' },
];

// The strip of Guild's workforce views, with the review queue, which draws no
// strip of its own. Checks is shown to the lead and to assessors: `GuildTabs`
// in src/components/GuildBits.tsx is the only place that decides.
export const GUILD_TABS: OwnerTab[] = [
  { label: 'Review', to: '/guild' },
  { label: 'Matrix', to: '/guild/matrix' },
  { label: 'People', to: '/guild/people' },
  { label: 'Skills', to: '/guild/skills' },
  { label: 'Checks', to: '/guild/checks' },
];

// fermOS: fits of deposited runs, forecasts from those fits, a model family integrated from its sources, the fermenter
// BioSTEAM designs for a saved simulation, and the properties of water and ethanol at a reported titre.
export const FERMOS_TABS: OwnerTab[] = [
  { label: 'Fits', to: '/fermos' },
  { label: 'Forecast', to: '/fermos/forecast' },
  { label: 'Simulate', to: '/fermos/simulate' },
  { label: 'Vessel', to: '/fermos/vessel' },
  { label: 'Broth properties', to: '/fermos/broth' },
];

// The project's catalogues, one tab a kind.
export const CATALOGUE_TABS: OwnerTab[] = [
  { label: 'Strains', to: '/catalogues' },
  { label: 'Products', to: '/catalogues/products' },
];
/** The tabs on the skill and the lesson catalogue, which open at their addresses alone. */
export const ALL_CATALOGUE_TABS: OwnerTab[] = [
  ...CATALOGUE_TABS,
  { label: 'Skills', to: '/catalogues/skills' },
  { label: 'Lessons', to: '/catalogues/lessons' },
];
