// The surface registry: one entry for each card, view and planned surface, by the name a person reads. The Directory draws
// TOOLS as its cards, and Find lists TOOLS and VIEWS, each found by the other words in `aliases` too. `pnpm gen:surfaces`
// writes every entry to docs/SURFACES.md.
import {
  Dna,
  Filter,
  FlaskConical,
  GitBranch,
  Inbox,
  Library as LibraryIcon,
  LineChart,
  Map as MapIcon,
  Play,
  Sheet as SheetIcon,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { outside } from '@/lib/project';

interface Surface {
  label: string;
  to: string;
  /** What a person does there, in one line. */
  does: string;
  /** Other words a person looks for it by. */
  aliases: string[];
}

/** A card of the Directory. */
export interface Tool extends Surface {
  state: 'working';
  icon: LucideIcon;
  column: 1 | 2 | 3 | 4;
}

/** A screen inside a tool, listed on the card at `in`. */
export interface View extends Surface {
  state: 'working';
  in: string;
}

/** A surface with no screen yet. */
export interface Planned extends Surface {
  state: 'planned';
  in: string;
  /** Working views that do part of its job. */
  now: string[];
  /** What must exist before it can be built. */
  needs: [string, ...string[]];
}

export const DIRECTORY = '/directory';
/** The list of projects: a tab of Intake, outside every project. */
export const PROJECTS = '/intake/projects';

/** The Directory's cards, by column and then from the top. A new tool adds one. */
export const TOOLS: Tool[] = [
  {
    label: 'Map',
    state: 'working', column: 1,
    to: '/',
    does: 'Documented plants, their supply and markets',
    aliases: ['world', 'atlas', 'places', 'sites', 'earth', 'locations'],
    icon: MapIcon,
  },
  {
    label: 'Flowsheet',
    state: 'working', column: 1,
    to: '/sheet',
    does: 'The plant of the open project',
    aliases: ['sheet', 'drawing', 'process flow diagram', 'pfd', 'home', 'start'],
    icon: SheetIcon,
  },
  {
    label: 'Intake',
    state: 'working', column: 2,
    to: '/intake/ingest',
    does: 'Add documents and flowsheet files',
    aliases: ['ingest', 'import', 'documents', 'fetch', 'queue', 'upload', 'pdf', 'add a paper'],
    icon: Inbox,
  },
  {
    label: 'BioRepo',
    state: 'working', column: 2,
    to: '/biorepo',
    does: 'Papers and computed results',
    aliases: ['library', 'corpus', 'papers', 'records', 'literature'],
    icon: LibraryIcon,
  },
  {
    label: 'Postdoc',
    state: 'working', column: 2,
    to: '/postdoc',
    does: 'Questions and their cited answers',
    aliases: ['ask', 'chat', 'agent', 'assistant', 'question', 'llm'],
    icon: Sparkles,
  },
  {
    label: 'Runbooks',
    state: 'working', column: 2,
    to: '/runbooks',
    does: 'Lock predictions and compare the outcome',
    aliases: ['claims', 'predictions', 'experiment', 'bench'],
    icon: GitBranch,
  },
  {
    label: 'Proforma',
    state: 'working', column: 3,
    to: '/proforma',
    does: 'Cost a plant and run library plants',
    aliases: ['simulate', 'simulation', 'economics', 'scenarios', 'run a plant', 'benchmark', 'reference plant', 'price', 'selling price', 'capital cost', 'operating cost', 'mesp', 'msp', 'capex', 'opex', 'techno-economic analysis', 'tea'],
    icon: LineChart,
  },
  {
    label: 'All runs',
    state: 'working', column: 3,
    to: '/proforma/studies',
    does: 'Every run in the project, and the export',
    aliases: ['runs', 'export', 'history of runs', 'scenarios'],
    icon: Play,
  },
  {
    label: 'fermOS',
    state: 'working', column: 3,
    to: '/fermos',
    does: 'Fit and forecast a fermentation',
    aliases: ['fermenter', 'fermentation', 'bioreactor', 'reactor', 'kinetics', 'monod', 'kla', 'oxygen transfer', 'transport', 'fed-batch', 'feeding', 'scale-up', 'control', 'titre'],
    icon: FlaskConical,
  },
  {
    label: 'geneOS',
    state: 'working', column: 4,
    to: '/geneos',
    does: 'Strains and their maximum yields',
    aliases: ['organisms', 'strains', 'hosts', 'chassis', 'sequence', 'enzyme', 'genes', 'construct', 'pathway', 'metabolic', 'genome-scale', 'gem', 'fba', 'strain design', 'knockout', 'microbe'],
    icon: Dna,
  },
  {
    label: 'pureOS',
    state: 'working', column: 4,
    to: '/pureos',
    does: 'Build a downstream train and run it',
    aliases: ['downstream', 'purification', 'harvest', 'lysis', 'capture', 'chromatography', 'polish', 'unit operations', 'process train', 'train', 'recovery', 'step recovery', 'storage', 'separation'],
    icon: Filter,
  },
  {
    label: 'Guild',
    state: 'working', column: 4,
    to: '/guild',
    does: 'People, skills and review',
    aliases: ['guild', 'team'],
    icon: Users,
  },
];

/** The screens inside a tool that a person looks for by name, in the order their card lists them. */
export const VIEWS: View[] = [
  {
    label: 'Goods',
    state: 'working', in: '/',
    to: '/good',
    does: 'Producers, exporters and importers of each good',
    aliases: ['trade', 'commodity', 'exporters', 'importers'],
  },
  {
    label: 'Extracted values',
    state: 'working', in: '/intake/ingest',
    to: '/intake',
    does: 'Values found in the documents, with their quotes',
    aliases: ['extract', 'extraction', 'records', 'units', 'unit system', 'record fields', 'ontology'],
  },
  {
    label: 'Extraction scores',
    state: 'working', in: '/intake/ingest',
    to: '/biorepo/witness',
    does: 'Precision and recall against the reference set',
    aliases: ['witness', 'validation', 'gold set', 'reference set', 'metrics'],
  },
  {
    label: 'Flowsheet files',
    state: 'working', in: '/intake/ingest',
    to: '/flowsheets',
    does: 'Import a flowsheet file, or open one saved here',
    aliases: ['sff', 'flowsheets', 'import a flowsheet'],
  },
  {
    label: 'Projects',
    state: 'working', in: '/intake/ingest',
    to: PROJECTS,
    does: 'Open or create a project',
    aliases: ['home', 'start', 'all projects', 'new project'],
  },
  {
    label: 'Search the papers',
    state: 'working', in: '/biorepo',
    to: '/biorepo/search',
    does: 'Full-text search of the documents',
    aliases: ['search', 'passages', 'full text search', 'find in papers'],
  },
  {
    label: 'Computed results',
    state: 'working', in: '/biorepo',
    to: '/biorepo/artifacts',
    does: 'Results saved by the tools, with their inputs',
    aliases: ['artifacts', 'computed', 'basis', 'replay'],
  },
  {
    label: 'Protocols',
    state: 'working', in: '/runbooks',
    to: '/runbooks/protocols',
    does: 'Write a bench protocol, keep its versions and run it',
    aliases: ['method', 'procedure', 'sop'],
  },
  {
    label: 'Depositions',
    state: 'working', in: '/runbooks',
    to: '/runbooks/depositions',
    does: 'Bench measurements and observations',
    aliases: ['deposition', 'bench', 'readings'],
  },
  {
    label: 'Prediction ledger',
    state: 'working', in: '/runbooks',
    to: '/runbooks/ledger',
    does: 'Predictions compared with measurements',
    aliases: ['ledger', 'predictions', 'hit rate', 'scorecard'],
  },
  {
    label: 'Comparisons',
    state: 'working', in: '/proforma/studies',
    to: '/proforma/studies/comparisons',
    does: 'See runs side by side, with the predictions made from each',
    aliases: ['compare', 'compare runs', 'baseline', 'difference'],
  },
  {
    label: 'Result ranges',
    state: 'working', in: '/proforma/studies',
    to: '/proforma/studies/ranges',
    does: 'See the stored range of each result and how its inputs rank with the price',
    aliases: ['uncertainty', 'monte carlo', 'percentile', 'sensitivity', 'rank correlation', 'interval'],
  },
  {
    label: 'Results to recheck',
    state: 'working', in: '/proforma/studies',
    to: '/proforma/studies/recheck',
    does: 'Find results that used a record corrected or rejected since',
    aliases: ['what changed', 'stale', 'outdated', 'corrected'],
  },
  {
    label: 'Check an export',
    state: 'working', in: '/proforma/studies',
    to: '/proforma/studies/check',
    does: 'Compare an exported file with its manifest',
    aliases: ['check an exported study', 'manifest', 'verify', 'zip'],
  },
  {
    label: 'Forecast',
    state: 'working', in: '/fermos',
    to: '/fermos/forecast',
    does: 'Predicted range for the next run, from a fitted run',
    aliases: ['kinetic fit', 'growth rate', 'mu max', 'luedeking piret', 'logistic', 'time series'],
  },
  {
    label: 'Simulate',
    state: 'working', in: '/fermos',
    to: '/fermos/simulate',
    does: 'Simulate a fermentation from a kinetic model',
    aliases: ['simulation', 'simulate a run', 'model family', 'monod', 'batch culture', 'fed-batch', 'fed batch', 'chemostat', 'time course'],
  },
  {
    label: 'Vessel',
    state: 'working', in: '/fermos',
    to: '/fermos/vessel',
    does: 'Size a fermenter for a simulation with BioSTEAM',
    aliases: ['vessel design', 'kla', 'aeration', 'oxygen balance', 'fermenter size'],
  },
  {
    label: 'Broth properties',
    state: 'working', in: '/fermos',
    to: '/fermos/broth',
    does: 'Density, heat capacity and viscosity of a broth',
    aliases: ['thermosteam', 'thermodynamic properties', 'density', 'viscosity', 'heat capacity', 'bubble point', 'dew point'],
  },
  {
    label: 'Strains',
    state: 'working', in: '/geneos',
    to: '/geneos/hosts',
    does: 'What is recorded of each strain',
    aliases: ['organisms', 'hosts', 'chassis'],
  },
  {
    label: 'Maximum yield',
    state: 'working', in: '/geneos',
    to: '/geneos/model',
    does: 'The yield a metabolic model allows, with the reported yields',
    aliases: ['model', 'pathway', 'ceiling', 'yield ceiling', 'flux balance', 'fba', 'genome-scale model', 'cobra', 'frontier', 'sugar mix'],
  },
  {
    label: 'Edit strains',
    state: 'working', in: '/geneos',
    to: '/catalogues',
    does: 'Add or change a strain and its other names',
    aliases: ['catalogue', 'catalogues', 'add a strain', 'strain catalogue', 'aliases', 'other names'],
  },
  {
    label: 'Edit products',
    state: 'working', in: '/geneos',
    to: '/catalogues/products',
    does: 'Add or change a product, its class and its sequence',
    aliases: ['add a product', 'product catalogue', 'product class', 'secreted', 'intracellular', 'sequence'],
  },
  {
    label: 'New train',
    state: 'working', in: '/pureos',
    to: '/pureos/build/new',
    does: 'Build a downstream train and run it in BioSTEAM',
    aliases: ['builder', 'build a train', 'train builder', 'unit catalogue', 'purity', 'downstream train'],
  },
  {
    label: 'Review queue',
    state: 'working', in: '/guild',
    to: '/guild',
    does: 'Check an extracted value against its source',
    aliases: ['review', 'triage', 'unverified'],
  },
  {
    label: 'Skills matrix',
    state: 'working', in: '/guild',
    to: '/guild/matrix',
    does: 'See who can run a protocol',
    aliases: ['matrix', 'competence', 'training matrix'],
  },
  {
    label: 'Lessons',
    state: 'working', in: '/guild',
    to: '/primer',
    does: 'Read a lesson, follow a path and practise',
    aliases: ['primer', 'learn', 'training', 'practice', 'my path'],
  },
  {
    label: 'Edit skills',
    state: 'working', in: '/guild',
    to: '/catalogues/skills',
    does: 'Add a skill and set its policy',
    aliases: ['skill catalogue'],
  },
  {
    label: 'Edit lessons',
    state: 'working', in: '/guild',
    to: '/catalogues/lessons',
    does: 'Add a lesson and its questions',
    aliases: ['lesson catalogue'],
  },
];

/** The planned surfaces. One that starts working moves to TOOLS or VIEWS. */
export const HELD: Planned[] = [
  {
    label: 'More sites and industries',
    state: 'planned', in: '/',
    to: '/planned/more-sites',
    does: 'Study another documented plant or product',
    aliases: ['new site', 'add a plant', 'industries'],
    now: ['/good'],
    needs: ['Sources under the licences the map accepts'],
  },
  {
    label: 'Checks on a figure',
    state: 'planned', in: '/',
    to: '/planned/figure-checks',
    does: 'See who checked a figure’s arithmetic, assumptions and outcome',
    aliases: ['verify a figure', 'reviewed figure'],
    now: [],
    needs: ['Accounts'],
  },
  {
    label: 'Map figure as an assumption',
    state: 'planned', in: '/',
    to: '/planned/figure-to-scenario',
    does: 'Copy a figure from the map into a scenario as your own assumption',
    aliases: ['use a figure', 'copy a figure'],
    now: [],
    needs: ['A decision to let a map figure enter a scenario'],
  },
  {
    label: 'Regional capability',
    state: 'planned', in: '/',
    to: '/planned/regional-capability',
    does: 'Find suppliers, repair, water connections and shared utilities near a site',
    aliases: ['suppliers', 'infrastructure', 'water connection'],
    now: [],
    needs: ['Public datasets, each total tied to its source'],
  },
  {
    label: 'Site layout in three dimensions',
    state: 'planned', in: '/',
    to: '/planned/site-layout',
    does: 'See how a plant’s equipment stands on its site',
    aliases: ['plot plan', '3d', 'layout'],
    now: [],
    needs: ['Geometry records for the equipment'],
  },
  {
    label: 'Revision history',
    state: 'planned', in: '/sheet',
    to: '/planned/revision-history',
    does: 'See the revisions of a run and what changed between them',
    aliases: ['versions', 'history'],
    now: [],
    needs: ['Revision ids on a study'],
  },
  {
    label: 'Permits and operating history',
    state: 'planned', in: '/sheet',
    to: '/planned/operating-history',
    does: 'Read a unit’s permits, maintenance and failures',
    aliases: ['permit', 'maintenance', 'downtime', 'compliance'],
    now: [],
    needs: ['Record types for permits, maintenance and failures'],
  },
  {
    label: 'Physical fit',
    state: 'planned', in: '/sheet',
    to: '/planned/physical-fit',
    does: 'Check that equipment fits its space and can be reached',
    aliases: ['clearance', 'access', 'plot space'],
    now: [],
    needs: ['Geometry stored apart from the drawing', 'a fit check in the service'],
  },
  {
    label: 'Place and connect units',
    state: 'planned', in: '/sheet',
    to: '/planned/connect-units',
    does: 'Add a unit to a flowsheet and connect its streams',
    aliases: ['add a unit', 'connect', 'flowsheet builder'],
    now: ['/pureos/build/new', '/flowsheets'],
    needs: ['A flowsheet builder in the service'],
  },
  {
    label: 'Scenario changes from Postdoc',
    state: 'planned', in: '/sheet',
    to: '/planned/scenario-changes',
    does: 'Review a change Postdoc proposes to a Proforma scenario',
    aliases: ['propose a change', 'suggestions'],
    now: ['/postdoc'],
    needs: ['A field for the proposal in the service'],
  },
  {
    label: 'Findings',
    state: 'planned', in: '/biorepo',
    to: '/planned/findings',
    does: 'Publish a conclusion, its corrections and where to challenge it',
    aliases: ['publish', 'conclusion', 'corrections'],
    now: [],
    needs: ['Accounts', 'permission to publish'],
  },
  {
    label: 'Model evaluation',
    state: 'planned', in: '/postdoc',
    to: '/planned/evaluation',
    does: 'Compare the language models Postdoc uses, with their scores and spending',
    aliases: ['eval', 'language models', 'spending'],
    now: [],
    needs: ['A finished comparison of the models'],
  },
  {
    label: 'Uncertainty',
    state: 'planned', in: '/proforma',
    to: '/planned/uncertainty',
    does: 'See the range of each result and the inputs that widen it',
    aliases: ['monte carlo', 'confidence interval', 'error bars'],
    now: ['/proforma/studies/ranges'],
    needs: ['A method for uncertainty'],
  },
  {
    label: 'Studies',
    state: 'planned', in: '/proforma/studies',
    to: '/planned/studies',
    does: 'Keep a question, its alternatives and the decision with the runs that support them',
    aliases: ['study', 'decision', 'alternatives'],
    now: ['/proforma/studies/comparisons'],
    needs: ['Question, decision and revision fields on the study record'],
  },
  {
    label: 'Signed review',
    state: 'planned', in: '/guild',
    to: '/planned/signed-review',
    does: 'State the scope of a review, sign a version, record a dissent and appeal',
    aliases: ['signature', 'sign', 'dissent', 'appeal'],
    now: ['/guild'],
    needs: ['Accounts', 'decisions on who may review and how an appeal is heard'],
  },
  {
    label: 'Accounts and permissions',
    state: 'planned', in: '/guild',
    to: '/planned/accounts',
    does: 'Sign in, and set who may read or change a project',
    aliases: ['sign in', 'login', 'password', 'permissions'],
    now: ['/settings/corpus'],
    needs: ['A decision on access'],
  },
  {
    label: 'Break-even price',
    state: 'planned', in: '/proforma',
    to: '/planned/break-even',
    does: 'Find the input value that meets a target price',
    aliases: [],
    now: [],
    needs: ['A solve that runs from a price back to its inputs'],
  },
  {
    label: 'Standards',
    state: 'planned', in: '/sheet',
    to: '/planned/standards',
    does: 'Read the file format and the engine contract, and test an engine against them',
    aliases: [],
    now: [],
    needs: ['Published test files'],
  },
  {
    label: 'Installed engines',
    state: 'planned', in: '/sheet',
    to: '/planned/engines',
    does: 'See the engines and Postdoc’s tools on this service',
    aliases: [],
    now: [],
    needs: ['A screen that reads /api/engines'],
  },
];

/** The planned surface at an address, or none. */
export const plannedAt = (path: string): Planned | undefined => HELD.find((p) => p.to === path);

/** The entry with the longest address that holds a path: the path itself, or an address it starts with and a slash. */
const holding = <T extends { to: string }>(entries: T[], path: string): T | undefined =>
  entries.filter((x) => path === x.to || path.startsWith(`${x.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];

/** The tool or view a path is in, by name. A view's name comes before its card's where the two share an address. */
export function placeNamed(path: string): string | null {
  return holding([{ label: 'Directory', to: DIRECTORY }, { label: 'Settings', to: '/settings' }, ...VIEWS, ...TOOLS], path)?.label ?? null;
}

/** A registry address as a link, inside the open project unless it belongs to none. */
export function linkTo(to: string, project: string | null): string {
  if (!project && to.startsWith('/sheet')) return `#${PROJECTS}`;
  if (to === '/sheet') return `#/p/${encodeURIComponent(project!)}`;
  return `#${project && to !== '/' && !outside(to) ? `/p/${encodeURIComponent(project)}` : ''}${to}`;
}

/** Pages with no row of their own, which belong to the All runs card. */
const LISTED = ['/proforma/runs', '/proforma/comparisons'].map((to) => ({ to, in: '/proforma/studies' }));

/** The card a path is under: the longest registry address that holds it, then the card that lists it. */
export function cardOf(path: string): Tool | undefined {
  const held = holding([...TOOLS, ...VIEWS, ...LISTED], path);
  if (!held) return undefined;
  const card = 'in' in held ? held.in : held.to;
  return TOOLS.find((t) => t.to === card);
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

  // ── Planned addresses that have their screens ───────────
  '/planned/what-changed': '/proforma/studies/recheck',
  '/planned/export-check': '/proforma/studies/check',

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
  // /proforma/reference, nor All runs' /proforma/studies, /proforma/runs and
  // /proforma/comparisons)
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
