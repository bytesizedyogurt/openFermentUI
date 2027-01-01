// The surface registry: one entry for each tool, view and planned area, by the name a person reads. The Directory draws
// TOOLS as its cards, and Find lists TOOLS and VIEWS, each found by the older words in `aliases` too. `pnpm gen:surfaces`
// writes every entry to docs/SURFACES.md.
import {
  BadgeCheck,
  Box,
  ChartSpline,
  ClipboardList,
  Coins,
  Copy,
  Cpu,
  Dna,
  Factory,
  Filter,
  FlaskConical,
  Gauge,
  GitBranch,
  GitCompareArrows,
  GraduationCap,
  History,
  Inbox,
  KeyRound,
  Library as LibraryIcon,
  LineChart,
  MapPinned,
  Megaphone,
  NotebookText,
  PackageCheck,
  Play,
  Ruler,
  ScrollText,
  Signature,
  Sparkles,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

/** The Directory's headings, in their order. */
export const GROUPS = ['Model', 'Evidence', 'Bench', 'Exchange', 'People'] as const;

interface Surface {
  label: string;
  to: string;
  /** What a person does there, in one line. */
  does: string;
  icon: LucideIcon;
  /** The part of the application it is reached from. */
  home: 'map' | 'directory' | 'flowsheet';
  kind: 'tool' | 'view' | 'lens' | 'path' | 'drawer' | 'panel' | 'layer';
  /** The Directory heading it stands under. */
  group?: (typeof GROUPS)[number];
}

/** A surface that does something today. */
export interface Place extends Surface {
  state: 'working';
  aliases: string[];
}

/** A set-aside surface has screens that no menu lists. A planned surface has no screen. */
export interface HeldPlace extends Surface {
  state: 'set-aside' | 'planned';
  /** What does part of its work today. */
  today: string;
  /** What must exist before a menu can list it. */
  needs: [string, ...string[]];
  /** The list, page or tab it joins. */
  slot: string;
}

export const DIRECTORY = '/directory';
/** The list of projects: a tab of Intake, outside every project. */
export const PROJECTS = '/intake/projects';

/** The Directory's cards, in their order. A new tool adds one. */
export const TOOLS: Place[] = [
  {
    label: 'Proforma',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model',
    to: '/proforma',
    does: 'Cost a plant and run library plants',
    aliases: ['simulate', 'simulation', 'economics', 'cost', 'scenarios', 'run a plant', 'benchmark', 'reference plant'],
    icon: LineChart,
  },
  {
    label: 'All runs',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model',
    to: '/proforma/studies',
    does: 'Every run in the project, with comparisons and the export',
    aliases: ['runs', 'studies', 'comparisons', 'export'],
    icon: Play,
  },
  {
    label: 'fermOS',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model',
    to: '/fermos',
    does: 'Fit, forecast and simulate a fermentation; size the vessel',
    aliases: ['fermenter', 'fermentation', 'bioreactor', 'reactor', 'kinetics', 'monod', 'kla', 'oxygen transfer', 'transport', 'fed-batch', 'feeding', 'scale-up', 'control'],
    icon: FlaskConical,
  },
  {
    label: 'pureOS',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model',
    to: '/pureos',
    does: 'Build a downstream train and run it',
    aliases: ['downstream', 'purification', 'harvest', 'lysis', 'capture', 'chromatography', 'polish', 'unit operations', 'process train', 'train', 'recovery', 'step recovery', 'storage'],
    icon: Filter,
  },
  {
    label: 'geneOS',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model',
    to: '/geneos',
    does: 'Maximum yield from a metabolic model; strains',
    aliases: ['organisms', 'strains', 'hosts', 'chassis', 'sequence', 'enzyme', 'genes', 'construct', 'pathway', 'metabolic', 'genome-scale', 'gem', 'fba', 'strain design', 'knockout'],
    icon: Dna,
  },
  {
    label: 'Intake',
    state: 'working', home: 'directory', kind: 'tool', group: 'Evidence',
    to: '/intake/ingest',
    does: 'Add documents and flowsheet files; projects',
    aliases: ['ingest', 'import', 'documents', 'fetch', 'queue', 'upload'],
    icon: Inbox,
  },
  {
    label: 'BioRepo',
    state: 'working', home: 'directory', kind: 'tool', group: 'Evidence',
    to: '/biorepo',
    does: 'Papers, search and computed results',
    aliases: ['library', 'corpus', 'papers', 'records'],
    icon: LibraryIcon,
  },
  {
    label: 'Review queue',
    state: 'working', home: 'directory', kind: 'tool', group: 'Evidence',
    to: '/guild',
    does: 'Check an extracted value against its source',
    aliases: ['guild', 'review', 'triage', 'unverified'],
    icon: BadgeCheck,
  },
  {
    label: 'Runbooks',
    state: 'working', home: 'directory', kind: 'tool', group: 'Bench',
    to: '/runbooks',
    does: 'Lock predictions, take readings, compare the outcome',
    aliases: ['claims', 'predictions'],
    icon: GitBranch,
  },
  {
    label: 'Postdoc',
    state: 'working', home: 'directory', kind: 'tool', group: 'Evidence',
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
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence',
    to: PROJECTS,
    does: 'Open or create a project',
    aliases: ['home', 'start', 'all projects', 'new project'],
    icon: Inbox,
  },
  {
    label: 'Extracted values',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence',
    to: '/intake',
    does: 'Values found in the documents, with their quotes',
    aliases: ['extract', 'extraction', 'records', 'units', 'unit system', 'record fields', 'ontology'],
    icon: Inbox,
  },
  {
    label: 'Extraction scores',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence',
    to: '/biorepo/witness',
    does: 'Precision and recall against the reference set',
    aliases: ['witness', 'validation', 'gold set', 'reference set', 'metrics'],
    icon: Inbox,
  },
  {
    label: 'Flowsheet files',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence',
    to: '/flowsheets',
    does: 'Import a flowsheet file, or open one saved here',
    aliases: ['sff', 'flowsheets', 'import a flowsheet'],
    icon: Inbox,
  },
  {
    label: 'Strains',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/geneos/hosts',
    does: 'What is recorded of each strain',
    aliases: ['organisms', 'hosts', 'chassis'],
    icon: Dna,
  },
  {
    label: 'Maximum yield',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/geneos/model',
    does: 'The yield a metabolic model allows, with the reported yields',
    aliases: ['model', 'pathway', 'ceiling', 'yield ceiling', 'flux balance', 'fba', 'genome-scale model', 'cobra', 'frontier', 'sugar mix'],
    icon: Dna,
  },
  {
    label: 'Edit strains',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/catalogues',
    does: 'Add or change a strain and its other names',
    aliases: ['catalogue', 'catalogues', 'add a strain', 'strain catalogue', 'aliases', 'other names'],
    icon: Dna,
  },
  {
    label: 'Edit products',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/catalogues/products',
    does: 'Add or change a product, its class and its sequence',
    aliases: ['add a product', 'product catalogue', 'product class', 'secreted', 'intracellular', 'sequence'],
    icon: Dna,
  },
  {
    label: 'Forecast',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/fermos/forecast',
    does: 'Predicted range for the next run, from a fitted run',
    aliases: ['kinetic fit', 'growth rate', 'mu max', 'luedeking piret', 'logistic', 'time series'],
    icon: FlaskConical,
  },
  {
    label: 'Simulate',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/fermos/simulate',
    does: 'Simulate a fermentation from a kinetic model',
    aliases: ['simulation', 'simulate a run', 'model family', 'monod', 'batch culture', 'fed-batch', 'fed batch', 'chemostat', 'time course'],
    icon: FlaskConical,
  },
  {
    label: 'Vessel',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/fermos/vessel',
    does: 'Size a fermenter for a simulation with BioSTEAM',
    aliases: ['vessel design', 'bioreactor', 'kla', 'aeration', 'oxygen balance'],
    icon: FlaskConical,
  },
  {
    label: 'Broth properties',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/fermos/broth',
    does: 'Density, heat capacity and viscosity of a broth',
    aliases: ['thermosteam', 'thermodynamic properties', 'density', 'viscosity', 'heat capacity', 'bubble point', 'dew point'],
    icon: FlaskConical,
  },
  {
    label: 'New train',
    state: 'working', home: 'directory', kind: 'view', group: 'Model',
    to: '/pureos/build/new',
    does: 'Build a downstream train and run it in BioSTEAM',
    aliases: ['builder', 'build a train', 'train builder', 'unit catalogue', 'purity', 'downstream train'],
    icon: Filter,
  },
  {
    label: 'Depositions',
    state: 'working', home: 'directory', kind: 'view', group: 'Bench',
    to: '/runbooks/depositions',
    does: 'Bench measurements and observations',
    aliases: ['deposition', 'bench', 'readings'],
    icon: GitBranch,
  },
  {
    label: 'Prediction ledger',
    state: 'working', home: 'directory', kind: 'view', group: 'Bench',
    to: '/runbooks/ledger',
    does: 'Predictions compared with measurements',
    aliases: ['ledger', 'predictions', 'hit rate', 'scorecard'],
    icon: GitBranch,
  },
  {
    label: 'Search the papers',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence',
    to: '/biorepo/search',
    does: 'Full-text search of the documents',
    aliases: ['search', 'passages', 'full text search', 'find in papers'],
    icon: LibraryIcon,
  },
  {
    label: 'Computed results',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence',
    to: '/biorepo/artifacts',
    does: 'Results saved by the tools, with their inputs',
    aliases: ['artifacts', 'computed', 'basis', 'replay'],
    icon: LibraryIcon,
  },
];

/** The set-aside and planned areas. One that starts working moves to TOOLS or VIEWS. */
export const HELD: HeldPlace[] = [
  {
    label: 'Protocols',
    state: 'set-aside', home: 'directory', kind: 'view', group: 'Bench',
    to: '/runbooks/protocols',
    does: 'Write a bench protocol, keep its versions and run it',
    today: 'The protocol list, a protocol’s page and its editor open at their addresses.',
    needs: ['A decision to list it again'],
    slot: 'View of Runbooks',
    icon: GitBranch,
  },
  {
    label: 'Primer',
    state: 'set-aside', home: 'directory', kind: 'tool', group: 'People',
    to: '/primer',
    does: 'Read a lesson, follow a path and practise',
    today: 'The lessons, the path and the practice open at their addresses.',
    needs: ['A decision to list it again'],
    slot: 'Tool',
    icon: GraduationCap,
  },
  {
    label: 'Guild',
    state: 'set-aside', home: 'directory', kind: 'tool', group: 'People',
    to: '/guild/matrix',
    does: 'See who holds which skill, and check a skill at the bench',
    today: 'The matrix, people, skills and checks open at their addresses.',
    needs: ['A decision to list it again'],
    slot: 'Views of Review queue',
    icon: Users,
  },
  {
    label: 'Studies',
    state: 'planned', home: 'directory', kind: 'tool', group: 'Model',
    to: '/planned/studies',
    does: 'Keep a question, its alternatives and the decision with the runs that support them',
    today: 'All runs lists every run and comparison. “Export all runs” writes study.json, study.md and the SFF files.',
    needs: ['Question, decision and revision fields on the study record'],
    slot: 'Successor to All runs',
    icon: NotebookText,
  },
  {
    label: 'What changed',
    state: 'planned', home: 'directory', kind: 'view', group: 'Model',
    to: '/planned/what-changed',
    does: 'See which runs and decisions a corrected record affects',
    today: 'Influence on the flowsheet compares two solved runs and says whether one value affects another.',
    needs: ['An index from records to runs to decisions'],
    slot: 'View of Studies',
    icon: GitCompareArrows,
  },
  {
    label: 'Check an exported study',
    state: 'planned', home: 'directory', kind: 'view', group: 'Model',
    to: '/planned/export-check',
    does: 'Open an exported study on another computer and check it is complete',
    today: 'The export opens with Python’s standard library alone.',
    needs: ['An importer for the export'],
    slot: 'View of Studies',
    icon: PackageCheck,
  },
  {
    label: 'Standards',
    state: 'planned', home: 'directory', kind: 'tool', group: 'Exchange',
    to: '/planned/standards',
    does: 'Read the file format and the engine contract, and test an engine against them',
    today: 'docs/api holds the specifications. One command runs the eight conformance checks on an engine.',
    needs: ['Published test files'],
    slot: 'Tool',
    icon: ScrollText,
  },
  {
    label: 'Installed engines',
    state: 'planned', home: 'directory', kind: 'view', group: 'Exchange',
    to: '/planned/engines',
    does: 'See the engines and Postdoc’s tools on this service',
    today: 'The service answers /api/engines with each engine and its last conformance result. docs/TOOLS.md lists the tools.',
    needs: ['A screen that reads /api/engines'],
    slot: 'View of Standards',
    icon: Cpu,
  },
  {
    label: 'Signed review',
    state: 'planned', home: 'directory', kind: 'tool', group: 'Evidence',
    to: '/planned/signed-review',
    does: 'State the scope of a review, sign a version, record a dissent and appeal',
    today: 'The review queue records who accepted or rejected each value.',
    needs: ['Accounts', 'Decisions on who may review and how an appeal is heard'],
    slot: 'Grows from Review queue',
    icon: Signature,
  },
  {
    label: 'Findings',
    state: 'planned', home: 'directory', kind: 'tool', group: 'Evidence',
    to: '/planned/findings',
    does: 'Publish a conclusion, its corrections and where to challenge it',
    today: 'No screen does this.',
    needs: ['Accounts', 'Permission to publish'],
    slot: 'Tool',
    icon: Megaphone,
  },
  {
    label: 'Model evaluation',
    state: 'planned', home: 'directory', kind: 'view', group: 'Evidence',
    to: '/planned/evaluation',
    does: 'Compare the language models Postdoc uses, with their scores and spending',
    today: '“pnpm eval” scores the models, and the service holds a daily budget.',
    needs: ['A finished comparison of the models'],
    slot: 'View of Postdoc',
    icon: Gauge,
  },
  {
    label: 'Accounts and permissions',
    state: 'planned', home: 'directory', kind: 'panel', group: 'People',
    to: '/planned/accounts',
    does: 'Sign in, and set who may read or change a project',
    today: 'The application asks for a name at the first save. Each request names one project.',
    needs: ['A new decision on access (ADR-005)'],
    slot: 'Section of Settings',
    icon: KeyRound,
  },
  {
    label: 'More sites and industries',
    state: 'planned', home: 'map', kind: 'layer',
    to: '/planned/more-sites',
    does: 'Study another documented plant or product',
    today: 'The map lists its documented sites, and Goods lists their products.',
    needs: ['Sources under the licences ADR-024 allows'],
    slot: 'Sites and Goods',
    icon: MapPinned,
  },
  {
    label: 'Checks on a figure',
    state: 'planned', home: 'map', kind: 'panel',
    to: '/planned/figure-checks',
    does: 'See who checked a figure’s arithmetic, assumptions and outcome',
    today: 'Every figure opens to its source or its arithmetic.',
    needs: ['Accounts'],
    slot: 'Figure card',
    icon: BadgeCheck,
  },
  {
    label: 'Map figure as an assumption',
    state: 'planned', home: 'map', kind: 'panel',
    to: '/planned/figure-to-scenario',
    does: 'Copy a figure from the map into a scenario as your own assumption',
    today: 'No run reads a map figure (ADR-024).',
    needs: ['A decision to change ADR-024'],
    slot: 'Figure card',
    icon: Copy,
  },
  {
    label: 'Regional capability',
    state: 'planned', home: 'map', kind: 'layer',
    to: '/planned/regional-capability',
    does: 'Find suppliers, repair, water connections and shared utilities near a site',
    today: 'The Layers menu shows the map’s present layers.',
    needs: ['Public datasets, each total tied to its source'],
    slot: 'Layers',
    icon: Factory,
  },
  {
    label: 'Site layout in three dimensions',
    state: 'planned', home: 'map', kind: 'lens',
    to: '/planned/site-layout',
    does: 'See how a plant’s equipment stands on its site',
    today: 'The Layout lens of a library model arranges its equipment on a plan.',
    needs: ['Geometry records for the equipment'],
    slot: 'Layout lens of a site’s model',
    icon: Box,
  },
  {
    label: 'Revision history',
    state: 'planned', home: 'flowsheet', kind: 'lens',
    to: '/planned/revision-history',
    does: 'See the revisions of a run and what changed between them',
    today: 'The Runs drawer lists the project’s runs, and Compare shows the differences between two.',
    needs: ['Revision ids on a study'],
    slot: 'Lens',
    icon: History,
  },
  {
    label: 'Uncertainty',
    state: 'planned', home: 'flowsheet', kind: 'lens',
    to: '/planned/uncertainty',
    does: 'See the range of each result and the inputs that widen it',
    today: 'Every number has an origin (ADR-006).',
    needs: ['A method for uncertainty (ADR-006)'],
    slot: 'Lens',
    icon: ChartSpline,
  },
  {
    label: 'Break-even price',
    state: 'planned', home: 'flowsheet', kind: 'lens',
    to: '/planned/break-even',
    does: 'Find the input value that meets a target price',
    today: 'The Cost lens shows equipment cost. A scenario draws a cost waterfall and a tornado figure.',
    needs: ['A solve that runs from a price back to its inputs'],
    slot: 'Cost lens, and a view of Proforma',
    icon: Coins,
  },
  {
    label: 'Permits and operating history',
    state: 'planned', home: 'flowsheet', kind: 'panel',
    to: '/planned/operating-history',
    does: 'Read a unit’s permits, maintenance and failures',
    today: 'Site data records hold a project’s location, each marked verified or assumed.',
    needs: ['Record types for permits, maintenance and failures'],
    slot: 'Side panel',
    icon: ClipboardList,
  },
  {
    label: 'Physical fit',
    state: 'planned', home: 'flowsheet', kind: 'path',
    to: '/planned/physical-fit',
    does: 'Check that equipment fits its space and can be reached',
    today: 'A closer view draws a vessel to scale where the record gives its dimensions.',
    needs: ['Geometry stored apart from the drawing', 'A fit check in the service'],
    slot: 'Construction path',
    icon: Ruler,
  },
  {
    label: 'Place and connect units',
    state: 'planned', home: 'flowsheet', kind: 'tool',
    to: '/planned/connect-units',
    does: 'Add a unit to a flowsheet and connect its streams',
    today: 'The inputs of a library plant can be changed. An imported file is read only.',
    needs: ['A flowsheet builder in the service'],
    slot: 'Canvas tools',
    icon: Workflow,
  },
  {
    label: 'Scenario changes from Postdoc',
    state: 'planned', home: 'flowsheet', kind: 'panel',
    to: '/planned/scenario-changes',
    does: 'Review a change Postdoc proposes to a Proforma scenario',
    today: 'Postdoc can propose changes to a run’s draft on the flowsheet.',
    needs: ['A field for the proposal in the service'],
    slot: 'Postdoc tab',
    icon: Sparkles,
  },
];

/** The planned surface at an address, or none. */
export const plannedAt = (path: string): HeldPlace | undefined => HELD.find((p) => p.state === 'planned' && p.to === path);

/** What the tooltip on a planned lens, view or tab says. */
export const plannedWords = (p: HeldPlace): string => `Planned. Needs ${p.needs[0][0].toLowerCase()}${p.needs[0].slice(1)}.`;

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
  '/settings/units': '/intake',
  '/settings/export': '/settings/appearance',
  '/geneos/pathway': '/geneos/model',
  '/protocols': '/runbooks/protocols',
  '/depositions': '/runbooks/depositions',
  '/witness': '/biorepo/witness',

  // ── Paths that moved between owners ─────────────────────
  '/biorepo/papers': '/biorepo/paper',
  '/biorepo/ingest': '/intake/ingest',
  '/biorepo/compare': '/proforma/studies',
  '/proforma/compare': '/proforma/studies',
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
  '/simulate/compare': '/proforma/studies',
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
  // /proforma/reference and /proforma/target-price, nor All runs' /proforma/studies, /proforma/runs and
  // /proforma/comparisons)
  [/^\/proforma\/(?!(?:scenario|reference|studies|runs|comparisons|target-price)(?:\/|$))([^/]+)$/, '/proforma/scenario/$1'],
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
