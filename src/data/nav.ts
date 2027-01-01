// The surface registry: one entry for each card, view and planned surface, by the name a person reads. The Directory draws
// TOOLS as its cards, and Find lists TOOLS and VIEWS, each found by the other words in `aliases` too. `pnpm gen:surfaces`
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
  Map as MapIcon,
  MapPinned,
  Megaphone,
  NotebookText,
  Package,
  PackageCheck,
  Play,
  Ruler,
  ScrollText,
  Sheet as SheetIcon,
  Signature,
  Sparkles,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { outside } from '@/lib/project';

/** The Directory's headings, in their order. */
export const GROUPS = ['Model', 'Evidence', 'Bench', 'Exchange', 'People'] as const;

interface Surface {
  label: string;
  to: string;
  /** What a person does there, in one line. */
  does: string;
  /** Other words a person looks for it by. */
  aliases: string[];
  icon: LucideIcon;
  /** The part of the application it is reached from. */
  home: 'map' | 'directory' | 'flowsheet';
  kind: 'tool' | 'view' | 'lens' | 'path' | 'drawer' | 'panel' | 'layer';
  /** The Directory heading it stands under. */
  group?: (typeof GROUPS)[number];
}

/** A card of the Directory. */
export interface Tool extends Surface {
  state: 'working';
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
  /** What does part of its work today. */
  today: string;
  /** The list, page or tab it joins. */
  slot: string;
}

export const DIRECTORY = '/directory';
/** The list of projects: a tab of Intake, outside every project. */
export const PROJECTS = '/intake/projects';

/** The Directory's cards, by column and then from the top. A new tool adds one. */
export const TOOLS: Tool[] = [
  {
    label: 'Map',
    state: 'working', home: 'map', kind: 'tool', group: 'Model', column: 1,
    to: '/',
    does: 'Documented plants, their supply and markets',
    aliases: ['world', 'atlas', 'places', 'sites', 'earth', 'locations'],
    icon: MapIcon,
  },
  {
    label: 'Flowsheet',
    state: 'working', home: 'flowsheet', kind: 'tool', group: 'Model', column: 1,
    to: '/sheet',
    does: 'The plant of the open project',
    aliases: ['sheet', 'drawing', 'process flow diagram', 'pfd', 'home', 'start'],
    icon: SheetIcon,
  },
  {
    label: 'Intake',
    state: 'working', home: 'directory', kind: 'tool', group: 'Evidence', column: 2,
    to: '/intake/ingest',
    does: 'Add documents and flowsheet files',
    aliases: ['ingest', 'import', 'documents', 'fetch', 'queue', 'upload', 'pdf', 'add a paper'],
    icon: Inbox,
  },
  {
    label: 'BioRepo',
    state: 'working', home: 'directory', kind: 'tool', group: 'Evidence', column: 2,
    to: '/biorepo',
    does: 'Papers and computed results',
    aliases: ['library', 'corpus', 'papers', 'records', 'literature'],
    icon: LibraryIcon,
  },
  {
    label: 'Postdoc',
    state: 'working', home: 'directory', kind: 'tool', group: 'Evidence', column: 2,
    to: '/postdoc',
    does: 'Questions and their cited answers',
    aliases: ['ask', 'chat', 'agent', 'assistant', 'question', 'llm'],
    icon: Sparkles,
  },
  {
    label: 'Runbooks',
    state: 'working', home: 'directory', kind: 'tool', group: 'Bench', column: 2,
    to: '/runbooks',
    does: 'Lock predictions and compare the outcome',
    aliases: ['claims', 'predictions', 'experiment', 'bench'],
    icon: GitBranch,
  },
  {
    label: 'Proforma',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model', column: 3,
    to: '/proforma',
    does: 'Cost a plant and run library plants',
    aliases: ['simulate', 'simulation', 'economics', 'scenarios', 'run a plant', 'benchmark', 'reference plant', 'price', 'selling price', 'capital cost', 'operating cost', 'mesp', 'msp', 'capex', 'opex', 'techno-economic analysis', 'tea'],
    icon: LineChart,
  },
  {
    label: 'All runs',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model', column: 3,
    to: '/proforma/studies',
    does: 'Every run in the project, and the export',
    aliases: ['runs', 'studies', 'comparisons', 'export', 'history of runs'],
    icon: Play,
  },
  {
    label: 'fermOS',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model', column: 3,
    to: '/fermos',
    does: 'Fit and forecast a fermentation',
    aliases: ['fermenter', 'fermentation', 'bioreactor', 'reactor', 'kinetics', 'monod', 'kla', 'oxygen transfer', 'transport', 'fed-batch', 'feeding', 'scale-up', 'control', 'titre'],
    icon: FlaskConical,
  },
  {
    label: 'geneOS',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model', column: 4,
    to: '/geneos',
    does: 'Strains and their maximum yields',
    aliases: ['organisms', 'strains', 'hosts', 'chassis', 'sequence', 'enzyme', 'genes', 'construct', 'pathway', 'metabolic', 'genome-scale', 'gem', 'fba', 'strain design', 'knockout', 'microbe'],
    icon: Dna,
  },
  {
    label: 'pureOS',
    state: 'working', home: 'directory', kind: 'tool', group: 'Model', column: 4,
    to: '/pureos',
    does: 'Build a downstream train and run it',
    aliases: ['downstream', 'purification', 'harvest', 'lysis', 'capture', 'chromatography', 'polish', 'unit operations', 'process train', 'train', 'recovery', 'step recovery', 'storage', 'separation'],
    icon: Filter,
  },
  {
    label: 'Guild',
    state: 'working', home: 'directory', kind: 'tool', group: 'Evidence', column: 4,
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
    state: 'working', home: 'map', kind: 'view', in: '/',
    to: '/good',
    does: 'Producers, exporters and importers of each good',
    aliases: ['trade', 'commodity', 'exporters', 'importers'],
    icon: Package,
  },
  {
    label: 'Extracted values',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence', in: '/intake/ingest',
    to: '/intake',
    does: 'Values found in the documents, with their quotes',
    aliases: ['extract', 'extraction', 'records', 'units', 'unit system', 'record fields', 'ontology'],
    icon: Inbox,
  },
  {
    label: 'Extraction scores',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence', in: '/intake/ingest',
    to: '/biorepo/witness',
    does: 'Precision and recall against the reference set',
    aliases: ['witness', 'validation', 'gold set', 'reference set', 'metrics'],
    icon: Inbox,
  },
  {
    label: 'Flowsheet files',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence', in: '/intake/ingest',
    to: '/flowsheets',
    does: 'Import a flowsheet file, or open one saved here',
    aliases: ['sff', 'flowsheets', 'import a flowsheet'],
    icon: Inbox,
  },
  {
    label: 'Projects',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence', in: '/intake/ingest',
    to: PROJECTS,
    does: 'Open or create a project',
    aliases: ['home', 'start', 'all projects', 'new project'],
    icon: Inbox,
  },
  {
    label: 'Search the papers',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence', in: '/biorepo',
    to: '/biorepo/search',
    does: 'Full-text search of the documents',
    aliases: ['search', 'passages', 'full text search', 'find in papers'],
    icon: LibraryIcon,
  },
  {
    label: 'Computed results',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence', in: '/biorepo',
    to: '/biorepo/artifacts',
    does: 'Results saved by the tools, with their inputs',
    aliases: ['artifacts', 'computed', 'basis', 'replay'],
    icon: LibraryIcon,
  },
  {
    label: 'Protocols',
    state: 'working', home: 'directory', kind: 'view', group: 'Bench', in: '/runbooks',
    to: '/runbooks/protocols',
    does: 'Write a bench protocol, keep its versions and run it',
    aliases: ['method', 'procedure', 'sop'],
    icon: GitBranch,
  },
  {
    label: 'Depositions',
    state: 'working', home: 'directory', kind: 'view', group: 'Bench', in: '/runbooks',
    to: '/runbooks/depositions',
    does: 'Bench measurements and observations',
    aliases: ['deposition', 'bench', 'readings'],
    icon: GitBranch,
  },
  {
    label: 'Prediction ledger',
    state: 'working', home: 'directory', kind: 'view', group: 'Bench', in: '/runbooks',
    to: '/runbooks/ledger',
    does: 'Predictions compared with measurements',
    aliases: ['ledger', 'predictions', 'hit rate', 'scorecard'],
    icon: GitBranch,
  },
  {
    label: 'Forecast',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/fermos',
    to: '/fermos/forecast',
    does: 'Predicted range for the next run, from a fitted run',
    aliases: ['kinetic fit', 'growth rate', 'mu max', 'luedeking piret', 'logistic', 'time series'],
    icon: FlaskConical,
  },
  {
    label: 'Simulate',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/fermos',
    to: '/fermos/simulate',
    does: 'Simulate a fermentation from a kinetic model',
    aliases: ['simulation', 'simulate a run', 'model family', 'monod', 'batch culture', 'fed-batch', 'fed batch', 'chemostat', 'time course'],
    icon: FlaskConical,
  },
  {
    label: 'Vessel',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/fermos',
    to: '/fermos/vessel',
    does: 'Size a fermenter for a simulation with BioSTEAM',
    aliases: ['vessel design', 'kla', 'aeration', 'oxygen balance', 'fermenter size'],
    icon: FlaskConical,
  },
  {
    label: 'Broth properties',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/fermos',
    to: '/fermos/broth',
    does: 'Density, heat capacity and viscosity of a broth',
    aliases: ['thermosteam', 'thermodynamic properties', 'density', 'viscosity', 'heat capacity', 'bubble point', 'dew point'],
    icon: FlaskConical,
  },
  {
    label: 'Strains',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/geneos',
    to: '/geneos/hosts',
    does: 'What is recorded of each strain',
    aliases: ['organisms', 'hosts', 'chassis'],
    icon: Dna,
  },
  {
    label: 'Maximum yield',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/geneos',
    to: '/geneos/model',
    does: 'The yield a metabolic model allows, with the reported yields',
    aliases: ['model', 'pathway', 'ceiling', 'yield ceiling', 'flux balance', 'fba', 'genome-scale model', 'cobra', 'frontier', 'sugar mix'],
    icon: Dna,
  },
  {
    label: 'Edit strains',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/geneos',
    to: '/catalogues',
    does: 'Add or change a strain and its other names',
    aliases: ['catalogue', 'catalogues', 'add a strain', 'strain catalogue', 'aliases', 'other names'],
    icon: Dna,
  },
  {
    label: 'Edit products',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/geneos',
    to: '/catalogues/products',
    does: 'Add or change a product, its class and its sequence',
    aliases: ['add a product', 'product catalogue', 'product class', 'secreted', 'intracellular', 'sequence'],
    icon: Dna,
  },
  {
    label: 'New train',
    state: 'working', home: 'directory', kind: 'view', group: 'Model', in: '/pureos',
    to: '/pureos/build/new',
    does: 'Build a downstream train and run it in BioSTEAM',
    aliases: ['builder', 'build a train', 'train builder', 'unit catalogue', 'purity', 'downstream train'],
    icon: Filter,
  },
  {
    label: 'Review queue',
    state: 'working', home: 'directory', kind: 'view', group: 'Evidence', in: '/guild',
    to: '/guild',
    does: 'Check an extracted value against its source',
    aliases: ['review', 'triage', 'unverified'],
    icon: BadgeCheck,
  },
  {
    label: 'Skills matrix',
    state: 'working', home: 'directory', kind: 'view', group: 'People', in: '/guild',
    to: '/guild/matrix',
    does: 'See who can run a protocol',
    aliases: ['matrix', 'competence', 'training matrix'],
    icon: Users,
  },
  {
    label: 'Lessons',
    state: 'working', home: 'directory', kind: 'view', group: 'People', in: '/guild',
    to: '/primer',
    does: 'Read a lesson, follow a path and practise',
    aliases: ['primer', 'learn', 'training', 'practice', 'my path'],
    icon: GraduationCap,
  },
  {
    label: 'Edit skills',
    state: 'working', home: 'directory', kind: 'view', group: 'People', in: '/guild',
    to: '/catalogues/skills',
    does: 'Add a skill and set its policy',
    aliases: ['skill catalogue'],
    icon: Users,
  },
  {
    label: 'Edit lessons',
    state: 'working', home: 'directory', kind: 'view', group: 'People', in: '/guild',
    to: '/catalogues/lessons',
    does: 'Add a lesson and its questions',
    aliases: ['lesson catalogue'],
    icon: GraduationCap,
  },
];

/** The planned surfaces. One that starts working moves to TOOLS or VIEWS. */
export const HELD: Planned[] = [
  {
    label: 'More sites and industries',
    state: 'planned', home: 'map', kind: 'layer', in: '/',
    to: '/planned/more-sites',
    does: 'Study another documented plant or product',
    aliases: ['new site', 'add a plant', 'industries'],
    now: ['/good'],
    needs: ['Sources under the licences the map accepts'],
    today: 'The map lists its documented sites, and Goods lists their products.',
    slot: 'Sites and Goods',
    icon: MapPinned,
  },
  {
    label: 'Checks on a figure',
    state: 'planned', home: 'map', kind: 'panel', in: '/',
    to: '/planned/figure-checks',
    does: 'See who checked a figure’s arithmetic, assumptions and outcome',
    aliases: ['verify a figure', 'reviewed figure'],
    now: [],
    needs: ['Accounts'],
    today: 'Every figure opens to its source or its arithmetic.',
    slot: 'Figure card',
    icon: BadgeCheck,
  },
  {
    label: 'Map figure as an assumption',
    state: 'planned', home: 'map', kind: 'panel', in: '/',
    to: '/planned/figure-to-scenario',
    does: 'Copy a figure from the map into a scenario as your own assumption',
    aliases: ['use a figure', 'copy a figure'],
    now: [],
    needs: ['A decision to let a map figure enter a scenario'],
    today: 'No run reads a map figure (ADR-024).',
    slot: 'Figure card',
    icon: Copy,
  },
  {
    label: 'Regional capability',
    state: 'planned', home: 'map', kind: 'layer', in: '/',
    to: '/planned/regional-capability',
    does: 'Find suppliers, repair, water connections and shared utilities near a site',
    aliases: ['suppliers', 'infrastructure', 'water connection'],
    now: [],
    needs: ['Public datasets, each total tied to its source'],
    today: 'The Layers menu shows the map’s present layers.',
    slot: 'Layers',
    icon: Factory,
  },
  {
    label: 'Site layout in three dimensions',
    state: 'planned', home: 'map', kind: 'lens', in: '/',
    to: '/planned/site-layout',
    does: 'See how a plant’s equipment stands on its site',
    aliases: ['plot plan', '3d', 'layout'],
    now: [],
    needs: ['Geometry records for the equipment'],
    today: 'The Layout lens of a library model arranges its equipment on a plan.',
    slot: 'Layout lens of a site’s model',
    icon: Box,
  },
  {
    label: 'Revision history',
    state: 'planned', home: 'flowsheet', kind: 'lens', in: '/sheet',
    to: '/planned/revision-history',
    does: 'See the revisions of a run and what changed between them',
    aliases: ['versions', 'history'],
    now: [],
    needs: ['Revision ids on a study'],
    today: 'The Runs drawer lists the project’s runs, and Compare shows the differences between two.',
    slot: 'Lens',
    icon: History,
  },
  {
    label: 'Permits and operating history',
    state: 'planned', home: 'flowsheet', kind: 'panel', in: '/sheet',
    to: '/planned/operating-history',
    does: 'Read a unit’s permits, maintenance and failures',
    aliases: ['permit', 'maintenance', 'downtime', 'compliance'],
    now: [],
    needs: ['Record types for permits, maintenance and failures'],
    today: 'Site data records hold a project’s location, each marked verified or assumed.',
    slot: 'Side panel',
    icon: ClipboardList,
  },
  {
    label: 'Physical fit',
    state: 'planned', home: 'flowsheet', kind: 'path', in: '/sheet',
    to: '/planned/physical-fit',
    does: 'Check that equipment fits its space and can be reached',
    aliases: ['clearance', 'access', 'plot space'],
    now: [],
    needs: ['Geometry stored apart from the drawing', 'a fit check in the service'],
    today: 'A closer view draws a vessel to scale where the record gives its dimensions.',
    slot: 'Construction path',
    icon: Ruler,
  },
  {
    label: 'Place and connect units',
    state: 'planned', home: 'flowsheet', kind: 'tool', in: '/sheet',
    to: '/planned/connect-units',
    does: 'Add a unit to a flowsheet and connect its streams',
    aliases: ['add a unit', 'connect', 'flowsheet builder'],
    now: ['/pureos/build/new', '/flowsheets'],
    needs: ['A flowsheet builder in the service'],
    today: 'The inputs of a library plant can be changed. An imported file is read only.',
    slot: 'Canvas tools',
    icon: Workflow,
  },
  {
    label: 'Scenario changes from Postdoc',
    state: 'planned', home: 'flowsheet', kind: 'panel', in: '/sheet',
    to: '/planned/scenario-changes',
    does: 'Review a change Postdoc proposes to a Proforma scenario',
    aliases: ['propose a change', 'suggestions'],
    now: ['/postdoc'],
    needs: ['A field for the proposal in the service'],
    today: 'Postdoc can propose changes to a run’s draft on the flowsheet.',
    slot: 'Postdoc tab',
    icon: Sparkles,
  },
  {
    label: 'Findings',
    state: 'planned', home: 'directory', kind: 'tool', group: 'Evidence', in: '/biorepo',
    to: '/planned/findings',
    does: 'Publish a conclusion, its corrections and where to challenge it',
    aliases: ['publish', 'conclusion', 'corrections'],
    now: [],
    needs: ['Accounts', 'permission to publish'],
    today: 'No screen does this.',
    slot: 'Tool',
    icon: Megaphone,
  },
  {
    label: 'Model evaluation',
    state: 'planned', home: 'directory', kind: 'view', group: 'Evidence', in: '/postdoc',
    to: '/planned/evaluation',
    does: 'Compare the language models Postdoc uses, with their scores and spending',
    aliases: ['eval', 'language models', 'spending'],
    now: [],
    needs: ['A finished comparison of the models'],
    today: '“pnpm eval” scores the models, and the service holds a daily budget.',
    slot: 'View of Postdoc',
    icon: Gauge,
  },
  {
    label: 'Uncertainty',
    state: 'planned', home: 'flowsheet', kind: 'lens', in: '/proforma',
    to: '/planned/uncertainty',
    does: 'See the range of each result and the inputs that widen it',
    aliases: ['monte carlo', 'confidence interval', 'error bars'],
    now: [],
    needs: ['A method for uncertainty'],
    today: 'Every number has an origin (ADR-006).',
    slot: 'Lens',
    icon: ChartSpline,
  },
  {
    label: 'Studies',
    state: 'planned', home: 'directory', kind: 'tool', group: 'Model', in: '/proforma/studies',
    to: '/planned/studies',
    does: 'Keep a question, its alternatives and the decision with the runs that support them',
    aliases: ['study', 'decision', 'alternatives'],
    now: [],
    needs: ['Question, decision and revision fields on the study record'],
    today: 'All runs lists every run and comparison. “Export all runs” writes study.json, study.md and the SFF files.',
    slot: 'Successor to All runs',
    icon: NotebookText,
  },
  {
    label: 'Signed review',
    state: 'planned', home: 'directory', kind: 'tool', group: 'Evidence', in: '/guild',
    to: '/planned/signed-review',
    does: 'State the scope of a review, sign a version, record a dissent and appeal',
    aliases: ['signature', 'sign', 'dissent', 'appeal'],
    now: ['/guild'],
    needs: ['Accounts', 'decisions on who may review and how an appeal is heard'],
    today: 'The review queue records who accepted or rejected each value.',
    slot: 'Grows from Review queue',
    icon: Signature,
  },
  {
    label: 'Accounts and permissions',
    state: 'planned', home: 'directory', kind: 'panel', group: 'People', in: '/guild',
    to: '/planned/accounts',
    does: 'Sign in, and set who may read or change a project',
    aliases: ['sign in', 'login', 'password', 'permissions'],
    now: ['/settings/corpus'],
    needs: ['A decision on access'],
    today: 'The application asks for a name at the first save. Each request names one project.',
    slot: 'Section of Settings',
    icon: KeyRound,
  },
  {
    label: 'What changed',
    state: 'planned', home: 'directory', kind: 'view', group: 'Model', in: '/proforma/studies',
    to: '/planned/what-changed',
    does: 'See which runs and decisions a corrected record affects',
    aliases: [],
    now: [],
    needs: ['An index from records to runs to decisions'],
    today: 'Influence on the flowsheet compares two solved runs and says whether one value affects another.',
    slot: 'View of Studies',
    icon: GitCompareArrows,
  },
  {
    label: 'Check an exported study',
    state: 'planned', home: 'directory', kind: 'view', group: 'Model', in: '/proforma/studies',
    to: '/planned/export-check',
    does: 'Open an exported study on another computer and check it is complete',
    aliases: [],
    now: [],
    needs: ['An importer for the export'],
    today: 'The export opens with Python’s standard library alone.',
    slot: 'View of Studies',
    icon: PackageCheck,
  },
  {
    label: 'Break-even price',
    state: 'planned', home: 'flowsheet', kind: 'lens', in: '/proforma',
    to: '/planned/break-even',
    does: 'Find the input value that meets a target price',
    aliases: [],
    now: [],
    needs: ['A solve that runs from a price back to its inputs'],
    today: 'The Cost lens shows equipment cost. A scenario draws a cost waterfall and a tornado figure.',
    slot: 'Cost lens, and a view of Proforma',
    icon: Coins,
  },
  {
    label: 'Standards',
    state: 'planned', home: 'directory', kind: 'tool', group: 'Exchange', in: '/sheet',
    to: '/planned/standards',
    does: 'Read the file format and the engine contract, and test an engine against them',
    aliases: [],
    now: [],
    needs: ['Published test files'],
    today: 'docs/api holds the specifications. One command runs the eight conformance checks on an engine.',
    slot: 'Tool',
    icon: ScrollText,
  },
  {
    label: 'Installed engines',
    state: 'planned', home: 'directory', kind: 'view', group: 'Exchange', in: '/sheet',
    to: '/planned/engines',
    does: 'See the engines and Postdoc’s tools on this service',
    aliases: [],
    now: [],
    needs: ['A screen that reads /api/engines'],
    today: 'The service answers /api/engines with each engine and its last conformance result. docs/TOOLS.md lists the tools.',
    slot: 'View of Standards',
    icon: Cpu,
  },
];

/** The planned surface at an address, or none. */
export const plannedAt = (path: string): Planned | undefined => HELD.find((p) => p.to === path);

/** What the tooltip on a planned lens, view or tab says. */
export const plannedWords = (p: Planned): string => `Planned. Needs ${p.needs[0][0].toLowerCase()}${p.needs[0].slice(1)}.`;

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

/** Pages with no row of their own, which All runs lists. */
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
