// Where the tools and their screens are, by the names a person reads. The Directory draws TOOLS as its cards, and Find
// lists TOOLS and VIEWS, each found by the older words in `aliases` too.
import {
  BadgeCheck,
  Dna,
  Filter,
  FlaskConical,
  GitBranch,
  Inbox,
  Library as LibraryIcon,
  LineChart,
  Play,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

interface Place {
  label: string;
  to: string;
  /** What a person does there, in one line. */
  does: string;
  aliases: string[];
  icon: LucideIcon;
}

export const DIRECTORY = '/directory';
/** The list of projects: a tab of Intake, outside every project. */
export const PROJECTS = '/intake/projects';

/** The Directory's cards, in their order. A new tool adds one. */
export const TOOLS: Place[] = [
  {
    label: 'Proforma',
    to: '/proforma',
    does: 'Cost a plant and run library plants',
    aliases: ['simulate', 'simulation', 'economics', 'cost', 'scenarios', 'benchmark', 'reference plant'],
    icon: LineChart,
  },
  {
    label: 'All runs',
    to: '/proforma/studies',
    does: 'Every run of every engine, with comparisons and the export',
    aliases: ['runs', 'studies', 'comparisons', 'export', 'run a plant'],
    icon: Play,
  },
  {
    label: 'fermOS',
    to: '/fermos',
    does: 'Fit, forecast and simulate a fermentation; size the vessel',
    aliases: ['fermenter', 'fermentation', 'bioreactor', 'reactor', 'kinetics', 'monod', 'kla', 'oxygen transfer', 'transport', 'fed-batch', 'feeding', 'scale-up', 'control'],
    icon: FlaskConical,
  },
  {
    label: 'pureOS',
    to: '/pureos',
    does: 'Build a downstream train and run it',
    aliases: ['downstream', 'purification', 'harvest', 'lysis', 'capture', 'chromatography', 'polish', 'unit operations', 'process train', 'train', 'recovery', 'step recovery', 'storage'],
    icon: Filter,
  },
  {
    label: 'geneOS',
    to: '/geneos',
    does: 'Maximum yield from a metabolic model; strains',
    aliases: ['organisms', 'strains', 'hosts', 'chassis', 'sequence', 'enzyme', 'genes', 'construct', 'pathway', 'metabolic', 'genome-scale', 'gem', 'fba', 'strain design', 'knockout'],
    icon: Dna,
  },
  {
    label: 'Intake',
    to: '/intake/ingest',
    does: 'Add documents and flowsheet files; projects',
    aliases: ['ingest', 'import', 'documents', 'fetch', 'queue', 'upload'],
    icon: Inbox,
  },
  {
    label: 'BioRepo',
    to: '/biorepo',
    does: 'Papers, search and computed results',
    aliases: ['library', 'corpus', 'papers', 'records'],
    icon: LibraryIcon,
  },
  {
    label: 'Review queue',
    to: '/guild',
    does: 'Check an extracted value against its source',
    aliases: ['guild', 'review', 'triage', 'unverified'],
    icon: BadgeCheck,
  },
  {
    label: 'Runbooks',
    to: '/runbooks',
    does: 'Lock predictions, take readings, compare the outcome',
    aliases: ['claims', 'predictions'],
    icon: GitBranch,
  },
  {
    label: 'Postdoc',
    to: '/postdoc',
    does: 'Conversations and their cited answers',
    aliases: ['ask', 'chat', 'agent', 'assistant'],
    icon: Sparkles,
  },
];

/** The screens inside a tool that a person looks for by name. */
export const VIEWS: Place[] = [
  {
    label: 'Projects',
    to: PROJECTS,
    does: 'Open or create a project',
    aliases: ['home', 'start', 'all projects', 'new project'],
    icon: Inbox,
  },
  {
    label: 'Extracted values',
    to: '/intake',
    does: 'Values found in the documents, with their quotes',
    aliases: ['extract', 'extraction', 'records'],
    icon: Inbox,
  },
  {
    label: 'Extraction scores',
    to: '/biorepo/witness',
    does: 'Precision and recall against the reference set',
    aliases: ['witness', 'validation', 'gold set', 'reference set', 'metrics'],
    icon: Inbox,
  },
  {
    label: 'Flowsheet files',
    to: '/flowsheets',
    does: 'Import a flowsheet file, or open one saved here',
    aliases: ['sff', 'flowsheets', 'import a flowsheet'],
    icon: Inbox,
  },
  {
    label: 'Hosts',
    to: '/geneos/hosts',
    does: 'Strains and what is recorded of each',
    aliases: ['organisms', 'strains', 'hosts', 'chassis'],
    icon: Dna,
  },
  {
    label: 'Model',
    to: '/geneos/model',
    does: 'Maximum predicted yields compared with reported yields',
    aliases: ['maximum yield', 'ceiling', 'yield ceiling', 'flux balance', 'fba', 'genome-scale model', 'cobra', 'frontier', 'sugar mix'],
    icon: Dna,
  },
  {
    label: 'Strains',
    to: '/catalogues',
    does: 'Add and edit strains',
    aliases: ['catalogue', 'catalogues', 'strain catalogue', 'aliases', 'other names'],
    icon: Dna,
  },
  {
    label: 'Products',
    to: '/catalogues/products',
    does: 'Add and edit products, with their class and sequence',
    aliases: ['product catalogue', 'product class', 'secreted', 'intracellular', 'sequence'],
    icon: Dna,
  },
  {
    label: 'Forecast',
    to: '/fermos/forecast',
    does: 'Predicted range for the next run, from a fitted run',
    aliases: ['kinetic fit', 'growth rate', 'mu max', 'luedeking piret', 'logistic', 'time series'],
    icon: FlaskConical,
  },
  {
    label: 'Simulate',
    to: '/fermos/simulate',
    does: 'Simulate a fermentation from a kinetic model',
    aliases: ['simulation', 'simulate a run', 'model family', 'monod', 'batch culture', 'fed-batch', 'fed batch', 'chemostat', 'time course'],
    icon: FlaskConical,
  },
  {
    label: 'Vessel',
    to: '/fermos/vessel',
    does: 'Size a fermenter for a simulation with BioSTEAM',
    aliases: ['vessel design', 'bioreactor', 'kla', 'aeration', 'oxygen balance'],
    icon: FlaskConical,
  },
  {
    label: 'Builder',
    to: '/pureos/build',
    does: 'Build a downstream train and run it in BioSTEAM',
    aliases: ['build a train', 'new train', 'train builder', 'unit catalogue', 'purity', 'downstream train'],
    icon: Filter,
  },
  {
    label: 'Depositions',
    to: '/runbooks/depositions',
    does: 'Bench measurements and observations',
    aliases: ['deposition', 'bench', 'readings'],
    icon: GitBranch,
  },
  {
    label: 'Prediction ledger',
    to: '/runbooks/ledger',
    does: 'Predictions compared with measurements',
    aliases: ['ledger', 'predictions', 'hit rate', 'scorecard'],
    icon: GitBranch,
  },
  {
    label: 'Search the papers',
    to: '/biorepo/search',
    does: 'Full-text search of the documents',
    aliases: ['search', 'passages', 'full text search', 'find in papers'],
    icon: LibraryIcon,
  },
  {
    label: 'Artifacts',
    to: '/biorepo/artifacts',
    does: 'Computed results and their inputs',
    aliases: ['computed', 'computed results', 'basis', 'replay'],
    icon: LibraryIcon,
  },
];

/** The tool or view a path is in, by the name its card or its Find row carries: the longest address that holds it. */
export function placeNamed(path: string): string | null {
  const holds = [{ label: 'Directory', to: DIRECTORY }, { label: 'Settings', to: '/settings' }, ...TOOLS, ...VIEWS].filter((x) => path === x.to || path.startsWith(`${x.to}/`));
  return holds.sort((a, b) => b.to.length - a.to.length)[0]?.label ?? null;
}

/**
 * Old path → new path, for bookmarks and saved links.
 *
 * Each entry points at a screen, never at another entry: nothing follows a second redirect.
 */
const REDIRECTS: Record<string, string> = {
  // ── The strain catalogue moved from fermOS to geneOS ────
  // Re-aimed rather than chained: '/organisms' used to land on
  // '/fermos/organisms', which is itself retired now, and a redirect whose
  // target redirects bounces the reader through two interstitials.
  '/fermos/organisms': '/geneos/hosts',

  // ── Five destinations became views ──────────────────────
  '/organisms': '/geneos/hosts',
  '/molecules': DIRECTORY,
  '/dominion': DIRECTORY,
  '/clearance': DIRECTORY,
  '/projects': PROJECTS,
  '/overview': DIRECTORY,
  '/settings/architecture': DIRECTORY,
  '/protocols': '/runbooks/protocols',
  '/depositions': '/runbooks/depositions',
  '/witness': '/biorepo/witness',

  // ── Paths that moved between owners ─────────────────────
  '/biorepo/papers': '/biorepo/paper',
  '/biorepo/ingest': '/intake/ingest',
  '/proforma/compare': '/biorepo/compare',
  // The benchmark's card and the old BioSTEAM page became the reference page of the corn stover
  // plant; alpha 2.2 D8 — the shelf's two hand-written reference entries retired, and their pages
  // are the library shelf's plants' own.
  '/proforma/benchmark': '/proforma/reference/cornstover',
  '/proforma/biosteam': '/proforma/reference/cornstover',
  '/proforma/reference/cornstover_benchmark': '/proforma/reference/cornstover',
  '/proforma/reference/corn_drygrind': '/proforma/reference/corn',

  // ── OF-BLD-006 legacy, re-pointed at the CURRENT destination ────────
  // These were already redirects; their targets moved underneath them, so
  // they are re-aimed rather than chained.
  '/extract/review': '/guild',
  '/extract/validation': '/biorepo/witness',
  '/library/papers': '/biorepo/paper',
  '/library/ingest': '/intake/ingest',
  '/simulate/compare': '/biorepo/compare',
  '/ask': '/postdoc',
  '/library': '/biorepo',
  '/extract': '/intake',
  '/simulate': '/proforma',
  '/learn': '/primer',
  '/review': '/guild',
  '/validation': '/biorepo/witness',
};

/**
 * Redirects that need a capture rather than a prefix swap.
 *
 * Three old shapes cannot be expressed as "replace this prefix, keep the
 * tail", because the tail itself changes: a scenario id moves down a level,
 * and a lesson loses the module segment that used to address it. Regex rather
 * than a special case per id, so a scenario added later is covered without
 * anybody remembering to add it.
 */
const PATTERN_REDIRECTS: [RegExp, string][] = [
  // /proforma/sc-s1 → /proforma/scenario/sc-s1 (but not /proforma/scenario/…, nor the reserved
  // /proforma/reference, nor the studies' /proforma/studies, /proforma/runs and
  // /proforma/comparisons, execution prompt §9.1 step 5)
  [/^\/proforma\/(?!(?:scenario|reference|studies|runs|comparisons)(?:\/|$))([^/]+)$/, '/proforma/scenario/$1'],
  // /simulate/sc-s1 → /proforma/scenario/sc-s1. The `compare` exclusion is
  // redundant now that exact entries run first, and is kept so the pattern is
  // still correct on its own if that entry is ever removed.
  [/^\/simulate\/(?!compare$)([^/]+)$/, '/proforma/scenario/$1'],
  // /learn/m0/l0-1 → /primer/l0-1. Lesson ids are globally unique, so the
  // module segment was always redundant for addressing.
  [/^\/learn\/[^/]+\/([^/]+)$/, '/primer/$1'],
];

/**
 * Where an old path should land, or null if it is already current.
 *
 * LONGEST PREFIX WINS. `/library/papers/H4` has to match `/library/papers`
 * rather than `/library`, or it lands on `/biorepo/papers/H4` — a path that is
 * itself retired. Trying progressively shorter prefixes makes the specific
 * rule beat the general one without anybody having to order the map by hand.
 *
 * The tail is preserved, so a deep link keeps its target: `/organisms/<id>`
 * reaches `/geneos/hosts/<id>` rather than dumping the reader at the top
 * of the catalogue to find their strain again.
 */
export function redirectFor(path: string): string | null {
  // MOST SPECIFIC FIRST, and an exact entry outranks a pattern. Running the
  // patterns first sent `/proforma/compare` to `/proforma/scenario/compare`,
  // because "compare" looks exactly like a scenario id to a regex. An exact
  // entry is somebody having decided about that one path; a pattern is a
  // guess that happens to be right most of the time.
  const exact = REDIRECTS[path];
  if (exact) return exact;

  for (const [pattern, replacement] of PATTERN_REDIRECTS) {
    if (pattern.test(path)) return path.replace(pattern, replacement);
  }

  // Then the longest matching prefix, so `/library/papers/H4` matches
  // `/library/papers` rather than `/library` — the latter would land it on
  // `/biorepo/papers/H4`, a path that is itself retired.
  const segments = path.split('/').filter(Boolean);
  for (let n = segments.length - 1; n > 0; n--) {
    const prefix = `/${segments.slice(0, n).join('/')}`;
    const to = REDIRECTS[prefix];
    if (to) return to + path.slice(prefix.length);
  }
  return null;
}
