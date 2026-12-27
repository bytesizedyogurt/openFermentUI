// Single store (OF-DES-001 §13.3). All mutations flow through actions so
// provenance-affecting changes fan out to derived views in one place.
// The scientific records live on the service, in the open project
// (lib/projectState.ts and the service's own stores); what this browser keeps
// is its preferences and the writes the service has not yet acknowledged
// (src/lib/durable.ts), and localStorage holds the last-open project alone.
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import {
  CataloguesDown,
  listLessons,
  listProducts,
  listSkills,
  listStrains,
  type Lesson,
  type Product,
  type Skill,
  type Strain,
} from '@/lib/catalogues';
import type { CheckNote, CheckResult, Checks } from '@/lib/checks';
import type { Guild, GuildEvidence, GuildPerson, GuildPolicy, GuildWithdrawal } from '@/lib/guild';
import type { Practice, PracticeScenario, PracticeSession } from '@/lib/practice';
import { ProtocolsDown, ProtocolsRefused, keepVersion, listProtocols, makeProtocol as makeProtocolOnService, protocolOf, type Protocol, type ProtocolVersion } from '@/lib/protocols';
import type { FermosFitResponse } from '@/lib/fermos';
import type { Override } from '@/lib/params';
import type { LiveConversation, LiveTurn, RunbookDraft, TraceStep } from '@/lib/postdoc';
import type { Scenario } from '@/lib/proforma';
import type { KeptTrain, TrainFromRun, TrainProposal, TrainRun, TrainSpec } from '@/lib/pureos';
import type { ExtractionRecord, Overlay, OverlayPaper, Paper, RecordStatus, ReviewDecision, RunOutput } from '@/lib/review';
import {
  measuresOf,
  outputsOf,
  predictionsOf,
  stagesOf,
  type Deposition,
  type MeasuredEvidence,
  type Provenance,
  type Runbook,
  type SeriesRole,
} from '@/lib/studies';
import { toSI } from '@/engine/units';
import { runbookLockHash } from '@/engine/lock';
import { computeDeltas } from '@/engine/reconcile';
import { parseReadingsCsv, placeRow } from '@/engine/series';
import { correctionOf } from '@/engine/readings';
import {
  type DurableReviewDecision,
  EMPTY_SNAPSHOT,
  clearDurable,
  durableAvailable,
  flushDurable,
  decisionKey,
  decisionsIn,
  holdDecision,
  keptCalm,
  lastProject,
  loadDurable,
  owedGuild,
  rememberProject,
  saveDurable,
  settleDurable,
  type DurableSnapshot,
  type ScenarioAssumption,
  type TrainMade,
} from '@/lib/durable';
import { DecisionRefused, IntakeDown, extractPaper, loadOverlay, postDecision } from '@/lib/intake';
import { blocks, recordOf, unsignedRefusal, writeRefusal, type ReviewAction } from '@/lib/review';
import { isFieldId } from '@/data/ontology';
import { call } from '@/lib/http';
import { watchEvents, type ServiceEvent } from '@/lib/events';
import { addressedProject, openProjectId, projectAddress, projectSettled, setOpenProjectId, type Project } from '@/lib/project';
import {
  EMPTY_STATE,
  applyEntries,
  changes,
  conversationsHeld,
  enqueue,
  flush,
  loadProjectState,
  rowKey,
  sameOverrides,
  type OutboxEntry,
  type Pin,
  type ProjectRows,
  type ProjectState,
} from '@/lib/projectState';
import type { ContextRecord } from '@/lib/contexts';
import {
  EMPTY_GUILD,
  GuildRefused,
  loadGuild,
  newEvidenceId,
  personIdFor,
  postEvidence,
  postPerson,
  postWithdrawal,
  postPolicy,
} from '@/lib/guild';
import { loadPractice as loadPracticeFromService } from '@/lib/practice';
import { CheckRefused, loadChecks as loadChecksFromService, postBrief, postDismiss, postPropose, postRecord, postRequest, postSchedule, whyNot } from '@/lib/checks';
import { competenceOf, localToday, mayCosign, statusOf } from '@/engine/competence';

export type Theme = 'bench' | 'night';
export type Density = 'comfortable' | 'dense';
export type UnitMode = 'published' | 'si';

interface Toast {
  id: string;
  text: string;
  kind: 'info' | 'success' | 'warn' | 'error';
  href?: string;
  hrefLabel?: string;
}

/**
 * A line of this page's recent activity, as Home lists it, newest first (`logActivity`): when it happened, the icon
 * it draws with, its words, the page it links to, and the provenance its tick shows.
 */
interface ActivityEvent {
  at: string;
  icon: string;
  text: string;
  href?: string;
  provenance: Provenance;
}

interface JobStage {
  label: string;
  ms: number;
}

export interface Job {
  id: string;
  title: string;
  /**
   * 'runbook' is a Job that fronts a Runbook: the tray shows the progress bar
   * while the record it belongs to lives in its own slice (OF-BLD-005 §7).
   * The two cooperate and stay apart.
   */
  kind: 'ingest' | 'extraction' | 'simulation' | 'run' | 'runbook';
  stages: JobStage[];
  stageIndex: number;
  stageProgress: number; // 0-1 within current stage
  status: 'running' | 'done' | 'failed';
  failReason?: string;
  href?: string;
  /** What the job is on, by its id (the document an extraction reads), so a page finds it; `title` names it in words. */
  subject?: string;
  /** The engine a simulation runs on, as the service's event stream names it (`job.*`), so the tray names its component. */
  engine?: string;
  startedAt: number;
}

const wordOf = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * The jobs after one event of the project's stream (lib/events.ts; core/openferment_core/engine/runs.py `_job`).
 * The service says every engine run queued and running as it starts, whichever door asked for it (Proforma, Studies,
 * pureOS, Postdoc or the API), and the run enters the jobs as a running simulation, by its run id, named by the
 * scenario that asked for it where the page holds that scenario; its `job.done` ends it done, with the run's page to
 * view, and its `job.failed` ends it failed in the service's words. A run asked again after it ended enters again.
 * Any other event, and the end of a run the page never saw start, leaves the jobs as they are.
 */
export function jobsAfterEvent(jobs: Job[], e: ServiceEvent, scenarios: readonly Pick<Scenario, 'id' | 'name'>[] = []): Job[] {
  const d = e.data;
  const runId = wordOf(d.id);
  if (!e.type.startsWith('job.') || !runId) return jobs;
  const id = `run-${runId}`;
  const held = jobs.find((j) => j.id === id);
  if (e.type === 'job.queued' || e.type === 'job.running') {
    if (held?.status === 'running') return jobs;
    const thing = wordOf(d.plant) ?? runId;
    const configuration = wordOf(d.configuration);
    const scenario = wordOf(scenarios.find((sc) => sc.id === d.scenarioId)?.name);
    const job: Job = {
      id,
      title: `Engine run · ${scenario ?? (configuration ? `${thing} (${configuration})` : thing)}`,
      kind: 'simulation',
      engine: wordOf(d.engine) ?? undefined,
      stages: [{ label: 'Simulate', ms: 0 }],
      stageIndex: 0,
      stageProgress: 0,
      status: 'running',
      href: `#/proforma/runs/${encodeURIComponent(runId)}`,
      subject: runId,
      startedAt: Date.parse(e.at) || Date.now(),
    };
    return [...jobs.filter((j) => j.id !== id), job];
  }
  if (held?.status !== 'running') return jobs;
  if (e.type === 'job.done')
    return jobs.map((j) => (j.id === id ? { ...j, stageIndex: j.stages.length, stageProgress: 1, status: 'done' } : j));
  const words = wordOf(d.words);
  const reason =
    d.status === 'refused'
      ? `The engine refused the values${words ? `: ${words}` : '.'}`
      : (words ?? 'The service says the run failed, and names no reason.');
  return jobs.map((j) => (j.id === id ? { ...j, status: 'failed', failReason: reason } : j));
}

/** Something that went other than the protocol says, written at the step it happened at. */
export interface Deviation {
  at: string;
  stepId: string;
  text: string;
}

/**
 * A run of a protocol at the bench, this page's own (alpha 2.2 E.12): the
 * transient half of a deposition, its current step, live timers and checks.
 */
export interface RunState {
  id: string;
  protocolId: string;
  version: string;
  scale: number; // multiplier vs baseBatch
  startedAt: number; // epoch ms
  currentStep: number;
  completed: Record<string, number>; // stepId -> epoch ms completed
  skipped: Record<string, string>; // stepId -> reason
  checks: Record<string, boolean[]>; // stepId -> multiCheck states
  deviations: Deviation[];
  timers: TimerState[];
  finishedAt?: number;
  /**
   * The durable Deposition this session is writing into, when there is one
   * (OF-BLD-006 §4.2).
   *
   * A RunState is the transient half — current step, live timers, scroll
   * position — and it legitimately dies with the tab. The Deposition is the
   * record, and it does not. Keeping the link here keeps the durable object
   * free of a reference to something that will not survive alongside it.
   */
  depositionId?: string;
  /**
   * Who is performing the steps, from Guild's ledger (OF-BLD-013 §2). Starts
   * as whoever is signing in Guild; a handover changes it. Null when the
   * ledger has nobody on it, and then no step is gated.
   */
  operatorId?: string | null;
  /** Who stood beside the operator, per step, for a step that needed a cosigner. */
  cosigned?: Record<string, string>;
  /** Steps whose completion has already written to Guild's ledger, so a redo does not count twice. */
  guildRecorded?: Record<string, true>;
}

/** A countdown a step's timer started, as the bench shows it. */
interface TimerState {
  id: string;
  stepId: string;
  label: string;
  totalSec: number;
  remainingSec: number;
  running: boolean;
  startedAt?: number;
}

interface UndoFrame {
  records: ExtractionRecord[];
  /** The records this action changed. Undo restores these and only these (§7.3). */
  recordIds: string[];
  queueIndex: number;
  label: string;
}

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${++seq}`;

/** An id that stays unique across reloads: the time, and a counter for ties. */
export const timeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++seq}`;

/** Deterministic clock-free timestamp label for audit entries: now, or the moment a decision names. */
function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * The decision a record's current state amounts to (OF-BLD-012 §7.3): the
 * Durable tier's six fields, the record id, an ISO stamp the service can
 * order against a snapshot's savedAt, and — when a promotion re-anchored the
 * record — the span it now stands on.
 */
function decisionOf(
  r: ExtractionRecord,
  span: { quote: string; sectionId: string } | null,
  at: string,
  signer?: string,
): ReviewDecision {
  return {
    status: r.status,
    provenance: r.provenance,
    gold: r.gold,
    corrected: r.corrected,
    rejectReason: r.rejectReason,
    // A decision made now is signed by the current name, an undo by whoever
    // undid it. One the browser held is signed by the reviewer who made it
    // (`signer`, from `syncDecisions`), never by whoever set a name since.
    reviewer: signer ?? reviewerName() ?? r.reviewer ?? '',
    recordId: r.id,
    at,
    ...(span ? { quote: span.quote, sectionId: span.sectionId } : {}),
  };
}

/**
 * Whether a held decision decides nothing: 'unverified' with nothing typed
 * and nothing rejected, which is what an undo keeps (biorepo._is_withdrawal).
 */
function withdraws(d: DurableReviewDecision): boolean {
  return d.status === 'unverified' && !d.gold && !d.corrected && !d.rejectReason && d.provenance !== 'gold';
}

/** Whether this page has said that it holds unsigned decisions it will not send. */
let unsignedSaid = false;

/**
 * The span a decision re-anchored the record to (§7.3), when one did: the
 * record's quote and section differ from the `original` stamped as it entered
 * the store. Null for a record on its own quote, which is every candidate
 * nobody re-anchored. What the Durable tier persists and what a synced
 * decision posts, so the decision reaches the service with the sentence it
 * stands on.
 */
function reanchoredSpan(r: ExtractionRecord): { quote: string; sectionId: string } | null {
  const was = r.original;
  if (!was || (r.quote === was.quote && r.sectionId === was.sectionId)) return null;
  return { quote: r.quote, sectionId: r.sectionId };
}

/**
 * What a record was extracted as, stamped once as it ENTERS the store
 * (OF-BLD-012.1 F7) and never touched by a decision, so "has this been
 * re-anchored?" and "what did the paper say before the correction?" are read
 * from the record itself.
 */
function stampOriginal(r: ExtractionRecord): ExtractionRecord {
  return r.original
    ? r
    : { ...r, original: { value: r.value, unit: r.unit, si: r.si, quote: r.quote, sectionId: r.sectionId } };
}

/**
 * Who is deciding (OF-BLD-012.1 F2), or null when nobody has said. The one
 * place the name is read: `biorepo.write` refuses a decision signed by a
 * placeholder, and a corpus whose decisions are all signed the same
 * non-name is a corpus nobody can be asked about.
 */
export function reviewerName(): string | null {
  return useStore.getState().reviewer.trim() || null;
}

/**
 * What an audit line is signed with. A decision made before a name is set is
 * still a real decision in this browser — it simply cannot be posted, because
 * `writeRefusal` blocks it — so the trail says where it was made rather than
 * inventing a person.
 */
function decidedBy(): string {
  return reviewerName() ?? 'this browser';
}

/** The review action a record's current state amounts to, for the refusal predicate. */
function actionOf(r: ExtractionRecord): ReviewAction {
  if (r.gold) return 'gold';
  if (r.status === 'verified') return 'accept';
  return 'reject';
}

/**
 * A decision applied to a record — the service's or the Durable tier's. The
 * six review fields, the span a promotion re-anchored to, and the corrected
 * value AS the value: a record whose correction is shown beside a stale
 * number is two records.
 */
function applyDecision(r: ExtractionRecord, d: DurableReviewDecision | ReviewDecision): ExtractionRecord {
  const next: ExtractionRecord = {
    ...r,
    status: d.status,
    provenance: d.provenance,
    gold: d.gold,
    corrected: d.corrected,
    rejectReason: d.rejectReason ?? null,
    reviewer: d.reviewer,
  };
  if ('quote' in d && d.quote) next.quote = d.quote;
  if ('sectionId' in d && d.sectionId) next.sectionId = d.sectionId;
  if (d.corrected && typeof d.corrected.value === 'number') {
    next.value = d.corrected.value;
    next.unit = d.corrected.unit;
    next.si = toSI(d.corrected.value, d.corrected.unit);
  } else if (r.corrected && r.original) {
    // A newer decision with no correction withdraws the one this record
    // carried: the PUBLISHED number comes back as the value, not the edit —
    // and the published SENTENCE with it, unless the decision brought its
    // own. A promotion carried the extractor's span together with the
    // paper's number; putting the number back beside the carried sentence
    // leaves a record whose quote no longer states its value.
    next.corrected = undefined;
    next.value = r.original.value;
    next.unit = r.original.unit;
    if (typeof r.original.value === 'number') next.si = toSI(r.original.value, r.original.unit);
    if (!('quote' in d && d.quote)) {
      next.quote = r.original.quote;
      next.sectionId = r.original.sectionId;
    }
  }
  // The lines the decision adds to the record's trail (§7.3). A record that already stands as the decision says
  // gains none, so a decision applied again on every load adds nothing, and a reload rebuilds the trail from it.
  const lines = auditOf(r, d);
  if (lines.length) next.audit = [...r.audit, ...lines];
  return next;
}

type AuditEntry = ExtractionRecord['audit'][number];
type Measured = { value: number | string; unit: string } | null | undefined;

/** Two quantities of a decision read alike by their value and unit; a field the service adds, and a null, aside. */
function sameQuantity(a: Measured, b: Measured): boolean {
  return (a?.value ?? null) === (b?.value ?? null) && (a?.unit ?? null) === (b?.unit ?? null);
}

/**
 * The trail a decision from the service or the Durable tier amounts to on a
 * record, signed by its reviewer at its own time: the correction it makes or
 * withdraws, from the value the record carried, and the status it gives. What
 * the record already stands at adds no line.
 */
function auditOf(r: ExtractionRecord, d: DurableReviewDecision | ReviewDecision): AuditEntry[] {
  const when = d.at ? new Date(d.at) : null;
  const at = when && Number.isFinite(when.getTime()) ? stamp(when) : '—';
  const who = d.reviewer?.trim() || 'this browser';
  const lines: AuditEntry[] = [];
  if (d.corrected && !sameQuantity(d.corrected, r.corrected)) {
    lines.push({ at, who, action: 'edited value', from: `${r.value} ${r.unit}`, to: `${d.corrected.value} ${d.corrected.unit}` });
  } else if (!d.corrected && r.corrected && r.original) {
    lines.push({ at, who, action: 'withdrew the correction', from: `${r.value} ${r.unit}`, to: `${r.original.value} ${r.original.unit}` });
  }
  const moved = d.status !== r.status || !sameQuantity(d.gold, r.gold) || (d.rejectReason ?? null) !== (r.rejectReason ?? null);
  if (moved) {
    const action =
      d.status === 'rejected'
        ? `rejected — ${d.rejectReason ?? 'unspecified'}`
        : d.gold
          ? 'flagged for gold set'
          : d.status === 'verified'
            ? 'verified'
            : 'returned to undecided';
    lines.push({ at, who, action });
  }
  return lines;
}

function sameDecision(a: ExtractionRecord, b: ExtractionRecord): boolean {
  return (
    a.status === b.status &&
    a.rejectReason === b.rejectReason &&
    JSON.stringify(a.gold ?? null) === JSON.stringify(b.gold ?? null) &&
    JSON.stringify(a.corrected ?? null) === JSON.stringify(b.corrected ?? null)
  );
}

interface OFState {
  // ── the project's data, from the service (session-mutable) ───────────
  papers: Paper[];
  records: ExtractionRecord[];
  runOutputs: RunOutput[];
  /**
   * The open project's strains, as its strain catalogue keeps them (lib/catalogues.ts, alpha 2.2 E.9): geneOS's
   * hosts, the strains a record, a protocol, a runbook or a simulation names, and pureOS's hosts.
   */
  strains: Strain[];
  /** The open project's products, as its product catalogue keeps them (alpha 2.2 E.9). */
  products: Product[];
  /**
   * Synthesised runbooks. Kept separate from `jobs` on purpose: a Job is a
   * progress bar the tray owns and discards, a Runbook is a record with
   * content. A running runbook borrows the tray for its progress affordance.
   */
  runbooks: Runbook[];
  /**
   * The open project's depositions (OF-BLD-006 §4.6; lib/projectState.ts).
   * A deposition is a record, not a session: a fermentation at hour 14
   * cannot be lost to a page reload, so a change the service has not yet
   * acknowledged waits in the outbox.
   */
  depositions: Deposition[];
  /**
   * Who deposited each deposition, by id: its row's maker on the service,
   * the person a measurement resting on one of its readings names
   * (`GET /api/state`'s `depositedBy`). A deposition the service has not
   * yet acknowledged has none here.
   */
  depositedBy: Record<string, string>;
  /**
   * First-party measurements released by reconciliation. Durable, and
   * deliberately a separate list from `records`: these are evidence about a
   * run, not extractions from a paper (OF-BLD-006 §5).
   */
  measuredEvidence: MeasuredEvidence[];
  /**
   * The open project's protocols, each whole with every version kept of it
   * (ADR-017; lib/protocols.ts), read from the service as the page opens and
   * after each version a person keeps.
   */
  protocols: Protocol[];
  scenarios: Scenario[];
  /** The project's lessons, as its lesson catalogue keeps them, each with its body (ADR-018); none ship with the app. */
  lessons: Lesson[];
  /** The project's skills, as its skill catalogue keeps them; none ship with the app. */
  skills: Skill[];
  activity: ActivityEvent[];
  /**
   * Postdoc's Live conversations, newest first. Durable: a question asked
   * here is still on the page after a citation is followed and after a
   * reload, and a follow-up reads the turns before it.
   */
  liveConversations: LiveConversation[];
  /** What people pinned on the project's flowsheet sheets and the views they saved, oldest first (lib/projectState.ts). */
  pins: Pin[];
  /** What stands round the project's plants, each from a source a person named, oldest first (lib/contexts.ts). */
  contexts: ContextRecord[];

  // ── runtime ──────────────────────────────────────────────────────────
  runs: Record<string, RunState>;
  activeRunId: string | null;
  jobs: Job[];
  toasts: Toast[];
  reviewQueue: string[];
  reviewIndex: number;
  reviewStats: { accepted: number; rejected: number; edited: number; skipped: number; gold: number; startedAt: number };
  undoStack: UndoFrame[];
  /**
   * The runbooks the project keeps and those this page made, by id: each is one of the project's rows, sent when it
   * changes (lib/projectState.ts). A runbook adopted from a Postdoc draft (OF-BLD-014 §9.2), promoted from a research
   * runbook or opened to revise a locked one joins it as it is made.
   */
  adoptedRunbookIds: string[];
  /** A research runbook, unlocked, from a draft; returns its id. */
  adoptRunbookDraft: (draft: RunbookDraft) => string;
  /**
   * Proforma's typed assumptions, by scenario id (§8.4). Durable. Since
   * OF-BLD-020 §2.1 it is DERIVED from `parameterOverrides`: each
   * `proforma:<id>` scope's numeric overrides, as `assumptionsFromOverrides`
   * reads them, kept in step by every action that writes an override. Since
   * OF-BLD-020 §2.2 no screen reads it: the scenario page, the index and
   * geneOS read the overrides, and the field is kept, derived, for the
   * snapshot an older build reads and the one-time migration.
   */
  proformaAssumptions: Record<string, ScenarioAssumption[]>;
  /** Writes the override `proforma:<scenarioId>` holds for the input, through `setOverride`. */
  setProformaAssumption: (scenarioId: string, a: ScenarioAssumption) => void;
  /** Removes it, through `clearOverride`. */
  clearProformaAssumption: (scenarioId: string, key: string) => void;
  /**
   * Every change a person made in the parameter panel, by scope
   * (OF-BLD-020 D3): a named assumption the project keeps and a run
   * carries. Read one scope with
   * `useStore(overridesFor(scope))`.
   */
  parameterOverrides: Record<string, Override[]>;
  /** Keep a person's override, replacing any for the same scope and key. */
  setOverride: (o: Override) => void;
  /** Reset to source: drop the override of one parameter in one scope. */
  clearOverride: (scope: string, key: string) => void;
  /**
   * The fermOS fits a person chose for a scenario's inputs, by scenario id
   * and then input key: the id of a kept kinetic fit or forecast
   * (OF-BLD-019 §5.1, D10). Durable, like assumptions; the service computes
   * every value from the artifact.
   */
  proformaFits: Record<string, Record<string, string>>;
  /** Bind these inputs of a scenario to these fermOS artifacts (each key to its id). */
  setProformaFits: (scenarioId: string, fits: Record<string, string>) => void;
  /** Stop using a fermOS fit for one input of a scenario, or for every input when no key is named. */
  clearProformaFit: (scenarioId: string, key?: string) => void;
  /**
   * pureOS's trains built here, by train id (OF-BLD-020 §5.3, D9): each saved
   * whole as data, with when and by whom. Durable; the service keeps the
   * train runs and no train. The values typed into a train's panels live in
   * `parameterOverrides` under its scopes, and a saved train carries them as
   * they stood when it was saved.
   */
  trainsMade: Record<string, TrainMade>;
  /** Save a train built in the Builder under a reviewer name, replacing the one saved by its id. */
  saveTrain: (train: TrainSpec, by: string) => void;
  exports: { name: string; at: string; rows: number }[];

  ui: {
    theme: Theme;
    density: Density;
    reducedMotion: boolean;
    unitMode: UnitMode;
    paletteOpen: boolean;
    jobsOpen: boolean;
    sessionsOpen: boolean;
    railCollapsed: boolean;
    tourStop: number | null;
    helpOpen: boolean;
    /** Proforma's New scenario dialog (OF-BLD-019 §3.1); the palette opens it too. */
    newScenarioOpen: boolean;
  };

  // ── actions ──────────────────────────────────────────────────────────
  setUI: (patch: Partial<OFState['ui']>) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;

  // records / review
  startReview: (ids: string[]) => void;
  reviewDecide: (
    id: string,
    action: 'accept' | 'reject' | 'skip' | 'gold',
    payload?: { reason?: string },
  ) => void;
  /**
   * A reviewer's correction of a record's value, signed by the reviewer name.
   * With no name set the correction is refused in words and nothing changes,
   * whether the service answers or not. True when the correction stands.
   */
  editRecord: (id: string, value: number, unit: string) => boolean;
  setRecordStatus: (id: string, status: RecordStatus, reason?: string) => void;
  undoReview: () => void;
  advanceReview: (delta: number) => void;

  // jobs
  startJob: (job: Omit<Job, 'id' | 'stageIndex' | 'stageProgress' | 'status' | 'startedAt'>) => string;
  failJob: (id: string, reason: string) => void;
  clearJobs: () => void;

  // ingest

  // protocols / runs
  startRun: (protocolId: string, version: string, scale: number) => string;
  completeStep: (runId: string, stepId: string) => void;
  uncompleteStep: (runId: string, stepId: string) => void;
  skipStep: (runId: string, stepId: string, reason: string) => void;
  setRunStep: (runId: string, index: number) => void;
  toggleCheck: (runId: string, stepId: string, idx: number) => void;
  addDeviation: (runId: string, d: Deviation) => void;
  addTimer: (runId: string, t: Omit<TimerState, 'running' | 'remainingSec'>) => void;
  toggleTimer: (runId: string, timerId: string) => void;
  extendTimer: (runId: string, timerId: string, sec: number) => void;
  dismissTimer: (runId: string, timerId: string) => void;
  tickTimers: (dtMs: number) => void;
  finishRun: (runId: string) => void;
  /**
   * Keep a new version of one of the project's protocols in the reviewer's
   * name and make it the current one (ADR-017). Null when the service kept
   * it, else why it did not, in words.
   */
  keepProtocolVersion: (protocolId: string, version: ProtocolVersion) => Promise<string | null>;
  /**
   * Begin a protocol in the open project in the reviewer's name, with its first version (ADR-017): the service keeps it
   * once under its id and the store holds it as kept. Answers null when it was kept, else the service's words.
   */
  beginProtocol: (protocol: Protocol) => Promise<string | null>;

  // runbooks (OF-BLD-005 §7) — a slice of its own, never folded into jobs
  /** Research → industrial in one action, carrying the finding across. */
  promoteRunbook: (runbookId: string) => string | null;
  /**
   * Unblock a runbook halted on an unsourced value. Two honest ways forward:
   * attach a source, or mark the number an explicit assumption and continue
   * with it labelled as one.
   */
  resolveRunbookInput: (runbookId: string, mode: 'source' | 'assumption') => void;
  /** Authorise the priced compute for a runbook waiting on a budget decision. */
  authoriseRunbookBudget: (runbookId: string) => void;
  /** Record that a person has ruled on a runbook held for review. */
  resolveRunbookReview: (runbookId: string, verdict: string) => void;
  /**
   * Freeze a runbook's predictions and schema (§3.3). After this the content
   * is immutable at the object level, not merely by agreement.
   */
  lockRunbook: (runbookId: string) => void;
  /**
   * Change one prediction's value. Refuses on a locked runbook and says why —
   * the refusal is the feature, and silently succeeding would let the platform
   * grade its own homework.
   */
  reviseRunbookPrediction: (runbookId: string, predictionId: string, value: number) => boolean;
  /**
   * The legitimate way past a lock: a new, unlocked revision carrying the same
   * content. Supersede, never edit.
   */
  supersedeRunbook: (runbookId: string) => string | null;

  // scenarios
  togglePin: (id: string) => void;
  duplicateScenario: (id: string) => string;
  /**
   * A `biosteam` scenario on a shelf flowsheet (OF-BLD-019 §3.1): its name,
   * no inputs of its own, not run.
   * Durable, under a time-based id; returns the id.
   */
  /**
   * OF-BLD-020 §6.1: `parts` names the vessel design and the train run a
   * scenario on `custom_train_v1` is built from; kept with it (Durable).
   */
  createScenario: (
    flowsheetId: string,
    name: string,
    parts?: { vessel: string; trainRun: string } | null,
  ) => string;
  /** The newest run artifact of a scenario, as a run on its page returned it (D6). */
  recordScenarioRun: (id: string, artifactId: string) => void;

  // Postdoc's Live conversations — the only conversations there are
  /** A new Live conversation, first in the list; returns its id. */
  startLiveConversation: (title: string) => string;
  /** Add a turn to a Live conversation. */
  addLiveTurn: (conversationId: string, turn: LiveTurn) => void;
  /** Change a turn; a step is appended with `step`. */
  patchLiveTurn: (conversationId: string, turnId: string, patch: Partial<LiveTurn> & { step?: TraceStep }) => void;
  /** Remove a Live conversation. */
  dropLiveConversation: (conversationId: string) => void;
  /**
   * Take back a turn the service never received (it was not running), and
   * the conversation with it when that turn was its only one. Nothing was
   * asked, so nothing is kept as if it had been.
   */
  dropLiveTurn: (conversationId: string, turnId: string) => void;

  /** Keep a pin or a saved view, or keep it as changed: one a pin's id. */
  keepPin: (pin: Pin) => void;
  /** Take a pin or a saved view back. */
  dropPin: (id: string) => void;
  /** Keep a record of what stands round a plant, or keep it as changed: one a record's id. */
  keepContext: (record: ContextRecord) => void;
  dropContext: (id: string) => void;

  // deposition (OF-BLD-006 §4)
  /**
   * Open a Deposition in `staged` and start the run session that writes into
   * it. Staged is the last moment the measurement schema can change (§4.5).
   * With `protocolId` null the deposition records readings against the
   * runbook's measures alone, at the bench DepositionBench serves, and no run
   * session starts (`runId` null).
   */
  openDeposition: (
    runbookId: string,
    protocolId: string | null,
    scale: number,
  ) => { depositionId: string; runId: string | null } | null;
  /** Staged → running. Nothing is recorded before this. */
  beginDeposition: (depositionId: string) => void;
  /**
   * Record something the operator reported. A value matching the runbook's
   * schema becomes an entry; everything else becomes an observation, kept
   * verbatim (§4.3).
   */
  captureDeposition: (
    depositionId: string,
    stepId: string,
    raw: string,
    match: { measureId: string; value: number; unit: string } | null,
  ) => void;
  /** The read-back beat on a number (§4.4). */
  confirmEntry: (depositionId: string, entryId: string) => void;
  /** Correct a mis-parse by appending, never by overwriting `raw`. */
  amendEntry: (depositionId: string, entryId: string, value: number) => void;
  /** Attach a later structured reading to an observation, leaving raw alone. */
  structureObservation: (depositionId: string, observationId: string, structured: string) => void;
  /** OF-BLD-014 §7.1 — an entry's hours into the run, or null to take it out of its series. */
  setSampleTime: (depositionId: string, entryId: string, hours: number | null) => void;
  /** What a measure's series is (biomass, product, substrate), or null. */
  setSeriesRole: (depositionId: string, measureId: string, role: SeriesRole | null) => void;
  /**
   * Readings logged elsewhere, as CSV (`time_h, measure, value, unit`). Each
   * placed row becomes an unconfirmed entry with its time; every other line
   * is kept verbatim as an observation. Rows attach in time order.
   */
  attachReadings: (depositionId: string, csv: string) => { attached: number; kept: number };
  /** Running → closed. Append-only throughout; closing stops new entries. */
  closeDeposition: (depositionId: string) => void;
  /**
   * Take up a protocol deposition the project keeps, staged or running, at
   * its protocol's run, and answer the run's id: the run in this page's
   * memory that writes into it, or, when a reload or a closed tab ended that
   * run, a fresh one on the protocol's current version at `scale` (the run
   * that ended held its scale, and the deposition keeps none). The fresh run
   * keeps the deposition's start and operator and opens at the step its
   * latest reading or observation was recorded at, with no step marked: the
   * marks went with the page that made them. Null for a closed deposition,
   * one of the readings alone, or one whose protocol the project does not
   * hold.
   */
  resumeDeposition: (depositionId: string, scale: number) => string | null;
  /**
   * Record the verdict and release the measured values into BioRepo as
   * evidence. Never writes a parameter override (§5).
   */
  reconcileDeposition: (
    depositionId: string,
    outcome: 'confirmed' | 'refuted' | 'inconclusive',
    note: string,
  ) => void;

  // durable tier (OF-BLD-006 §4.6)
  /** Re-apply a persisted snapshot over the state in memory. Idempotent. */
  hydrateDurable: () => Promise<void>;
  applyDurable: (snap: DurableSnapshot) => void;
  /** Whether this browser can persist at all — surfaced honestly in Settings. */
  durableReady: boolean;
  /**
   * The person deciding, as they gave it (OF-BLD-012.1 F2). Read through
   * `reviewerName()` rather than directly, so every decision and every audit
   * line is signed the same way. Empty until set.
   */
  reviewer: string;
  setReviewerName: (name: string) => void;
  /**
   * The projects the service holds (alpha 2.0, ADR-005), oldest first; null
   * until asked. Every record the service keeps belongs to one of them.
   */
  projects: Project[] | null;
  /** Why the projects could not be listed, in words; null when they were. */
  projectsProblem: string | null;
  /** The project this page acts in, named on every call to the service. */
  projectId: string | null;
  /**
   * Ask the service for its projects. The project remembered here stays open
   * while the service holds it; with none open and exactly one held, that one
   * opens.
   */
  loadProjects: () => Promise<void>;
  /** Open another project. The page reloads, so nothing of the last one is left showing. */
  openProject: (id: string, opts?: { remember?: boolean }) => void;
  /** Make a project, signed with the reviewer name, and open it. */
  createProject: (asked: { name: string; description?: string }, before?: (project: string) => void) => Promise<Project>;
  /**
   * What the open project holds of its pages, as last loaded or sent: the
   * base the next change is compared with (lib/projectState.ts). Null until
   * the project's rows have loaded, and nothing is sent before then.
   */
  stateSeen: ProjectRows | null;
  /** Project rows the service has not yet acknowledged, oldest first. */
  stateOutbox: OutboxEntry[];
  /** Rows this browser kept itself before alpha 2.0, until a project is open to carry them to. */
  stateLegacy: ProjectRows | null;
  /** Why the open project's rows could not be loaded, in words; null when they were. */
  stateProblem: string | null;
  /** Load the open project's rows, lay the unsent ones over them, and send what is owed. */
  hydrateProjectState: () => Promise<void>;
  /**
   * Whether the store holds the open project's strains, products, skills and lessons, read from its catalogues this
   * session; with no project open it holds none, and that is settled too.
   */
  cataloguesRead: boolean;
  /** Why the open project's catalogues could not be read, in words; null when they were. */
  cataloguesProblem: string | null;
  /**
   * Read the open project's strains and products (alpha 2.2 E.9) and its skills and lessons (E.12) from its
   * catalogues, as the page opens and after the catalogues screen keeps an entry or takes in a file. What was read
   * last stays when a read fails.
   */
  hydrateCatalogues: () => Promise<void>;
  /** Whether the store holds the open project's protocols, read from the service this session. */
  protocolsRead: boolean;
  /** Why the open project's protocols could not be read, in words; null when they were. */
  protocolsProblem: string | null;
  /** Read the open project's protocols (ADR-017), as the page opens; what was read last stays when a read fails. */
  hydrateProtocols: () => Promise<void>;
  /**
   * Read one of the open project's protocols from the service and hold it beside the rest: a protocol made after the
   * page read them (`POST /api/protocols`, in a person's name) reaches a screen that names it. Answers null when the
   * service held it, 'missing' when the project keeps none of the id, and the service's words when it could not say.
   */
  readProtocol: (protocolId: string) => Promise<null | 'missing' | string>;
  /** Put a project's rows in the page. */
  applyProjectState: (state: ProjectState) => void;
  /** Send the outbox; what the service does not answer stays for the next try. */
  flushProjectState: () => Promise<void>;
  /**
   * The review decisions the Durable tier restored, with the snapshot's
   * savedAt — kept so a server decision for the same record can be compared
   * against them: the later of the two wins (OF-BLD-012 §7.3).
   */
  durableReview: { savedAt: string; decisions: Record<string, DurableReviewDecision> } | null;
  /** ISO time of the decision currently applied to each record, whoever made it; persisted as the Durable decision's `at`. */
  decisionAt: Record<string, string>;
  /** Decisions the service refused this session, by record id, with the rule — not posted again until the record changes. */
  refusedDecisions: Record<string, string>;

  // service overlay (OF-BLD-012 §2.1)
  /** Whether openferment-core answered /api/health this session. null = not asked yet. */
  serviceUp: boolean | null;
  /** Why the running service refused the overlay, in its words; null when it loaded or was not asked. */
  overlayProblem: string | null;
  /** The overlay as last received, merged. Later views (runs, candidates) read it here. */
  overlay: Overlay | null;
  /** Apply an overlay. Idempotent; merges into any overlay already applied. */
  applyOverlay: (overlay: Overlay) => void;
  /** Ask the service for its overlay and apply it. Silent when there is no service. */
  hydrateOverlay: () => Promise<void>;
  /** One structured model response over a fetched paper, through the service (§6.3); then the overlay again. */
  /** Extract a paper through the service; `again` asks it to extract one it already holds an extraction of. */
  extractPaperLive: (paperId: string, again?: boolean) => Promise<void>;
  completeJob: (id: string) => void;
  /** Put one record's card in front of the reviewer — the reader's rail links here. */
  focusReview: (recordId: string) => void;
  /** Post one decision to the service; `biorepo.write` stores it or refuses it (§7.2–7.3). */
  postReviewDecision: (decision: ReviewDecision) => Promise<void>;
  /** Post every decision this browser made that the service lacks or has an older one of (§7.3). */
  syncDecisions: () => Promise<void>;

  // ── Guild: the competence ledger (OF-BLD-013 §1.3) ────────────────────
  /**
   * The ledger as this browser knows it: the service's when it answers,
   * otherwise what the Durable tier kept. Levels are computed from it by
   * `competenceOf` wherever a screen needs them; nothing here stores one.
   */
  guild: Guild;
  /** People and entries made here that the service has not stored yet, by id. */
  guildPending: string[];
  /** Withdrawals made here that the service has not stored yet. */
  guildPendingWithdrawals: GuildWithdrawal[];
  /** Who is signing, as chosen in Guild's header. A claim, until there is sign-in. */
  guildActingId: string | null;
  /**
   * OF-BLD-014 §7.4 — fermOS's fits made in this session, by deposition id,
   * so Forecast can offer them. Ephemeral: a fit is kept by the service as
   * an artifact, and Forecast reads the project's kept fits from the service
   * beside these (lib/fermos.ts `keptFits`), so a reload loses none.
   */
  fermosFits: Record<string, FermosFitResponse>;
  keepFermosFit: (fit: FermosFitResponse) => void;
  /**
   * OF-BLD-020 §7.2 — the trains pureOS's proposer proposed in this session,
   * by the train id this browser gave each (time-based, `tr-…`): the service's
   * proposal whole, its train carrying that id, its reasons and what is
   * missing. pureOS's Builder opens one at /pureos/build/<id>. Ephemeral: the
   * proposal is the service's, and a person keeps a train by saving it from
   * the Builder.
   */
  proposedTrains: Record<string, TrainProposal>;
  /** Keep a proposal that proposed a train under a new train id, and return the id; null when it proposed none. */
  keepProposedTrain: (proposal: TrainProposal) => string | null;
  /**
   * OF-BLD-020 §5.R (finding 13) — what pureOS's Builder shows of a train in
   * this session, by the train's id: the newest run made on the page, what
   * the service said reading the train from a run (`?from=`), the train a
   * model built that it copies (`?copy=`), and whether Price this in Proforma
   * is open. Save moves a new train to its own address, which mounts the page
   * afresh; the page reads these back, so nothing it showed is lost.
   * Ephemeral: the run is the service's artifact, and the train is kept by
   * Save.
   */
  builderShown: Record<string, BuilderShown>;
  showInBuilder: (trainId: string, shown: Partial<BuilderShown>) => void;
  /** Whether the Durable tier's copy of the ledger has been read this session. */
  guildHydrated: boolean;
  /**
   * Practice as the service last answered it (OF-BLD-013 §4.3): every
   * scenario drafted and every session held. Null until asked, and while the
   * service is down. The service's state, so it is never in the Durable tier.
   */
  practice: Practice | null;
  loadPractice: () => Promise<Practice | null>;
  /** A drafted scenario, or a session the tutor just answered, merged into `practice`. */
  mergePractice: (item: { scenario?: PracticeScenario; session?: PracticeSession }) => void;
  /**
   * A session just closed. For a learner on the ledger the service has
   * already put practice on it, so the ledger is fetched again.
   */
  practiceClosed: (session: PracticeSession, title: string) => Promise<void>;
  /** Guild's checks as the service last answered (OF-BLD-013 §5.4), or null. */
  checks: Checks | null;
  loadChecks: () => Promise<void>;
  /** Each returns null when it worked, or why it did not, in words. */
  checksPropose: () => Promise<{ made: number } | { why: string }>;
  checksRequest: (personId: string, skillIds: string[]) => Promise<string | null>;
  checksSchedule: (checkId: string, day: string) => Promise<string | null>;
  checksDismiss: (checkId: string, reason: string) => Promise<string | null>;
  checksBrief: (checkId: string) => Promise<string | null>;
  checksRecord: (checkId: string, results: CheckResult[], notes: CheckNote[], at: string) => Promise<string | null>;
  guildAddPerson: (input: Pick<GuildPerson, 'name' | 'title' | 'role' | 'joinedAt'>) => Promise<GuildPerson | null>;
  guildUpdatePerson: (person: GuildPerson) => Promise<GuildPerson | null>;
  guildRecord: (entry: Omit<GuildEvidence, 'id' | 'recordedAt'>) => Promise<GuildEvidence | null>;
  guildWithdraw: (evidenceId: string, reason: string) => Promise<boolean>;
  /**
   * The lead's gate modes and check rate (OF-BLD-013 §5.1). Needs the
   * service, which holds them for every device; with the sample shown it
   * changes the sample alone. False when nothing changed, and a toast says why.
   */
  guildSetPolicy: (policy: Pick<GuildPolicy, 'routineGate' | 'criticalGate' | 'checksPerQuarter'>) => Promise<boolean>;
  guildSetActing: (id: string | null) => void;
  /** Who is performing this run's steps (OF-BLD-013 §2). A handover is a change of operator. */
  setRunOperator: (runId: string, personId: string | null) => void;
  /** Who stood beside the operator for one step, or null to clear it. */
  setRunCosigner: (runId: string, stepId: string, personId: string | null) => void;
  /**
   * What completing a step writes to Guild's ledger, once per step per run:
   * a run alone where the operator holds every skill, a supervised run where a
   * cosigner stood beside them, a deviation where the step went ahead without
   * the level it needs. Returns how many deviations it wrote.
   */
  recordStepForGuild: (runId: string, stepId: string) => Promise<number>;
  /**
   * A step the gate holds was skipped (OF-BLD-013 §5.5). The skip stands,
   * with its reason, and goes on the operator's ledger as a deviation on each
   * skill the step needs, so an assessor sees a held step that was passed
   * over. Returns how many deviations it wrote.
   */
  recordHeldSkipForGuild: (runId: string, stepId: string, reason: string, hold: string) => Promise<number>;
  /**
   * A lesson's checkpoint was just passed (OF-BLD-013 §3.2). Writes one
   * knowledge entry per skill the lesson counts toward, for whoever is
   * signing in Guild, once per person, lesson and skill. Null when the lesson
   * counts toward no skill or nobody who can hold skills is signing.
   */
  recordLessonForGuild: (lessonId: string) => Promise<{ personId: string; skills: string[] } | null>;
  /** Post what this browser made offline, then take the service's ledger as the truth. */
  syncGuild: () => Promise<void>;

  // misc
  logActivity: (e: ActivityEvent) => void;
  logExport: (name: string, rows: number) => void;
  /** Settings → Clear this browser's data: the Durable tier, and the copies in memory it restores. */
  clearBrowserData: () => void;
}

/**
 * Enforcement rather than convention (OF-BLD-006 §3.3).
 *
 * A comment saying "do not mutate this after locking" is a comment. Freezing
 * the arrays and the objects inside them means a stray `push` or an assignment
 * throws in module strict mode, at the line that did it, instead of quietly
 * shifting a prediction toward a result somebody has already seen.
 *
 * Applied after `structuredClone`, because cloning produces fresh mutable
 * objects and freezing the module constant would not protect the store's copy.
 */
function freezeLocked(runbooks: Runbook[]): Runbook[] {
  for (const r of runbooks) {
    if (!r.lockedAt) continue;
    // A row that set no predictions or no measures froze empty lists of them, and holds none to freeze.
    for (const list of [r.predictions, r.measurementSchema]) {
      if (!list) continue;
      list.forEach((x) => Object.freeze(x));
      Object.freeze(list);
    }
  }
  return runbooks;
}

// alpha 2.0 ships no seeded science (ADR-010): every list starts empty and is
// filled from the service, a project's records from stage 2 on.
const initialState = () => ({
  papers: [] as Paper[],
  records: [] as ExtractionRecord[],
  runOutputs: [],
  strains: [] as Strain[],
  products: [] as Product[],
  runbooks: freezeLocked([] as Runbook[]),
  skills: [] as Skill[],
  depositions: [] as Deposition[],
  depositedBy: {} as Record<string, string>,
  measuredEvidence: [] as MeasuredEvidence[],
  protocols: [] as Protocol[],
  scenarios: [] as Scenario[],
  lessons: [] as Lesson[],
  // Activity starts empty: what lands in it is what a person did in this
  // browser, never an authored history (OF-BLD-016 §3.1).
  activity: [] as ActivityEvent[],
  liveConversations: [] as LiveConversation[],
  pins: [] as Pin[],
  contexts: [] as ContextRecord[],
  runs: {} as Record<string, RunState>,
  activeRunId: null,
  jobs: [] as Job[],
  serviceUp: null as boolean | null,
  overlayProblem: null,
  overlay: null as Overlay | null,
  reviewQueue: [] as string[],
  reviewIndex: 0,
  reviewStats: { accepted: 0, rejected: 0, edited: 0, skipped: 0, gold: 0, startedAt: Date.now() },
  undoStack: [] as UndoFrame[],
  proformaAssumptions: {} as Record<string, ScenarioAssumption[]>,
  parameterOverrides: {} as Record<string, Override[]>,
  proformaFits: {} as Record<string, Record<string, string>>,
  trainsMade: {} as Record<string, TrainMade>,
  adoptedRunbookIds: [] as string[],
  exports: [] as { name: string; at: string; rows: number }[],
});

/**
 * Open in the viewer's theme rather than always in Bench. Night Shift exists
 * for late lab sessions and projector-hostile rooms (§6.2); starting in the
 * wrong one and making the user find the toggle is a small rudeness. The top
 * bar toggle still wins once touched.
 */
function initialTheme(): Theme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'bench';
  const stamped = document.documentElement.dataset.theme;
  if (stamped === 'dark') return 'night';
  if (stamped === 'light') return 'bench';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'bench';
}

/**
 * A document the project holds, as a paper (ADR-002): the overlay's entry as
 * the service wrote it, under its id, named by the id when the kit holds no
 * title. Nothing is filled in that the kit does not hold.
 */
function paperOf(id: string, o: OverlayPaper): Paper {
  return { ...o, id, title: o.title ?? id };
}

/**
 * The candidates whose field the ontology does not name that this page has
 * named in its activity already, so an overlay that brings one again says
 * nothing new.
 */
const unreadCandidates = new Set<string>();

export const useStore = create<OFState>()((set, get) => ({
  ...initialState(),
  toasts: [],
  durableReady: false,
  durableReview: null as { savedAt: string; decisions: Record<string, DurableReviewDecision> } | null,
  decisionAt: {} as Record<string, string>,
  refusedDecisions: {} as Record<string, string>,
  ui: {
    theme: initialTheme(),
    density: 'comfortable',
    reducedMotion: keptCalm(),
    unitMode: 'published',
    paletteOpen: false,
    jobsOpen: false,
    sessionsOpen: true,
    railCollapsed: false,
    tourStop: null,
    helpOpen: false,
    newScenarioOpen: false,
  },

  setUI: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),

  reviewer: '',
  setReviewerName: (name) => set({ reviewer: name }),

  projects: null,
  projectsProblem: null,
  projectId: openProjectId(),
  stateSeen: null,
  stateOutbox: [],
  stateLegacy: null,
  stateProblem: null,
  cataloguesRead: false,
  cataloguesProblem: null,
  protocolsRead: false,
  protocolsProblem: null,

  loadProjects: async () => {
    const read = async (): Promise<Project[] | null> => {
      try {
        return await call<Project[]>('/api/projects');
      } catch (e) {
        set({ projectsProblem: e instanceof Error ? e.message : String(e) });
        return null;
      }
    };
    // The first read settles the project the page acts in, and a call made while it is out waits for it, so no
    // caller goes on (to read what this browser owes, App.tsx) before the project has settled.
    if (!firstProjects) {
      firstProjects = (async () => {
        const listed = await read();
        if (listed) {
          const open = get().projectId;
          const remembered = lastProject();
          const held = (id: string | null): id is string => !!id && listed.some((p) => p.id === id);
          // The address's project when the service holds it, else the one this browser remembers, else the only one.
          const keep = held(open) ? open : held(remembered) ? remembered : listed.length === 1 ? listed[0].id : null;
          // The project settles here, before the page reads what this browser owes the service, so the owed writes
          // it takes are the kept project's; the browser remembers it when it was opened here.
          if (keep !== open || keep !== remembered) setOpenProjectId(keep, held(open) || held(remembered));
          set({ projects: listed, projectsProblem: null, projectId: keep });
        }
        projectSettled();
        // The jobs tray lists the project's engine runs as the service starts and ends them, from any screen, from
        // Postdoc and from the API (`jobsAfterEvent`); the page keeps its project until it reloads, so one stream,
        // opened once the project settles, serves the page.
        const project = get().projectId;
        if (project) watchEvents(project, (e) => set((s) => ({ jobs: jobsAfterEvent(s.jobs, e, s.scenarios) })));
      })();
      return firstProjects;
    }
    await firstProjects;
    // Read again later (a project made in another tab since), the list alone changes: the page keeps its project
    // until it reloads, since what it owes the service is that project's.
    const listed = await read();
    if (listed) set({ projects: listed, projectsProblem: null });
  },

  openProject: (id, opts) => {
    // The page keeps the project it has open, and every request names it, until it reloads. The address names the
    // project a page loads in (lib/project.ts), so the choice is written there, and remembered for an address that
    // names none; a project no list has confirmed (the service not answering) is opened by its address alone.
    if (opts?.remember !== false) rememberProject(id);
    const there = addressedProject() === id ? null : projectAddress(id);
    if (id === get().projectId) {
      if (there) window.location.replace(there);
      return;
    }
    const was = window.location.href;
    if (there) window.history.replaceState(window.history.state, '', there);
    window.location.reload();
    // A reload the person stays from (a run is going) leaves the page in its project, its address with it; a reload
    // that goes ahead has its address already.
    if (there) setTimeout(() => window.history.replaceState(window.history.state, '', was), 0);
  },

  createProject: async (asked, before) => {
    const by = reviewerName();
    if (!by) throw new Error('A project is made in a person’s name: give yours first.');
    const made = await call<Project>('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: asked.name, description: asked.description ?? '', by }),
    });
    // What a person asked of the project before it was there is kept for the page that opens in it.
    before?.(made.id);
    // The page loads again in the project, and the name just typed has to be there when it does.
    await settleDurable();
    get().openProject(made.id);
    // A page that stays (a run is going, and the person stayed at the prompt) lists the project made, once its
    // address is its own again (openProject), so nothing drawn in between names the new project.
    setTimeout(() => set((s) => ({ projects: [...(s.projects ?? []), made] })), 0);
    return made;
  },

  hydrateProjectState: async () => {
    const project = get().projectId;
    if (!project) return;
    let held: ProjectState;
    try {
      held = await loadProjectState();
    } catch (e) {
      set({ stateProblem: e instanceof Error ? e.message : String(e) });
      return;
    }
    // A row the service keeps that does not read as its kind stays out of what
    // the page holds, and the page names it with the service's words.
    const unread = held.refused;
    for (const r of unread)
      get().logActivity({
        at: stamp(),
        icon: 'alert',
        text: `The service keeps ${r.kind} ${r.id}, which does not read as its kind, so this page leaves it out: ${r.why}`,
        href: '#/projects',
        provenance: 'user',
      });
    if (unread.length)
      get().toast({
        text: `The service keeps ${unread.length} row${unread.length === 1 ? '' : 's'} this page cannot read; the activity feed names ${unread.length === 1 ? 'it' : 'each'}: ${unread[0].why}`,
        kind: 'error',
      });
    // Rows this browser kept before alpha 2.0 go to the open project, once.
    const legacy = get().stateLegacy;
    const outbox = legacy ? queueOwed(get().stateOutbox, changes(EMPTY_STATE, legacy, project, decidedBy())) : get().stateOutbox;
    // What this browser still owes the service stands over what it holds. The rows laid in are what the service
    // keeps, so none of them is a change to send: the rows an earlier read left stand aside while they are laid.
    set({ stateSeen: null });
    get().applyProjectState(applyEntries(held, outbox.filter((e) => e.project === project)));
    set({ stateSeen: projectStateOf(get()), stateOutbox: outbox, stateLegacy: null, stateProblem: null });
    if (legacy)
      get().logActivity({
        at: stamp(),
        icon: 'upload',
        text: 'The depositions, locks, scenarios, trains and conversations this browser kept itself are being sent to the open project',
        href: '#/projects',
        provenance: 'user',
      });
    void get().flushProjectState();
  },

  hydrateCatalogues: async () => {
    // The catalogues belong to one project: with none open the store holds none.
    if (!get().projectId) {
      set({ strains: [], products: [], skills: [], lessons: [], cataloguesRead: true, cataloguesProblem: null });
      return;
    }
    // Reads overlap when the catalogues screen keeps two entries quickly; the newest read's answer is the one kept.
    const read = ++catalogueReads;
    try {
      const [strains, products, skills, lessons] = await Promise.all([listStrains(), listProducts(), listSkills(), listLessons()]);
      if (read === catalogueReads) set({ strains, products, skills, lessons, cataloguesRead: true, cataloguesProblem: null });
    } catch (e) {
      if (read === catalogueReads)
        set({
          cataloguesProblem:
            e instanceof CataloguesDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e),
        });
    }
  },

  hydrateProtocols: async () => {
    // A project keeps its protocols (ADR-017): with none open the store holds none.
    if (!get().projectId) {
      set({ protocols: [], protocolsRead: true, protocolsProblem: null });
      return;
    }
    const read = ++protocolReads;
    try {
      const protocols = await listProtocols();
      if (read === protocolReads) set({ protocols, protocolsRead: true, protocolsProblem: null });
    } catch (e) {
      if (read === protocolReads)
        set({
          protocolsProblem: e instanceof ProtocolsDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e),
        });
    }
  },

  readProtocol: async (protocolId) => {
    if (!get().projectId) return 'missing';
    try {
      const held = await protocolOf(protocolId);
      set((s) => ({ protocols: [...s.protocols.filter((p) => p.id !== held.id), held].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) }));
      return null;
    } catch (e) {
      if (e instanceof ProtocolsRefused && e.status === 404) return 'missing';
      return e instanceof ProtocolsDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e);
    }
  },

  applyProjectState: (state) =>
    set((s) => {
      const adopted = new Set(state.runbooks.map((r) => r.id));
      // Runbooks adopted from a draft first, then every lock laid on by id.
      const runbooks = [...state.runbooks, ...s.runbooks.filter((r) => !adopted.has(r.id) && !s.adoptedRunbookIds.includes(r.id))].map(
        (r) => {
          const l = state.runbookLocks[r.id];
          return l && !r.lockedAt ? { ...r, lockedAt: l.lockedAt, lockHash: l.lockHash } : r;
        },
      );
      return {
        depositions: state.depositions,
        depositedBy: state.depositedBy,
        measuredEvidence: state.measuredEvidence,
        runbooks: freezeLocked(runbooks),
        adoptedRunbookIds: [...adopted],
        parameterOverrides: state.overrides,
        proformaAssumptions: assumptionsFromOverrides(state.overrides),
        proformaFits: state.fits,
        // Every scenario is the project's (alpha 2.2 D9): the service's rows, with what this browser still owes laid on.
        scenarios: state.scenarios,
        trainsMade: state.trains,
        // A turn the service reads as running is being answered there; the screen follows it.
        liveConversations: conversationsHeld(state.conversations, []),
        pins: state.pins,
        contexts: state.contexts ?? [],
      };
    }),

  flushProjectState: async () => {
    if (stateFlushing) return;
    stateFlushing = true;
    try {
      for (;;) {
        const pending = get().stateOutbox;
        if (!pending.length) return;
        const epoch = stateEpoch;
        // A write whose request goes out may reach the service, so a later write of a scope's overrides follows it; a
        // write the flush never reaches stays one a later write may replace.
        const { left, sent, refused, kept } = await flush(pending, () => epoch === stateEpoch, (e) => unsent.delete(e));
        // The browser's data was cleared while the flush ran: the flush sent nothing after the clear, what it had not
        // sent went with the browser's data, and what was made since is sent from the top.
        if (epoch !== stateEpoch) continue;
        for (const { entry } of kept) if (entry.kind === 'overrides') overridesAnswered.set(rowKey(entry), ++overridesAnswers);
        set((s) => {
          // A change made while the flush ran replaces its row's last unsent write, the one the page's view stood on;
          // a scope's overrides changed while their write was out follow that write, on the rows it sent (`queueOwed`).
          const made = s.stateOutbox.filter((e) => !pending.includes(e));
          // The scope as the service answered it, another page's keys among them, where the page's view still stands
          // on the write it sent and no later write of the scope waits: the page shows it, and its next change stands
          // on it. An answer holding the rows the page sent changes nothing on the page.
          const waiting = new Set([...made, ...left].map(rowKey));
          const answered = new Map(kept.map((k) => [rowKey(k.entry), k]));
          let parameterOverrides = s.parameterOverrides;
          let seen = s.stateSeen?.overrides ?? {};
          for (const { entry, value } of answered.values()) {
            if (entry.kind !== 'overrides' || entry.value === null || entry.project !== s.projectId || !Array.isArray(value)) continue;
            if (waiting.has(rowKey(entry)) || parameterOverrides[entry.id] !== entry.value || seen[entry.id] !== entry.value) continue;
            if (sameOverrides(value, entry.value)) continue;
            parameterOverrides = { ...parameterOverrides, [entry.id]: value as Override[] };
            seen = { ...seen, [entry.id]: value as Override[] };
          }
          const laid = parameterOverrides !== s.parameterOverrides && s.stateSeen !== null;
          return {
            stateOutbox: queueOwed(left, made),
            ...(laid && s.stateSeen
              ? {
                  parameterOverrides,
                  proformaAssumptions: assumptionsFromOverrides(parameterOverrides),
                  stateSeen: { ...s.stateSeen, overrides: seen },
                }
              : {}),
          };
        });
        // A scope's overrides refused (another page changed a key this page changed too): the page reads the
        // project's overrides again, so it shows each scope as the service keeps it.
        const project = get().projectId;
        if (project && refused.some(({ entry }) => entry.kind === 'overrides' && entry.project === project))
          void rereadOverrides(project);
        for (const { entry, why } of refused)
          get().logActivity({
            at: stamp(),
            icon: 'alert',
            text: `The service refused ${entry.kind} ${entry.id} and it was dropped: ${why}`,
            href: '#/projects',
            provenance: 'user',
          });
        if (refused.length)
          get().toast({ text: `The service refused ${refused.length} change${refused.length === 1 ? '' : 's'}: ${refused[0].why}`, kind: 'error' });
        if (left.length) {
          // The service did not answer; try again shortly, and on the next change.
          if (stateRetry === null) stateRetry = setTimeout(() => {
            stateRetry = null;
            void get().flushProjectState();
          }, STATE_RETRY_MS);
          return;
        }
        // The service answered every write: anything made while it did is sent now. A round that sent and refused
        // nothing (none was owed by then) ends the loop.
        if (!sent && !refused.length) return;
      }
    } finally {
      stateFlushing = false;
    }
  },

  // Outside initialState: a reset discards the session's work, not what the
  // person chose to see.

  guild: EMPTY_GUILD,
  guildPending: [] as string[],
  guildPendingWithdrawals: [] as GuildWithdrawal[],
  guildActingId: null as string | null,
  fermosFits: {} as Record<string, FermosFitResponse>,
  // By run, and by family when it is not the logistic (OF-BLD-020 §3.3): a run keeps one fit of each family.
  keepFermosFit: (fit: FermosFitResponse) =>
    set((s) => {
      const model = fit.kinetic?.model ?? 'logistic_v0';
      const key = model === 'logistic_v0' ? fit.depositionId : `${fit.depositionId} · ${model}`;
      return { fermosFits: { ...s.fermosFits, [key]: fit } };
    }),
  proposedTrains: {} as Record<string, TrainProposal>,
  // OF-BLD-020 §7.2: a new id (as a made scenario's, `nextId` restarting on a
  // reload); the service's train, reasons and missing list kept as it sent them.
  keepProposedTrain: (proposal: TrainProposal) => {
    if (!proposal.train) return null;
    const id = timeId('tr');
    const train = { ...proposal.train, id };
    set((s) => ({ proposedTrains: { ...s.proposedTrains, [id]: { ...proposal, train } } }));
    return id;
  },
  builderShown: {} as Record<string, BuilderShown>,
  showInBuilder: (trainId: string, shown: Partial<BuilderShown>) =>
    set((s) => ({ builderShown: { ...s.builderShown, [trainId]: { ...(s.builderShown[trainId] ?? {}), ...shown } } })),
  guildHydrated: false,
  practice: null as Practice | null,
  checks: null as Checks | null,

  toast: (t) => {
    const id = nextId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...t, id }] }));
    setTimeout(() => get().dismissToast(id), 6000);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  // ── review ───────────────────────────────────────────────────────────
  startReview: (ids) =>
    set({
      reviewQueue: ids,
      reviewIndex: 0,
      undoStack: [],
      reviewStats: { accepted: 0, rejected: 0, edited: 0, skipped: 0, gold: 0, startedAt: Date.now() },
    }),

  reviewDecide: (id, action, payload) => {
    const s = get();
    const before = s.records.find((r) => r.id === id);
    if (!before) return;
    // OF-BLD-012 §7.3 — what the service would say, said here first.
    const paper = s.papers.find((p) => p.id === before.paperId);
    // A refusal that blocks (no name, no text) stops here. The one that does
    // not — the project does not hold the paper — lets the review go on in
    // this browser and keeps the decision from the service.
    const refusal = action === 'skip' ? null : writeRefusal(action, before, paper, s.serviceUp, reviewerName());
    if (blocks(refusal)) {
      get().toast({ text: refusal!.why, kind: 'error' });
      return;
    }
    const frame: UndoFrame = {
      records: structuredClone(s.records),
      recordIds: [id],
      queueIndex: s.reviewIndex,
      label: action,
    };
    const stats = { ...s.reviewStats };
    const records = s.records.map((r) => {
      if (r.id !== id) return r;
      const audit = [...r.audit];
      if (action === 'accept') {
        audit.push({ at: stamp(), who: decidedBy(), action: 'verified' });
        stats.accepted++;
        return { ...r, status: 'verified' as RecordStatus, reviewer: decidedBy(), audit };
      }
      if (action === 'reject') {
        audit.push({ at: stamp(), who: decidedBy(), action: `rejected — ${payload?.reason ?? 'unspecified'}` });
        stats.rejected++;
        // A rejected record is not in the gold set, whatever it was before.
        const { gold: _gold, ...rest } = r;
        return {
          ...rest,
          status: 'rejected' as RecordStatus,
          reviewer: decidedBy(),
          rejectReason: payload?.reason ?? null,
          audit,
        };
      }
      if (action === 'gold') {
        audit.push({ at: stamp(), who: decidedBy(), action: 'flagged for gold set' });
        stats.gold++;
        // The gold value is the number the record carries: a correction's
        // when there is one, else the extractor's, inside its quote.
        return {
          ...r,
          status: 'verified' as RecordStatus,
          reviewer: decidedBy(),
          gold: r.gold ?? { value: r.corrected?.value ?? r.value, unit: r.corrected?.unit ?? r.unit },
          audit,
        };
      }
      stats.skipped++;
      return r;
    });
    const now = new Date().toISOString();
    const { [id]: _refused, ...refusedDecisions } = s.refusedDecisions;
    set({
      records,
      undoStack: [...s.undoStack.slice(-25), frame],
      reviewStats: stats,
      reviewIndex: Math.min(s.reviewIndex + 1, s.reviewQueue.length),
      decisionAt: action === 'skip' ? s.decisionAt : { ...s.decisionAt, [id]: now },
      refusedDecisions: action === 'skip' ? s.refusedDecisions : refusedDecisions,
    });
    // §7.3 — the Durable tier keeps the decision offline; when the service is
    // up it is posted too, and `biorepo.write` is what stores it there.
    if (action !== 'skip' && s.serviceUp && !refusal) {
      const after = get().records.find((r) => r.id === id);
      if (after) void get().postReviewDecision(decisionOf(after, reanchoredSpan(after), now));
    }
  },

  editRecord: (id, value, unit) => {
    const s = get();
    // OF-BLD-012.1 F2 — a correction is a decision, and a decision is signed. With no reviewer name it is
    // refused in words as an accept and a reject are, in every state of the service: a correction kept unsigned
    // would be sent later under whichever name was set by then.
    const who = reviewerName();
    if (!who) {
      get().toast({ text: unsignedRefusal(who)!.why, kind: 'error' });
      return false;
    }
    if (!s.records.some((r) => r.id === id)) return false;
    const frame: UndoFrame = {
      records: structuredClone(s.records),
      recordIds: [id],
      queueIndex: s.reviewIndex,
      label: 'edit',
    };
    const records = s.records.map((r) => {
      if (r.id !== id) return r;
      const si = toSI(value, unit);
      return {
        ...r,
        corrected: { value, unit },
        value,
        unit,
        si,
        reviewer: who,
        audit: [
          ...r.audit,
          {
            at: stamp(),
            who,
            action: 'edited value',
            from: `${r.value} ${r.unit}`,
            to: `${value} ${unit}`,
          },
        ],
      };
    });
    const now = new Date().toISOString();
    // A refusal was about the record as it was; an edit is a new decision.
    const { [id]: _refused, ...refusedDecisions } = s.refusedDecisions;
    set({
      records,
      undoStack: [...s.undoStack.slice(-25), frame],
      reviewStats: { ...s.reviewStats, edited: s.reviewStats.edited + 1 },
      decisionAt: { ...s.decisionAt, [id]: now },
      refusedDecisions,
    });
    // §7.3 — a correction is part of the decision about a record, and the
    // service holds it to §2.4 rule 5 (the range) like anything typed.
    if (s.serviceUp) {
      const after = get().records.find((r) => r.id === id);
      const paper = s.papers.find((p) => p.id === after?.paperId);
      if (after && !writeRefusal(actionOf(after), after, paper, true, reviewerName())) {
        void get().postReviewDecision(decisionOf(after, reanchoredSpan(after), now));
      }
    }
    return true;
  },

  setRecordStatus: (id, status, reason) =>
    set((s) => ({
      records: s.records.map((r) =>
        r.id === id
          ? {
              ...r,
              status,
              reviewer: decidedBy(),
              rejectReason: reason ?? r.rejectReason,
              audit: [...r.audit, { at: stamp(), who: decidedBy(), action: `set ${status}` }],
            }
          : r,
      ),
    })),

  undoReview: () => {
    const s = get();
    const frame = s.undoStack[s.undoStack.length - 1];
    if (!frame) return;
    // Restore only the records the undone action touched. The frame holds
    // every record, but a record another reviewer changed since — applied
    // here by a mid-session overlay — is not this browser's to take back,
    // and a candidate that arrived since is not the frame's to take away.
    const touched = new Set(frame.recordIds);
    const restored = new Map(frame.records.filter((r) => touched.has(r.id)).map((r) => [r.id, r]));
    const now = new Date().toISOString();
    const changed = [...restored.values()].filter((r) => {
      const current = s.records.find((c) => c.id === r.id);
      return current && !sameDecision(current, r);
    });
    const decisionAt = { ...s.decisionAt };
    const refusedDecisions = { ...s.refusedDecisions };
    for (const r of changed) {
      decisionAt[r.id] = now;
      delete refusedDecisions[r.id];
    }
    set({
      records: s.records.map((r) => restored.get(r.id) ?? r),
      reviewIndex: frame.queueIndex,
      undoStack: s.undoStack.slice(0, -1),
      decisionAt,
      refusedDecisions,
    });
    // §7.3 — an undo is a decision as well: the service must not keep a
    // status this browser has taken back. What the service would refuse —
    // an accept on an unfetched paper being restored — stays here.
    if (s.serviceUp) {
      for (const r of changed) {
        const paper = s.papers.find((p) => p.id === r.paperId);
        if (writeRefusal(actionOf(r), r, paper, true, reviewerName())) continue;
        void get().postReviewDecision(decisionOf(r, reanchoredSpan(r), now));
      }
    }
  },

  advanceReview: (delta) =>
    set((s) => ({
      reviewIndex: Math.max(0, Math.min(s.reviewIndex + delta, s.reviewQueue.length)),
    })),

  // ── jobs ─────────────────────────────────────────────────────────────
  startJob: (job) => {
    const id = nextId('job');
    set((s) => ({
      jobs: [
        ...s.jobs,
        { ...job, id, stageIndex: 0, stageProgress: 0, status: 'running', startedAt: Date.now() },
      ],
    }));
    return id;
  },

  failJob: (id, reason) =>
    set((s) => ({
      jobs: s.jobs.map((j) => (j.id === id ? { ...j, status: 'failed', failReason: reason } : j)),
    })),

  completeJob: (id) =>
    set((s) => ({
      jobs: s.jobs.map((j) =>
        j.id === id ? { ...j, stageIndex: j.stages.length, stageProgress: 1, status: 'done' } : j,
      ),
    })),

  clearJobs: () => set((s) => ({ jobs: s.jobs.filter((j) => j.status === 'running') })),

  // ── ingest ───────────────────────────────────────────────────────────
  //
  // When openferment-core answers /api/health the paper is fetched for real
  // (OF-BLD-012 §5.4). When it does not, nothing is fetched, and the toast
  // names the missing service and the command that starts it.
  extractPaperLive: async (paperId, again = false) => {
    // The document by its title where the project holds one, and by the kit's id where it holds none.
    const named = get().papers.find((p) => p.id === paperId)?.title.trim() || paperId;
    const id = get().startJob({
      title: `Extract ${named}`,
      kind: 'ingest',
      stages: [{ label: 'Extract', ms: 30000 }],
      href: `#/biorepo/witness`,
      subject: paperId,
    });
    get().logActivity({
      at: stamp(),
      icon: 'sparkles',
      text: `Extracting ${named} — one structured model response over its full text`,
      href: '#/intake/ingest',
      provenance: 'user',
    });
    try {
      const result = await extractPaper(paperId, { force: again });
      get().completeJob(id);
      const dropped = Object.entries(result.rejectionReasons)
        .filter(([, n]) => n > 0)
        .map(([rule, n]) => `${rule} ${n}`)
        .join(', ');
      get().toast({
        text: `${named} extracted — ${result.candidates.length} candidate${result.candidates.length === 1 ? '' : 's'} anchored, ${result.rejected} refused${dropped ? ` (${dropped})` : ''}, $${result.usage.costUsd.toFixed(4)}`,
        kind: 'success',
        href: '#/biorepo/witness',
        hrefLabel: 'Open Witness',
      });
    } catch (e) {
      const message =
        e instanceof IntakeDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e);
      get().failJob(id, message);
      if (e instanceof IntakeDown && /not running/.test(e.message)) set({ serviceUp: false });
      get().toast({ text: `Extract ${named} failed — ${message}`, kind: 'error' });
      return;
    }
    // The run, the candidates and the decisions are recomputed server-side;
    // ask for them again so Witness and Guild move.
    await get().hydrateOverlay();
  },

  // ── runs ─────────────────────────────────────────────────────────────
  startRun: (protocolId, version, scale) => {
    const id = nextId('run');
    const run: RunState = {
      id,
      protocolId,
      version,
      scale,
      startedAt: Date.now(),
      currentStep: 0,
      completed: {},
      skipped: {},
      checks: {},
      deviations: [],
      timers: [],
      // OF-BLD-013 §2 — whoever is signing in Guild runs it, when they can hold skills.
      operatorId: runOperatorDefault(get()),
      cosigned: {},
      guildRecorded: {},
    };
    set((s) => ({ runs: { ...s.runs, [id]: run }, activeRunId: id }));
    return id;
  },

  completeStep: (runId, stepId) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return {
        runs: {
          ...s.runs,
          [runId]: { ...run, completed: { ...run.completed, [stepId]: Date.now() } },
        },
      };
    }),

  uncompleteStep: (runId, stepId) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      const completed = { ...run.completed };
      delete completed[stepId];
      return { runs: { ...s.runs, [runId]: { ...run, completed } } };
    }),

  skipStep: (runId, stepId, reason) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return {
        runs: { ...s.runs, [runId]: { ...run, skipped: { ...run.skipped, [stepId]: reason } } },
      };
    }),

  setRunStep: (runId, index) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return { runs: { ...s.runs, [runId]: { ...run, currentStep: Math.max(0, index) } } };
    }),

  toggleCheck: (runId, stepId, idx) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      const arr = [...(run.checks[stepId] ?? [])];
      arr[idx] = !arr[idx];
      return { runs: { ...s.runs, [runId]: { ...run, checks: { ...run.checks, [stepId]: arr } } } };
    }),

  addDeviation: (runId, d) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return { runs: { ...s.runs, [runId]: { ...run, deviations: [...run.deviations, d] } } };
    }),

  addTimer: (runId, t) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      if (run.timers.some((x) => x.id === t.id)) return {};
      const timer: TimerState = { ...t, remainingSec: t.totalSec, running: true, startedAt: Date.now() };
      return { runs: { ...s.runs, [runId]: { ...run, timers: [...run.timers, timer] } } };
    }),

  toggleTimer: (runId, timerId) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return {
        runs: {
          ...s.runs,
          [runId]: {
            ...run,
            timers: run.timers.map((t) => (t.id === timerId ? { ...t, running: !t.running } : t)),
          },
        },
      };
    }),

  extendTimer: (runId, timerId, sec) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return {
        runs: {
          ...s.runs,
          [runId]: {
            ...run,
            timers: run.timers.map((t) =>
              t.id === timerId
                ? { ...t, remainingSec: t.remainingSec + sec, totalSec: t.totalSec + sec }
                : t,
            ),
          },
        },
      };
    }),

  dismissTimer: (runId, timerId) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return {
        runs: { ...s.runs, [runId]: { ...run, timers: run.timers.filter((t) => t.id !== timerId) } },
      };
    }),

  tickTimers: (dtMs) => {
    const s = get();
    // A bench timer runs at wall-clock speed, always (OF-BLD-016 §3.R).
    const dt = dtMs / 1000;
    const finishedTimers: TimerState[] = [];
    const runs = { ...s.runs };
    let changed = false;
    for (const [id, run] of Object.entries(runs)) {
      if (!run.timers.some((t) => t.running && t.remainingSec > 0)) continue;
      changed = true;
      runs[id] = {
        ...run,
        timers: run.timers.map((t) => {
          if (!t.running || t.remainingSec <= 0) return t;
          const remainingSec = Math.max(0, t.remainingSec - dt);
          if (remainingSec === 0) finishedTimers.push({ ...t, remainingSec, running: false });
          return { ...t, remainingSec, running: remainingSec > 0 };
        }),
      };
    }
    if (changed) set({ runs });
    for (const f of finishedTimers) {
      get().toast({ text: `Timer complete — ${f.label}`, kind: 'success' });
    }
  },

  finishRun: (runId) => {
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return {
        runs: { ...s.runs, [runId]: { ...run, finishedAt: Date.now() } },
        activeRunId: s.activeRunId === runId ? null : s.activeRunId,
      };
    });
    const run = get().runs[runId];
    const proto = get().protocols.find((p) => p.id === run?.protocolId);
    if (proto) {
      get().logActivity({
        at: stamp(),
        icon: 'check',
        text: `Run completed — ${proto.title}`,
        href: `#/runbooks/protocols/${proto.id}`,
        provenance: 'user',
      });
    }
  },

  beginProtocol: async (protocol) => {
    const by = reviewerName();
    if (!by) return 'A protocol is kept in a person’s name: give yours first.';
    try {
      const kept = await makeProtocolOnService({ protocol, by });
      set((s) => ({ protocols: [...s.protocols.filter((p) => p.id !== kept.id), kept].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) }));
      return null;
    } catch (e) {
      return e instanceof ProtocolsDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e);
    }
  },

  keepProtocolVersion: async (protocolId, version) => {
    const by = reviewerName();
    if (!by) return 'A version of a protocol is kept in a person’s name: give yours first.';
    try {
      const kept = await keepVersion(protocolId, { version, by });
      // The service answers the protocol whole, the new version its current one.
      set((s) => ({
        protocols: s.protocols.some((p) => p.id === kept.id)
          ? s.protocols.map((p) => (p.id === kept.id ? kept : p))
          : [...s.protocols, kept],
      }));
      return null;
    } catch (e) {
      return e instanceof ProtocolsDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e);
    }
  },

  // ── runbooks (OF-BLD-005 §7, §8) ─────────────────────────────────────

  promoteRunbook: (runbookId) => {
    const s = get();
    const source = s.runbooks.find((r) => r.id === runbookId);
    if (!source || source.kind !== 'research') return null;

    const product = source.productId
      ? s.products.find((p) => p.id === source.productId)
      : undefined;
    // The promoted runbook is one of the project's rows, so its id holds across reloads.
    const id = timeId('rb');

    // The research runbook's own findings become the industrial one's first
    // stage. Promotion carries the answer across; it does not restart the work.
    const carried = stagesOf(source)
      .filter((st) => st.status === 'done' && (st.value || st.detail))
      .map((st) => st.value ?? st.detail)
      .filter(Boolean)
      .join('; ');

    const runbook: Runbook = {
      id,
      kind: 'industrial',
      title: `${product?.name ?? source.title} — process definition`,
      // Nothing runs behind the process stages yet: a draft (OF-BLD-016 §3.R).
      status: 'draft',
      stages: [
        {
          name: 'Research findings',
          status: 'done',
          detail: carried || `Carried from ${source.id}`,
          value: null,
        },
        {
          name: 'Host & construct selection',
          status: 'pending',
          // The host the research runbook names; a product's entry names none.
          detail: source.strainId ? `Starting from ${source.strainId}` : null,
          value: null,
        },
        { name: 'Process train', status: 'queued', detail: null, value: null },
        { name: 'Titre & yield model', status: 'pending', detail: null, value: null },
        { name: 'Equipment & CAPEX', status: 'pending', detail: null, value: null },
        { name: 'Quality spec', status: 'pending', detail: null, value: null },
        {
          name: 'Storage & export',
          status: 'pending',
          detail: 'The cold-chain decision — ambient if the molecule tolerates it',
          value: null,
        },
      ],
      note: `Promoted from ${source.id}. A research runbook that finds something becomes an industrial one in a single action, and the finding travels with it rather than being retyped.`,
      eta: null,
      outputs: [],
      productId: source.productId ?? null,
      progressPct: 0,
      estCostUsd: null,
      strainId: source.strainId ?? null,
      // Promotion carries the research finding across verbatim. It does NOT
      // invent process predictions: the titre and recovery models have not run,
      // so those are measured with `predictionId: null` rather than predicted
      // against a number somebody made up at promotion time. When the process
      // stages do produce predictions, that is a new version — this one is
      // locked, and locked means superseded, not edited.
      predictions: predictionsOf(source).map((p) => ({ ...p, id: `${id}-${p.id}` })),
      measurementSchema: [
        ...measuresOf(source).map((m) => ({
          ...m,
          id: `${id}-${m.id}`,
          predictionId: m.predictionId ? `${id}-${m.predictionId}` : null,
        })),
        {
          id: `${id}-ms-titre`,
          label: 'Titre at harvest',
          unit: 'g/L',
          timepoint: 'harvest',
          predictionId: null,
        },
        {
          id: `${id}-ms-recovery`,
          label: 'Overall recovery',
          unit: '%',
          timepoint: 'post-purification',
          predictionId: null,
        },
      ],
      lockedAt: null,
      lockHash: null,
    };

    set((st) => ({ runbooks: [runbook, ...st.runbooks], adoptedRunbookIds: [...st.adoptedRunbookIds, id] }));
    get().logActivity({
      at: stamp(),
      icon: 'runbook',
      text: `Promoted ${source.title} to an industrial runbook`,
      href: `#/runbooks/${id}`,
      provenance: 'user',
    });
    get().toast({
      text: 'Promoted to an industrial runbook — the research findings came across with it',
      kind: 'success',
      href: `#/runbooks/${id}`,
      hrefLabel: 'Open',
    });
    return id;
  },

  resolveRunbookInput: (runbookId, mode) => {
    set((s) => ({
      runbooks: s.runbooks.map((r) => {
        if (r.id !== runbookId || r.status !== 'blocked_unverified') return r;
        let unblocked = false;
        const stages = stagesOf(r).map((st) => {
          if (st.status === 'blocked') {
            unblocked = true;
            return {
              ...st,
              status: 'running' as const,
              detail:
                mode === 'source'
                  ? 'Source attached — the value now carries a citation and the cascade may consume it'
                  : 'Continuing on an explicit assumption — the value is labelled, and every number downstream of it inherits the label',
            };
          }
          // The stage that was waiting behind the block moves to the queue.
          if (unblocked && st.status === 'pending') {
            unblocked = false;
            return { ...st, status: 'queued' as const };
          }
          return st;
        });
        return { ...r, status: 'running' as const, stages, eta: null };
      }),
    }));

    const r = get().runbooks.find((x) => x.id === runbookId);
    get().logActivity({
      at: stamp(),
      icon: 'runbook',
      text:
        mode === 'source'
          ? `Source attached — ${r?.title ?? runbookId} resumed`
          : `Marked an input an explicit assumption — ${r?.title ?? runbookId} resumed, labelled`,
      href: `#/runbooks/${runbookId}`,
      provenance: 'user',
    });
    get().toast({
      text:
        mode === 'source'
          ? 'Source attached. The cascade may consume the value now.'
          : 'Continuing on a labelled assumption. Everything downstream inherits the label.',
      kind: mode === 'source' ? 'success' : 'warn',
    });
  },

  authoriseRunbookBudget: (runbookId) => {
    set((s) => ({
      runbooks: s.runbooks.map((r) =>
        r.id === runbookId && r.status === 'awaiting_budget'
          ? {
              ...r,
              status: 'running' as const,
              stages: stagesOf(r).map((st, i, stages) =>
                st.status === 'queued' && i === stages.findIndex((x) => x.status === 'queued')
                  ? { ...st, status: 'running' as const }
                  : st,
              ),
            }
          : r,
      ),
    }));
    const r = get().runbooks.find((x) => x.id === runbookId);
    if (!r) return;
    // No timed job: nothing runs behind a runbook's stages yet (OF-BLD-016 §3.R).
    get().logActivity({
      at: stamp(),
      icon: 'runbook',
      text: `Budget authorised — ${r.title} started`,
      href: `#/runbooks/${runbookId}`,
      provenance: 'user',
    });
    get().toast({
      text: `Authorised. Estimated spend ${r.estCostUsd == null ? 'unpriced' : `$${r.estCostUsd}`}.`,
      kind: 'info',
    });
  },

  resolveRunbookReview: (runbookId, verdict) => {
    set((s) => ({
      runbooks: s.runbooks.map((r) =>
        r.id === runbookId && r.status === 'needs_review'
          ? {
              ...r,
              status: 'complete' as const,
              progressPct: 100,
              stages: stagesOf(r).map((st) =>
                st.status === 'review'
                  ? { ...st, status: 'done' as const, detail: `Ruled on by a person — ${verdict}` }
                  : st,
              ),
              outputs: [...outputsOf(r), 'Boundary map', 'Reviewer decision'],
            }
          : r,
      ),
    }));
    const r = get().runbooks.find((x) => x.id === runbookId);
    get().logActivity({
      at: stamp(),
      icon: 'runbook',
      text: `Review recorded on ${r?.title ?? runbookId} — ${verdict}`,
      href: `#/runbooks/${runbookId}`,
      provenance: 'user',
    });
    get().toast({ text: 'Decision recorded against the runbook.', kind: 'success' });
  },

  lockRunbook: (runbookId) => {
    const r = get().runbooks.find((x) => x.id === runbookId);
    if (!r) return;
    if (r.lockedAt) {
      get().toast({ text: 'Already locked — supersede it to change anything.', kind: 'warn' });
      return;
    }
    const predictions = predictionsOf(r);
    if (predictions.length === 0) {
      get().toast({
        text: 'Nothing to lock. A runbook with no predictions has made no claim.',
        kind: 'warn',
      });
      return;
    }
    const lockedAt = new Date().toISOString();
    const lockHash = runbookLockHash(predictions, measuresOf(r));
    set((s) => ({
      runbooks: freezeLocked(
        s.runbooks.map((x) => (x.id === runbookId ? { ...x, lockedAt, lockHash } : x)),
      ),
    }));
    get().logActivity({
      at: stamp(),
      icon: 'runbook',
      text: `Predictions frozen on ${r.title} — ${predictions.length} claim${predictions.length === 1 ? '' : 's'}`,
      href: `#/runbooks/${runbookId}`,
      provenance: 'user',
    });
    get().toast({
      text: `Locked. ${predictions.length} prediction${predictions.length === 1 ? '' : 's'} frozen against hash ${lockHash.slice(0, 8)}.`,
      kind: 'success',
    });
  },

  reviseRunbookPrediction: (runbookId, predictionId, value) => {
    const r = get().runbooks.find((x) => x.id === runbookId);
    if (!r) return false;
    if (r.lockedAt) {
      // The refusal names the way forward, in the house style: a dead end that
      // explains itself is a next step.
      get().toast({
        text: 'Refused — these predictions were frozen before the run. Supersede the runbook to revise them.',
        kind: 'warn',
      });
      return false;
    }
    if (!isFinite(value)) return false;
    set((s) => ({
      runbooks: s.runbooks.map((x) =>
        x.id === runbookId
          ? {
              ...x,
              predictions: predictionsOf(x).map((p) => (p.id === predictionId ? { ...p, value } : p)),
            }
          : x,
      ),
    }));
    return true;
  },

  // OF-BLD-014 §9.2 — a draft becomes a research runbook, unlocked, with the
  // predictions and measures the service wrote. The person reads it and locks
  // it on the runbook's page. Its id is unique across reloads, because the
  // runbook outlives this page in the project's rows.
  adoptRunbookDraft: (draft) => {
    const id = `rb-draft-${Date.now().toString(36)}-${nextId('d').slice(2)}`;
    // The draft's predictions and measures enter the runbook as the service
    // wrote them, every field present or left out and every null as it
    // arrived, since lock.ts and runbook_lock.py read a field left out and a
    // null apart. The draft and the runbook are the service's generated types.
    const assay = structuredClone({ predictions: draft.predictions, measurementSchema: draft.measures });
    const runbook: Runbook = {
      id,
      kind: 'research',
      title: draft.title,
      status: 'draft',
      stages: [],
      note: 'Drafted by Postdoc from the evidence its tools returned; every value and interval was written by the service from the artifacts and records each prediction names. Read it, then lock it.',
      eta: null,
      outputs: [],
      productId: draft.productId || null,
      progressPct: 0,
      estCostUsd: null,
      strainId: draft.strainId || null,
      ...assay,
      lockedAt: null,
      lockHash: null,
    };
    set((st) => ({ runbooks: [runbook, ...st.runbooks], adoptedRunbookIds: [...st.adoptedRunbookIds, id] }));
    get().logActivity({ at: stamp(), icon: 'runbook', text: `Runbook drafted by Postdoc adopted: ${draft.title}`, href: `#/runbooks/${id}`, provenance: 'user' });
    return id;
  },

  supersedeRunbook: (runbookId) => {
    const s = get();
    const source = s.runbooks.find((x) => x.id === runbookId);
    if (!source) return null;
    // The revision is one of the project's rows, so its id holds across reloads.
    const id = timeId('rb');
    const revision: Runbook = {
      ...structuredClone({ ...source, predictions: source.predictions, measurementSchema: source.measurementSchema }),
      id,
      title: `${source.title} — revised`,
      status: 'draft',
      progressPct: 0,
      eta: null,
      outputs: [],
      note: `Supersedes ${source.id}, whose predictions were frozen on ${source.lockedAt?.slice(0, 10) ?? 'an unknown date'}. The original is left exactly as it was: a locked runbook is replaced, never rewritten, so the record of what was actually predicted survives the revision.`,
      lockedAt: null,
      lockHash: null,
    };
    set((st) => ({ runbooks: [revision, ...st.runbooks], adoptedRunbookIds: [...st.adoptedRunbookIds, id] }));
    get().logActivity({
      at: stamp(),
      icon: 'runbook',
      text: `${source.title} superseded — predictions editable again in the revision`,
      href: `#/runbooks/${id}`,
      provenance: 'user',
    });
    get().toast({
      text: 'Revision opened. The locked original is untouched.',
      kind: 'info',
      href: `#/runbooks/${id}`,
      hrefLabel: 'Open',
    });
    return id;
  },

  // ── deposition (OF-BLD-006 §4) ───────────────────────────────────────

  openDeposition: (runbookId, protocolId, scale) => {
    const s = get();
    const protocol = protocolId === null ? null : s.protocols.find((p) => p.id === protocolId);
    if (protocol === undefined) return null;
    // The readings alone are measurements a run may rest on, and a
    // measurement names the person who took it (measurements.py), so they
    // wait for a person's name, which the bench asks for.
    if (protocol === null && !reviewerName()) return null;
    // A reading's id names it for good (`<deposition id>/<entry id>`, the ref
    // a measurement origin carries), so a deposition's id holds across reloads.
    const depositionId = timeId('dep');
    const deposition: Deposition = {
      id: depositionId,
      runbookId,
      protocolId: protocol?.id ?? null,
      // OF-BLD-013 §2 — Guild's acting person, when the ledger has one who
      // holds skills.
      operatorId: runOperatorDefault(s),
      startedAt: new Date().toISOString(),
      closedAt: null,
      state: 'staged',
      entries: [],
      observations: [],
      reconciliation: null,
    };
    // Its first write names who deposits it (decidedBy), which the service keeps as its maker.
    const maker = { [depositionId]: decidedBy() };
    if (protocol === null) {
      set((st) => ({ depositions: [deposition, ...st.depositions], depositedBy: { ...st.depositedBy, ...maker } }));
      const runbook = s.runbooks.find((r) => r.id === runbookId);
      get().logActivity({
        at: stamp(),
        icon: 'run',
        text: `Deposition staged — readings against ${runbook?.title ?? runbookId}`,
        href: `#/runbooks/depositions/${depositionId}/bench`,
        provenance: 'user',
      });
      return { depositionId, runId: null };
    }
    const runId = s.startRun(protocol.id, protocol.currentVersion, scale);
    set((st) => ({
      depositions: [deposition, ...st.depositions],
      depositedBy: { ...st.depositedBy, ...maker },
      runs: { ...st.runs, [runId]: { ...st.runs[runId], depositionId } },
    }));
    get().logActivity({
      at: stamp(),
      icon: 'run',
      text: `Deposition staged — ${protocol.title}`,
      href: `#/runbooks/protocols/${protocol.id}/run/${runId}`,
      provenance: 'user',
    });
    return { depositionId, runId };
  },

  beginDeposition: (depositionId) =>
    set((s) => ({
      depositions: s.depositions.map((d) =>
        d.id === depositionId && d.state === 'staged' ? { ...d, state: 'running' } : d,
      ),
    })),

  captureDeposition: (depositionId, stepId, raw, match) => {
    const at = new Date().toISOString();
    set((s) => ({
      depositions: s.depositions.map((d) => {
        if (d.id !== depositionId || d.state === 'closed') return d;
        if (match) {
          return {
            ...d,
            entries: [
              ...d.entries,
              {
                id: timeId('de'),
                measureId: match.measureId,
                stepId,
                at,
                value: match.value,
                unit: match.unit,
                raw,
                // Numbers entering the schema wait for a read-back (§4.4).
                confirmed: false,
              },
            ],
          };
        }
        // Everything the schema has no field for. This is the point: an
        // unexpected result has no column waiting for it, by definition.
        return {
          ...d,
          observations: [
            ...d.observations,
            { id: timeId('ob'), stepId, at, raw, structured: null },
          ],
        };
      }),
    }));
  },

  confirmEntry: (depositionId, entryId) =>
    set((s) => ({
      depositions: s.depositions.map((d) =>
        d.id === depositionId
          ? {
              ...d,
              entries: d.entries.map((e) => (e.id === entryId ? { ...e, confirmed: true } : e)),
            }
          : d,
      ),
    })),

  amendEntry: (depositionId, entryId, value) => {
    // Append-only: the mis-parse stays in the record with its raw text, and the
    // correction arrives as a new entry against the same measure. Overwriting
    // would destroy the evidence that the parse was ever wrong.
    const at = new Date().toISOString();
    set((s) => ({
      depositions: s.depositions.map((d) => {
        if (d.id !== depositionId || d.state === 'closed') return d;
        const original = d.entries.find((e) => e.id === entryId);
        if (!original) return d;
        const id = timeId('de');
        // A correction is the same reading: it keeps the time the reading was
        // taken (`at`, the time a measurement names) and its sample time
        // (§7.1), and says when it was corrected.
        const t = d.sampleTimes?.[entryId];
        return {
          ...d,
          ...(t !== undefined ? { sampleTimes: { ...d.sampleTimes, [id]: t } } : {}),
          entries: [...d.entries, correctionOf(original, id, value, at)],
        };
      }),
    }));
  },

  setSampleTime: (depositionId, entryId, hours) =>
    set((s) => ({
      depositions: s.depositions.map((d) => {
        // A closed deposition keeps the sample times it closed with (the
        // service refuses a change, project_state.py).
        if (d.id !== depositionId || d.state === 'closed') return d;
        const times = { ...(d.sampleTimes ?? {}) };
        if (hours === null || !Number.isFinite(hours)) delete times[entryId];
        else times[entryId] = hours;
        return { ...d, sampleTimes: times };
      }),
    })),

  setSeriesRole: (depositionId, measureId, role) =>
    set((s) => ({
      depositions: s.depositions.map((d) => {
        if (d.id !== depositionId) return d;
        const roles = { ...(d.seriesRoles ?? {}) };
        if (role === null) delete roles[measureId];
        else roles[measureId] = role;
        return { ...d, seriesRoles: roles };
      }),
    })),

  attachReadings: (depositionId, csv) => {
    let attached = 0;
    let kept = 0;
    set((s) => ({
      depositions: s.depositions.map((d) => {
        // Closing stops new readings, as it stops the bench's.
        if (d.id !== depositionId || d.state !== 'running') return d;
        const rb = s.runbooks.find((r) => r.id === d.runbookId);
        const schema = rb?.measurementSchema ?? [];
        const { rows, unreadable } = parseReadingsCsv(csv);
        const at = new Date().toISOString();
        const entries = [...d.entries];
        const observations = [...d.observations];
        const times = { ...(d.sampleTimes ?? {}) };
        for (const row of rows) {
          const measureId = placeRow(row, schema);
          if (measureId) {
            const id = timeId('de');
            entries.push({ id, measureId, stepId: 'attached', at, value: row.value, unit: row.unit, raw: row.line, confirmed: false });
            times[id] = row.time;
            attached += 1;
          } else {
            observations.push({ id: timeId('ob'), stepId: 'attached', at, raw: row.line, structured: null });
            kept += 1;
          }
        }
        for (const line of unreadable) {
          observations.push({ id: timeId('ob'), stepId: 'attached', at, raw: line, structured: null });
          kept += 1;
        }
        return { ...d, entries, observations, sampleTimes: times };
      }),
    }));
    return { attached, kept };
  },

  structureObservation: (depositionId, observationId, structured) =>
    set((s) => ({
      depositions: s.depositions.map((d) =>
        d.id === depositionId
          ? {
              ...d,
              // `raw` is untouched. `structured` is derived and can be
              // re-derived; raw is its provenance.
              observations: d.observations.map((o) =>
                o.id === observationId ? { ...o, structured } : o,
              ),
            }
          : d,
      ),
    })),

  closeDeposition: (depositionId) => {
    set((s) => ({
      depositions: s.depositions.map((d) =>
        d.id === depositionId
          ? { ...d, state: 'closed' as const, closedAt: new Date().toISOString() }
          : d,
      ),
    }));
    const d = get().depositions.find((x) => x.id === depositionId);
    get().logActivity({
      at: stamp(),
      icon: 'check',
      text: `Deposition closed — ${d?.entries.length ?? 0} measured, ${d?.observations.length ?? 0} observed`,
      href: `#/runbooks/depositions/${depositionId}`,
      provenance: 'user',
    });
  },

  resumeDeposition: (depositionId, scale) => {
    const s = get();
    const d = s.depositions.find((x) => x.id === depositionId);
    if (!d || d.protocolId === null || d.state === 'closed') return null;
    const live = liveRunOf(s.runs, depositionId);
    if (live) {
      set({ activeRunId: live.id });
      return live.id;
    }
    const protocol = s.protocols.find((p) => p.id === d.protocolId);
    if (!protocol) return null;
    const steps = protocol.versions.find((v) => v.version === protocol.currentVersion)?.steps ?? [];
    const runId = s.startRun(protocol.id, protocol.currentVersion, Number.isFinite(scale) && scale > 0 ? scale : 1);
    const began = Date.parse(d.startedAt);
    const at = latestStepOf(d);
    set((st) => ({
      runs: {
        ...st.runs,
        [runId]: {
          ...st.runs[runId],
          depositionId,
          startedAt: Number.isFinite(began) ? began : st.runs[runId].startedAt,
          currentStep: Math.max(0, at === null ? 0 : steps.findIndex((x) => x.id === at)),
        },
      },
    }));
    // The operator the deposition names performs on; one that names nobody takes whoever is signing.
    get().setRunOperator(runId, d.operatorId ?? get().runs[runId].operatorId ?? null);
    get().logActivity({
      at: stamp(),
      icon: 'run',
      text: `Deposition taken up — ${protocol.title}`,
      href: `#/runbooks/depositions/${depositionId}`,
      provenance: 'user',
    });
    return runId;
  },

  // ── scenarios ────────────────────────────────────────────────────────
  togglePin: (id) =>
    set((s) => ({
      scenarios: s.scenarios.map((sc) => (sc.id === id ? { ...sc, pinned: !sc.pinned } : sc)),
    })),

  duplicateScenario: (id) => {
    const s = get();
    const src = s.scenarios.find((x) => x.id === id);
    if (!src) return id;
    // A copy of a scenario is a scenario of the project (alpha 2.2 D9): a
    // time-based id, its flowsheet and parts the source's, and no run of its
    // own yet (OF-BLD-019 D6).
    return get().createScenario(
      src.flowsheetId ?? src.modelId,
      `${src.name} (copy)`,
      src.vessel && src.trainRun ? { vessel: src.vessel, trainRun: src.trainRun } : null,
    );
  },

  // OF-BLD-019 §3.1 (D5, D6) — New scenario makes a `biosteam` scenario and
  // nothing else. Its id is time-based, because nextId restarts on a reload
  // and this outlives one (as adopted runbooks and Live conversations do).
  // It holds no input value: the service binds records, and a named person
  // types an assumption on its page, kept as an override of its scope
  // (`proforma:<id>`).
  createScenario: (flowsheetId, name, parts) => {
    const id = timeId('sc');
    const made: Scenario = {
      id,
      modelId: flowsheetId,
      flowsheetId,
      kind: 'biosteam',
      name: name.trim() || flowsheetId,
      description: '',
      product: '',
      pinned: false,
      // OF-BLD-020 §6.1: what a scenario on custom_train_v1 is built from.
      ...(parts ? { vessel: parts.vessel, trainRun: parts.trainRun } : {}),
      lastRunId: null,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({ scenarios: [...s.scenarios, made] }));
    return id;
  },

  recordScenarioRun: (id, artifactId) =>
    set((s) => ({
      scenarios: s.scenarios.map((sc) => (sc.id === id ? { ...sc, lastRunId: artifactId } : sc)),
    })),

  // ── Postdoc ──────────────────────────────────────────────────────────
  // Live conversations take time-based ids, because nextId restarts on a
  // reload and these outlive one (the same reason adopted runbooks do).
  startLiveConversation: (title) => {
    const id = timeId('lc');
    const conversation: LiveConversation = { id, title, startedAt: new Date().toISOString(), turns: [] };
    set((s) => ({ liveConversations: [conversation, ...s.liveConversations] }));
    return id;
  },

  addLiveTurn: (conversationId, turn) =>
    set((s) => ({
      liveConversations: s.liveConversations.map((c) =>
        c.id === conversationId ? { ...c, turns: [...c.turns, turn] } : c,
      ),
    })),

  patchLiveTurn: (conversationId, turnId, { step, ...patch }) =>
    set((s) => ({
      liveConversations: s.liveConversations.map((c) =>
        c.id !== conversationId
          ? c
          : {
              ...c,
              turns: c.turns.map((t) =>
                t.id !== turnId ? t : { ...t, ...patch, steps: step ? [...t.steps, step] : (patch.steps ?? t.steps) },
              ),
            },
      ),
    })),

  dropLiveConversation: (conversationId) =>
    set((s) => ({ liveConversations: s.liveConversations.filter((c) => c.id !== conversationId) })),

  dropLiveTurn: (conversationId, turnId) =>
    set((s) => ({
      liveConversations: s.liveConversations.flatMap((c) => {
        if (c.id !== conversationId) return [c];
        const turns = c.turns.filter((t) => t.id !== turnId);
        return turns.length ? [{ ...c, turns }] : [];
      }),
    })),

  // ── pins and saved views of a flowsheet's sheet ──────────────────────
  keepPin: (pin) =>
    set((s) => ({ pins: s.pins.some((p) => p.id === pin.id) ? s.pins.map((p) => (p.id === pin.id ? pin : p)) : [...s.pins, pin] })),
  dropPin: (id) => set((s) => ({ pins: s.pins.filter((p) => p.id !== id) })),
  keepContext: (record) =>
    set((s) => ({ contexts: s.contexts.some((c) => c.id === record.id) ? s.contexts.map((c) => (c.id === record.id ? record : c)) : [...s.contexts, record] })),
  dropContext: (id) => set((s) => ({ contexts: s.contexts.filter((c) => c.id !== id) })),

  // ── Proforma's assumptions (OF-BLD-014 §8.4) ──────────────────────────
  // A typed value carries the person and the day; the service refuses one
  // without a name, so the screen asks for a reviewer name first. Since
  // OF-BLD-020 §2.1 an assumption is the override its scenario's scope
  // holds for the input, and proformaAssumptions is read from the overrides.
  setProformaAssumption: (scenarioId, a) => get().setOverride(overrideOfAssumption(scenarioId, a)),
  clearProformaAssumption: (scenarioId, key) => get().clearOverride(proformaScope(scenarioId), key),

  // ── the parameter panel's overrides (OF-BLD-020 §2.1, D3) ─────────────
  // A person's change, under their name, by scope and key: one a parameter.
  // Reset to source removes it. proformaAssumptions follows every write.
  setOverride: (o) =>
    set((s) => {
      const parameterOverrides = {
        ...s.parameterOverrides,
        [o.scope]: [...(s.parameterOverrides[o.scope] ?? []).filter((x) => x.key !== o.key), o],
      };
      return { parameterOverrides, proformaAssumptions: assumptionsFromOverrides(parameterOverrides) };
    }),
  clearOverride: (scope, key) =>
    set((s) => {
      const parameterOverrides = {
        ...s.parameterOverrides,
        [scope]: (s.parameterOverrides[scope] ?? []).filter((x) => x.key !== key),
      };
      return { parameterOverrides, proformaAssumptions: assumptionsFromOverrides(parameterOverrides) };
    }),

  // ── pureOS's trains built here (OF-BLD-020 §5.3, D9) ───────────────────
  // Saved whole, by id, with when and by whom; the Builder sends the train
  // with every value its panels hold laid in (lib/pureos.trainSpecOf).
  saveTrain: (train, by) =>
    set((s) => ({ trainsMade: { ...s.trainsMade, [train.id]: { train: structuredClone(train), savedAt: new Date().toISOString(), by } } })),

  // ── Proforma's fermOS fits (OF-BLD-019 §5.1, D10) ─────────────────────
  // A person picks the fit; the browser keeps which artifact feeds which
  // input and nothing else: every value is the service's, from the artifact.
  setProformaFits: (scenarioId, fits) =>
    set((s) => ({ proformaFits: { ...s.proformaFits, [scenarioId]: { ...(s.proformaFits[scenarioId] ?? {}), ...fits } } })),
  clearProformaFit: (scenarioId, key) =>
    set((s) => {
      const kept = key ? Object.fromEntries(Object.entries(s.proformaFits[scenarioId] ?? {}).filter(([k]) => k !== key)) : {};
      return { proformaFits: { ...s.proformaFits, [scenarioId]: kept } };
    }),

  // ── misc ─────────────────────────────────────────────────────────────
  logActivity: (e) => set((s) => ({ activity: [e, ...s.activity].slice(0, 40) })),

  logExport: (name, rows) =>
    set((s) => ({ exports: [{ name, at: stamp(), rows }, ...s.exports].slice(0, 30) })),

  reconcileDeposition: (depositionId, outcome, note) => {
    const s = get();
    const d = s.depositions.find((x) => x.id === depositionId);
    if (!d) return;
    const runbook = s.runbooks.find((r) => r.id === d.runbookId);
    if (!runbook) return;
    const deltas = computeDeltas(d, runbook);
    const at = new Date().toISOString();

    // The run's deviations travel with the evidence. A number measured during
    // a run that went sideways is still a number, but it is not the same
    // number as one measured during a clean run, and stripping that context is
    // how a single result quietly becomes a global truth.
    const run = Object.values(s.runs).find((r) => r.depositionId === depositionId);
    const deviations = (run?.deviations ?? []).map((x) => x.text);

    const evidence: MeasuredEvidence[] = deltas.map((delta) => ({
      id: timeId('me'),
      depositionId,
      runbookId: runbook.id,
      productId: runbook.productId ?? null,
      predictionId: delta.predictionId,
      label: delta.label,
      value: delta.observed,
      unit: delta.unit,
      provenance: 'measured',
      conditions: {
        protocolId: d.protocolId,
        scale: run?.scale ?? 1,
        strainId: runbook.strainId ?? null,
      },
      deviations,
      confirmed: delta.confirmed,
      at,
    }));

    set((st) => ({
      depositions: st.depositions.map((x) =>
        x.id === depositionId
          ? {
              ...x,
              reconciliation: {
                at,
                outcome,
                deltas: deltas.map((delta) => ({
                  predictionId: delta.predictionId,
                  predicted: delta.predicted,
                  observed: delta.observed,
                  unit: delta.unit,
                  pctDelta: delta.pctDelta,
                })),
                note,
              },
            }
          : x,
      ),
      measuredEvidence: [...evidence, ...st.measuredEvidence],
    }));

    get().logActivity({
      at: stamp(),
      icon: 'check',
      text: `Reconciled — ${outcome}, ${evidence.length} measured value${evidence.length === 1 ? '' : 's'} released as evidence`,
      href: `#/runbooks/depositions/${depositionId}`,
      provenance: 'measured',
    });
    get().toast({
      text:
        outcome === 'refuted'
          ? 'Recorded as refuted. That is the useful one — it is ground truth about the model.'
          : outcome === 'inconclusive'
            ? 'Recorded as inconclusive. The hit rate stays honest because of entries like this.'
            : 'Recorded as confirmed.',
      kind: outcome === 'refuted' ? 'warn' : 'success',
    });
  },

  hydrateDurable: async () => {
    const snap = await loadDurable(get().projectId);
    if (!snap) {
      set({ durableReady: durableAvailable(), guildHydrated: true });
      if (get().serviceUp) void get().syncGuild();
      return;
    }
    get().applyDurable(snap);
  },

  // The apply half of hydrate, on a snapshot already read (§9.2).
  applyDurable: (snap) => {
    set((s) => {
      // Review decisions are re-applied over the records rather than
      // replacing them, so a new extraction brings new records without
      // discarding what a reviewer already decided.
      const decisionAt = { ...s.decisionAt };
      // This project's decisions alone, by record: another project's on a record of the same id is that project's.
      const ours = decisionsIn(snap, s.projectId);
      const records = s.records.map((r) => {
        const d = ours[r.id];
        if (!d) return r;
        // §7.3 — the service may already have applied its decision for this
        // record; the later of the two wins. The decision's own `at` when the
        // snapshot carries one, the snapshot's savedAt for older snapshots.
        const madeAt = d.at ?? snap.savedAt;
        const server = s.overlay?.records[r.id];
        if (server && server.at > madeAt) return r;
        decisionAt[r.id] = madeAt;
        return applyDecision(r, d);
      });
      return {
        records,
        // The project rows still owed to the service, and the rows this
        // browser kept itself before alpha 2.0, carried to the open project
        // when its rows load (hydrateProjectState).
        stateOutbox: enqueue(snap.outbox ?? [], s.stateOutbox, mayHaveLanded),
        stateLegacy: legacyStateOf(snap),
        durableReady: durableAvailable(),
        // This project's decisions alone (a decision saved before decisions named their project is this page's).
        durableReview: { savedAt: snap.savedAt, decisions: ours },
        decisionAt,
        // Older snapshots predate the field; an unnamed reviewer is the
        // same as one who has not said yet (OF-BLD-012.1 F2).
        // A name given before this browser's store was read stands.
        reviewer: get().reviewer.trim() || (snap.reviewerName ?? ''),
        // OF-BLD-016 §2.1 — older snapshots predate the switch; the current
        // position (off unless changed since load) stands.
        // OF-BLD-013 §1.3 — what Guild's ledger still owes the service, laid
        // beside the ledger the page holds. Older snapshots predate the field.
        // Each project's ledger is its own: the page takes the block of the project it has open (owedGuild).
        guild: owedLedger(s.guild, owedGuild(snap, s.projectId)?.ledger),
        guildPending: owedGuild(snap, s.projectId)?.pending ?? [],
        guildPendingWithdrawals: owedGuild(snap, s.projectId)?.withdrawals ?? [],
        guildActingId: owedGuild(snap, s.projectId)?.actingId ?? s.guildActingId,
        guildHydrated: true,
        // A lesson shows finished from the ledger's entries (alpha 2.2 E.12): an
        // older snapshot's lessons finished here are left where they lie, and the
        // next save leaves them out.
      };
    });
    if (get().serviceUp) void get().syncGuild();
    // Both sides are known once the overlay is in too; whichever hydrate
    // finishes second pushes the browser's later decisions to the service.
    if (get().serviceUp && get().overlay) void get().syncDecisions();
  },

  // ── service overlay (OF-BLD-012 §2.1) ─────────────────────────────────

  applyOverlay: (overlay) => {
    set((s) => {
      const merged: Overlay = {
        papers: { ...(s.overlay?.papers ?? {}), ...overlay.papers },
        records: { ...(s.overlay?.records ?? {}), ...overlay.records },
        // F3 — a list REPLACES, whatever its length. The service always
        // sends the full list, so an empty one means the extractor produced
        // nothing; only null means "not supplied". Before F3 the two were
        // indistinguishable and a cleared cache left stale candidates on
        // screen until a reload.
        candidates: overlay.candidates ?? s.overlay?.candidates ?? [],
        runs: overlay.runs ?? s.overlay?.runs ?? [],
      };
      const currentCandidates = merged.candidates ?? [];
      const currentRuns = merged.runs ?? [];
      // Papers, runs, decisions and new records. A decision here came through
      // `biorepo.write` on the service (§2.3); this is the only other place a
      // record's status moves, and only to what the service already stored.
      // The documents the project holds (ADR-002) are papers made from the
      // overlay, all of them every time: the service sends the project's
      // whole set, so a paper the last project held and this one does not
      // leaves with it.
      const papers = Object.entries(overlay.papers).map(([id, o]) => paperOf(id, o));
      // §6.4 — Witness reads runs from the store, and the overlay is where
      // they come from: an overlay run replaces one of the same id, and a run
      // the overlay does not carry stays.
      const runOutputs = currentRuns.length
        ? [...s.runOutputs.filter((r) => !currentRuns.some((o) => o.run === r.run)), ...currentRuns]
        : s.runOutputs;

      // §7.3 — the service's decisions, over the records. The later of the
      // service's and this browser's wins, judged against the time of the
      // decision currently on the record — the live one, not the snapshot
      // this session loaded with, so a decision made a minute ago is not
      // overwritten by an older server one a fetch or an extraction brings
      // back. A server decision applied here takes its own `at`, so the
      // Durable tier persists it as the server's and never re-posts it.
      const decisionAt = { ...s.decisionAt };
      const decide = (r: ExtractionRecord): ExtractionRecord => {
        const d = merged.records[r.id];
        if (!d) return r;
        const mine = decisionAt[r.id];
        if (mine && mine > d.at) return r;
        decisionAt[r.id] = d.at;
        return applyDecision(r, d);
      };
      // §7.3 — the project's candidates join the records as unverified
      // records extracted by claude-1. Idempotent: a candidate already here is
      // not added twice, and a Durable decision on one that just arrived is
      // applied to it.
      const local = s.durableReview;
      const present = new Set(s.records.map((r) => r.id));
      const arrivingIds: string[] = [];
      // A candidate whose field the ontology does not name stays out of the
      // records (`recordOf`); `applyOverlay` names it below.
      const arriving: ExtractionRecord[] = currentCandidates
        .filter((c) => !present.has(c.id))
        .flatMap((c) => {
          const entering = recordOf(c);
          if (!entering) return [];
          arrivingIds.push(c.id);
          const record = stampOriginal(entering);
          const mine = local?.decisions[c.id];
          if (!mine) return [record];
          decisionAt[c.id] = mine.at ?? local!.savedAt;
          return [applyDecision(record, mine)];
        });
      // F3 — what happens to the records earlier candidates became. A
      // candidate nobody decided on is the extractor's current opinion, and
      // goes when the opinion does. One a reviewer decided is a DECISION, and
      // a decision does not evaporate because a re-extraction stopped
      // producing the sentence: it stays, marked, so the card can say so.
      // Only meaningful when a list actually arrived.
      const stillExtracted = new Set(currentCandidates.map((c) => c.id));
      const wasDecided = (id: string) =>
        !!decisionAt[id] || !!merged.records[id] || !!local?.decisions[id];
      const surviving =
        overlay.candidates === null || overlay.candidates === undefined
          ? s.records
          : s.records.filter((r) => stillExtracted.has(r.id) || wasDecided(r.id));
      const records = [...surviving, ...arriving]
        .map(decide)
        .map((r) => (overlay.candidates == null ? r : { ...r, absentFromRun: stillExtracted.has(r.id) ? undefined : true }));
      // New records still undecided join an open review queue after
      // everything already in it (§7.3). A queue seeded before the overlay
      // arrived would otherwise never see them.
      const queued = new Set(s.reviewQueue);
      const arrived = new Set(arrivingIds);
      const joining = records
        .filter((r) => arrived.has(r.id) && r.status === 'unverified' && !r.gold && !queued.has(r.id))
        .map((r) => r.id);
      // A record that is gone is gone from the queue too; a reviewer should
      // not be shown a card for a sentence the extractor no longer reads.
      const alive = new Set(records.map((r) => r.id));
      const kept = s.reviewQueue.filter((id) => alive.has(id));
      const reviewQueue = kept.length && joining.length ? [...kept, ...joining] : kept;
      // The index follows the RECORD, not the position: a reviewer on card
      // four of six whose first three cards just went is on card one of
      // three, and one whose own card went lands on the next survivor —
      // never on a different card at the same number, never past the end.
      const under = s.reviewQueue[s.reviewIndex];
      const reviewIndex =
        under !== undefined && alive.has(under)
          ? reviewQueue.indexOf(under)
          : Math.min(s.reviewQueue.slice(0, s.reviewIndex).filter((id) => alive.has(id)).length, reviewQueue.length);
      return { overlay: merged, papers, runOutputs, records, reviewQueue, reviewIndex, decisionAt };
    });
    // A candidate on a field the ontology does not name stays out of the
    // records, and the page names it once in its activity, as it names a kept
    // row it cannot read.
    const unread = (overlay.candidates ?? []).filter((c) => !isFieldId(c.field) && !unreadCandidates.has(c.id));
    if (unread.length === 0) return;
    for (const c of unread) unreadCandidates.add(c.id);
    const n = unread.length;
    const fields = [...new Set(unread.map((c) => c.field))];
    const said = `The service sent ${n} candidate${n === 1 ? '' : 's'} on ${fields.length === 1 ? 'a field' : 'fields'} this page's ontology does not name (${fields.join(', ')}), so this page leaves ${n === 1 ? 'it' : 'them'} out of its records`;
    get().logActivity({ at: stamp(), icon: 'alert', text: said, href: '#/intake', provenance: 'user' });
    get().toast({ text: `${said}.`, kind: 'warn' });
  },

  hydrateOverlay: async () => {
    // The overlay acts in one project: with none open there is nothing to load.
    if (!get().projectId) return;
    const got = await loadOverlay();
    if ('down' in got) {
      set({ serviceUp: false });
      return;
    }
    if ('refused' in got) {
      set({ serviceUp: true, overlayProblem: got.refused });
      return;
    }
    set({ serviceUp: true, overlayProblem: null });
    get().applyOverlay(got.overlay);
    if (get().durableReview) void get().syncDecisions();
    if (get().guildHydrated) void get().syncGuild();
  },

  focusReview: (recordId) => {
    const s = get();
    const at = s.reviewQueue.indexOf(recordId);
    if (at >= 0) {
      set({ reviewIndex: at });
      return;
    }
    if (!s.records.some((r) => r.id === recordId)) return;
    // Not in the current queue — already decided, or no queue yet. Put it in
    // front and the rest of the unverified records behind it.
    const rest = s.records
      .filter((r) => r.status === 'unverified' && r.id !== recordId)
      .map((r) => r.id);
    get().startReview([recordId, ...rest]);
  },

  syncDecisions: async () => {
    // The Durable tier is the offline cache (§7.3): a decision made with the
    // service down reaches it here, the next time both are known. Later
    // wins in both directions — a server decision newer than the browser's
    // was already applied over it, and is left alone.
    const s = get();
    const local = s.durableReview;
    if (!local || !s.overlay || !s.serviceUp) return;
    const epoch = stateEpoch;
    const pending: ReviewDecision[] = [];
    let kept = 0;
    let unsigned = 0;
    for (const [id, mine] of Object.entries(local.decisions)) {
      // Another project's decision is sent by a page open on that project.
      if (mine.project && mine.project !== s.projectId) continue;
      const madeAt = s.decisionAt[id] ?? mine.at ?? local.savedAt;
      const server = s.overlay.records[id];
      if (server && server.at >= madeAt) {
        // The service has this one, or a newer one: the next save leaves it out of the snapshot.
        holdDecision(id, mine, local.savedAt);
        continue;
      }
      if (s.refusedDecisions[id]) continue; // refused this session; the record has not changed since
      const record = s.records.find((r) => r.id === id);
      if (!record) continue; // a candidate not in this overlay; nothing to post it about
      // A held decision is signed by the reviewer who made it. One held with
      // no name on it (a correction made before an edit needed a name) stays
      // in this browser and is never sent under whoever sets a name next; an
      // undo decides nothing and is signed by whoever is reviewing now.
      const signer = mine.reviewer?.trim() || (withdraws(mine) ? reviewerName() : null);
      if (!signer) {
        unsigned++;
        continue;
      }
      // What the service would refuse is not posted, and not posted again on
      // every load: an accept on an unfetched paper stays this browser's.
      const paper = s.papers.find((p) => p.id === record.paperId);
      if (writeRefusal(actionOf(record), record, paper, true, signer)) {
        kept++;
        continue;
      }
      pending.push(decisionOf(record, reanchoredSpan(record), madeAt, signer));
    }
    if (unsigned && !unsignedSaid) {
      unsignedSaid = true;
      get().toast({
        text:
          `${unsigned} review decision${unsigned === 1 ? ' was' : 's were'} made in this browser with no reviewer name, ` +
          `and ${unsigned === 1 ? 'it is' : 'they are'} kept here unsent: the project records who decided what. ` +
          'Make the decision again under your name to send it.',
        kind: 'warn',
      });
    }
    for (const d of pending) {
      // A clear of this browser's data while the sync runs ends it: nothing more is sent.
      if (epoch !== stateEpoch) return;
      await get().postReviewDecision(d);
    }
    if (pending.length || kept) {
      get().logActivity({
        at: stamp(),
        icon: 'upload',
        text:
          `${pending.length} review decision${pending.length === 1 ? '' : 's'} made offline sent to the service` +
          (kept ? `; ${kept} kept in this browser only (the service would refuse them — documents the project does not hold, or holds no text for)` : ''),
        href: '#/guild',
        provenance: 'user',
      });
    }
  },

  postReviewDecision: async (decision) => {
    try {
      const stored = await postDecision(decision);
      set((s) => {
        const { [stored.recordId]: _refused, ...refusedDecisions } = s.refusedDecisions;
        return {
          overlay: s.overlay
            ? { ...s.overlay, records: { ...s.overlay.records, [stored.recordId]: stored } }
            : s.overlay,
          refusedDecisions,
        };
      });
    } catch (e) {
      if (e instanceof DecisionRefused) {
        // The service said no and said why. The browser's decision stands in
        // the Durable tier; the reviewer hears the rule, and nothing is
        // repaired on either side. Remembered, so it is not posted again
        // until the record changes.
        set((s) => ({ refusedDecisions: { ...s.refusedDecisions, [decision.recordId]: e.rule } }));
        get().toast({ text: `${decision.recordId} — the service refused this decision (${e.rule}): ${e.why}`, kind: 'error' });
        get().logActivity({
          at: stamp(),
          icon: 'flag',
          text: `biorepo.write refused ${decision.recordId} on rule ‘${e.rule}’ — ${e.why}`,
          href: '#/guild',
          provenance: 'user',
        });
        return;
      }
      if (e instanceof IntakeDown) {
        set({ serviceUp: false });
        get().toast({
          text: `${e.message} The decision on ${decision.recordId} waits in this browser and is sent when the project next loads with the service answering.`,
          kind: 'error',
        });
        return;
      }
      throw e;
    }
  },

  // ── Guild (OF-BLD-013 §1.3) ─────────────────────────────────────────
  //
  // Every write is applied here first, then posted. The service stores it or
  // refuses it with a rule: a refusal takes the write back out and says why;
  // no service keeps it, marked pending, for `syncGuild` to post later.

  guildAddPerson: async (input) => {
    const s = get();
    const ledger = s.guild;
    const person: GuildPerson = {
      id: personIdFor(input.name, ledger.people.map((p) => p.id)),
      name: input.name.trim(),
      title: input.title.trim(),
      role: input.role,
      joinedAt: input.joinedAt,
      active: true,
      addedBy: ledger.people.length === 0 ? null : actingIdOf(s),
      addedAt: new Date().toISOString(),
    };
    set({ guild: { ...s.guild, people: [...s.guild.people, person] } });
    if (ledger.people.length === 0 && !s.guildActingId) set({ guildActingId: person.id });
    return guildPost(set, get, person.id, () => postPerson(person), (stored) => ({
      guild: { ...get().guild, people: get().guild.people.map((p) => (p.id === person.id ? stored : p)) },
    }), () => ({ guild: { ...get().guild, people: get().guild.people.filter((p) => p.id !== person.id) } }), person);
  },

  guildUpdatePerson: async (person) => {
    const s = get();
    const changed: GuildPerson = { ...person, updatedBy: actingIdOf(s), updatedAt: new Date().toISOString() };
    const before = s.guild.people.find((p) => p.id === person.id);
    set({ guild: { ...s.guild, people: s.guild.people.map((p) => (p.id === person.id ? changed : p)) } });
    return guildPost(set, get, person.id, () => postPerson(changed), (stored) => ({
      guild: { ...get().guild, people: get().guild.people.map((p) => (p.id === person.id ? stored : p)) },
    }), () => ({
      guild: { ...get().guild, people: get().guild.people.map((p) => (p.id === person.id && before ? before : p)) },
    }), changed);
  },

  guildRecord: async (input) => {
    const s = get();
    const entry: GuildEvidence = { ...input, id: newEvidenceId(), recordedAt: null };
    set({ guild: { ...s.guild, evidence: [...s.guild.evidence, entry] } });
    return guildPost(set, get, entry.id, () => postEvidence(entry), (stored) => ({
      guild: { ...get().guild, evidence: get().guild.evidence.map((e) => (e.id === entry.id ? stored : e)) },
    }), () => ({ guild: { ...get().guild, evidence: get().guild.evidence.filter((e) => e.id !== entry.id) } }), entry);
  },

  guildWithdraw: async (evidenceId, reason) => {
    const s = get();
    if (!s.projectId) {
      get().toast({ text: 'Open a project first: each project keeps its own Guild ledger.', kind: 'error' });
      return false;
    }
    const by = actingIdOf(s);
    if (!by) {
      get().toast({ text: 'Choose who you are with Acting as before withdrawing an entry.', kind: 'error' });
      return false;
    }
    const w: GuildWithdrawal = { evidenceId, by, at: localToday(), reason: reason.trim() };
    const mark = (e: GuildEvidence): GuildEvidence =>
      e.id === evidenceId ? { ...e, withdrawnAt: w.at, withdrawnBy: by, withdrawReason: w.reason } : e;
    const before = s.guild.evidence.find((e) => e.id === evidenceId);
    set({ guild: { ...s.guild, evidence: s.guild.evidence.map(mark) } });
    const unmark = () => ({
      guild: { ...get().guild, evidence: get().guild.evidence.map((e) => (e.id === evidenceId && before ? before : e)) },
    });
    // An entry the service does not hold yet is withdrawn after it is sent.
    if (!s.serviceUp || s.guildPending.includes(evidenceId)) {
      set((x) => ({ guildPendingWithdrawals: [...x.guildPendingWithdrawals, w] }));
      return true;
    }
    try {
      const stored = await postWithdrawal(w);
      set((x) => ({ guild: { ...x.guild, evidence: x.guild.evidence.map((e) => (e.id === evidenceId ? stored : e)) } }));
      return true;
    } catch (e) {
      if (e instanceof GuildRefused) {
        set(unmark());
        get().toast({ text: `The service kept that entry (${e.rule}): ${e.why}`, kind: 'error' });
        return false;
      }
      if (e instanceof IntakeDown) {
        set((x) => ({ serviceUp: false, guildPendingWithdrawals: [...x.guildPendingWithdrawals, w] }));
        get().toast({ text: 'The service stopped answering. The withdrawal is kept in this browser and sent when it is back.', kind: 'warn' });
        return true;
      }
      throw e;
    }
  },

  guildSetActing: (id) => set({ guildActingId: id }),

  guildSetPolicy: async (choice) => {
    const s = get();
    const by = actingIdOf(s);
    const ledger = guildView(s);
    const lead = ledger.people.find((p) => p.id === by && p.active && p.role === 'lead');
    if (!lead) {
      get().toast({ text: 'Only the lead changes the gate and the check rate. Choose who you are with Acting as.', kind: 'error' });
      return false;
    }
    const policy: GuildPolicy = { ...choice, updatedBy: lead.id, updatedAt: new Date().toISOString() };
    if (!s.serviceUp) {
      get().toast({ text: 'The gate and the check rate are kept by the service, which is not answering here.', kind: 'error' });
      return false;
    }
    try {
      const stored = await postPolicy(policy);
      set((x) => ({ guild: { ...x.guild, policy: stored } }));
      return true;
    } catch (e) {
      get().toast({ text: e instanceof GuildRefused ? `The service kept the old policy (${e.rule}): ${e.why}` : String(e), kind: 'error' });
      return false;
    }
  },

  // ── Checks (OF-BLD-013 §5.4) ─────────────────────────────────────────
  //
  // The service's rules decide every write.

  loadChecks: async () => {
    set({ checks: await loadChecksFromService() });
  },

  // `made` counts only the checks the proposer may see: one that names them
  // stays out of the count as it stays out of the queue.
  checksPropose: async () => {
    const s = get();
    const by = actingIdOf(s);
    if (!by) return { why: 'Choose who you are with Acting as: the ranking is run by an assessor or the lead.' };
    try {
      const made = await postPropose(by);
      await get().loadChecks();
      return { made: made.filter((c) => c.personId !== by).length };
    } catch (e) {
      return { why: whyNot(e) };
    }
  },

  checksRequest: async (personId, skillIds) => {
    const s = get();
    const by = actingIdOf(s);
    if (!by) return 'Choose who you are first.';
    // Asking for your own check says the same whether or not one is already
    // open: a duplicate is the queue's to know, and the person never sees a
    // check that names them before it is run.
    const own = by === personId;
    try {
      await postRequest({ personId, skillIds, by });
      await get().loadChecks();
      return null;
    } catch (e) {
      if (own && e instanceof CheckRefused && e.rule === 'duplicate') return null;
      return whyNot(e);
    }
  },

  checksSchedule: async (checkId, day) => checkMove(get, (by) => postSchedule(checkId, { by, scheduledFor: day })),

  checksDismiss: async (checkId, reason) => checkMove(get, (by) => postDismiss(checkId, { by, reason })),

  checksBrief: async (checkId) => {
    const s = get();
    const by = actingIdOf(s);
    if (!by) return 'Choose who you are first.';
    try {
      await postBrief(checkId, by);
      await get().loadChecks();
      return null;
    } catch (e) {
      return whyNot(e);
    }
  },

  checksRecord: async (checkId, results, notes, at) => {
    const s = get();
    const by = actingIdOf(s);
    if (!by) return 'Choose who you are first: a check is signed by the assessor who ran it.';
    try {
      await postRecord(checkId, { by, at, results, notes });
      await get().loadChecks();
      await get().syncGuild();
      return null;
    } catch (e) {
      return whyNot(e);
    }
  },

  // ── Practice (OF-BLD-013 §4.3) ──────────────────────────────────────

  loadPractice: async () => {
    const practice = await loadPracticeFromService();
    set({ practice });
    return practice;
  },

  mergePractice: ({ scenario, session }) =>
    set((s) => {
      const p: Practice = s.practice ?? { version: 1, scenarios: [], sessions: [] };
      return {
        practice: {
          ...p,
          scenarios: scenario ? [...p.scenarios.filter((x) => x.id !== scenario.id), scenario] : p.scenarios,
          sessions: session ? [...p.sessions.filter((x) => x.id !== session.id), session] : p.sessions,
        },
      };
    }),

  practiceClosed: async (session) => {
    if (!session.closedAt) return;
    // A session the service named somebody on is theirs, whatever is shown
    // now: the service has put it on their ledger, so fetch the ledger back.
    if (session.personId && session.evidenceId) await get().syncGuild();
  },

  setRunOperator: (runId, personId) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      return {
        runs: { ...s.runs, [runId]: { ...run, operatorId: personId } },
        // The deposition names whoever is performing now; each step's entry
        // on the ledger names who performed that step. A closed deposition
        // keeps the operator it closed with (project_state.py).
        depositions:
          run.depositionId
            ? s.depositions.map((d) => (d.id === run.depositionId && d.state !== 'closed' ? { ...d, operatorId: personId } : d))
            : s.depositions,
      };
    }),

  setRunCosigner: (runId, stepId, personId) =>
    set((s) => {
      const run = s.runs[runId];
      if (!run) return {};
      const cosigned = { ...(run.cosigned ?? {}) };
      if (personId) cosigned[stepId] = personId;
      else delete cosigned[stepId];
      return { runs: { ...s.runs, [runId]: { ...run, cosigned } } };
    }),

  recordStepForGuild: async (runId, stepId) => {
    const s = get();
    const run = s.runs[runId];
    if (!run || run.guildRecorded?.[stepId]) return 0;
    const operatorId = run.operatorId ?? null;
    const ledger = guildView(s);
    const canHold = (id: string | null): id is string => !!id && ledger.people.some((p) => p.id === id && p.active && p.role !== 'auditor');
    // The gate shows "Nobody chosen" for anyone else, and nothing is written for them.
    if (!canHold(operatorId)) return 0;
    const protocol = s.protocols.find((p) => p.id === run.protocolId);
    const step = protocol?.versions.find((v) => v.version === run.version)?.steps?.find((x) => x.id === stepId);
    const tags = step?.skills ?? [];
    if (!protocol || tags.length === 0) return 0;
    set((x) => ({
      runs: { ...x.runs, [runId]: { ...x.runs[runId], guildRecorded: { ...(x.runs[runId].guildRecorded ?? {}), [stepId]: true } } },
    }));
    const today = localToday();
    const map = competenceOf(ledger.evidence, ledger.people, skillById(s.skills), today);
    const chosen = run.cosigned?.[stepId] ?? null;
    const cosigner = canHold(chosen) ? chosen : null;
    const where = `${run.depositionId ? `Deposition ${run.depositionId}` : `Run ${runId}`}, step ${stepId}`;
    let deviations = 0;
    for (const skillId of tags) {
      const e = statusOf(map, operatorId, skillId).effective;
      const base = {
        personId: operatorId,
        skillId,
        outcome: 'pass' as const,
        at: today,
        source: { kind: 'deposition' as const, ref: protocol.id, stepId },
      };
      // A run the service will not take as a run alone or a cosigned run (its
      // ledger knew something this browser did not) still happened: it is
      // kept as a deviation, so the step leaves its mark either way.
      const orDeviation = async (stored: GuildEvidence | null, as: string) => {
        if (stored) return;
        deviations += 1;
        await get().guildRecord({
          ...base,
          kind: 'deviation',
          observerId: null,
          raw: `${where}: performed, and the service refused it as ${as}, so it stands as a deviation`,
        });
      };
      if (e >= 3) {
        await orDeviation(
          await get().guildRecord({ ...base, kind: 'independent', observerId: null, raw: `${where}: performed alone` }),
          'a run alone',
        );
      } else if (e === 2 && cosigner && mayCosign(map, cosigner, [skillId])) {
        await orDeviation(
          await get().guildRecord({ ...base, kind: 'supervised', observerId: cosigner, raw: `${where}: performed with a cosigner beside them` }),
          'a cosigned run',
        );
      } else {
        deviations += 1;
        await get().guildRecord({
          ...base,
          kind: 'deviation',
          observerId: null,
          raw:
            e === 2
              ? `${where}: performed without the cosigner it needs`
              : `${where}: performed below Supervised, which needs a qualified operator`,
        });
      }
    }
    return deviations;
  },

  recordHeldSkipForGuild: async (runId, stepId, reason, hold) => {
    const s = get();
    const run = s.runs[runId];
    if (!run || run.guildRecorded?.[stepId]) return 0;
    const operatorId = run.operatorId ?? null;
    const ledger = guildView(s);
    if (!operatorId || !ledger.people.some((p) => p.id === operatorId && p.active && p.role !== 'auditor')) return 0;
    const protocol = s.protocols.find((p) => p.id === run.protocolId);
    const tags = protocol?.versions.find((v) => v.version === run.version)?.steps?.find((x) => x.id === stepId)?.skills ?? [];
    if (!protocol || tags.length === 0) return 0;
    set((x) => ({
      runs: { ...x.runs, [runId]: { ...x.runs[runId], guildRecorded: { ...(x.runs[runId].guildRecorded ?? {}), [stepId]: true } } },
    }));
    const where = `${run.depositionId ? `Deposition ${run.depositionId}` : `Run ${runId}`}, step ${stepId}`;
    for (const skillId of tags)
      await get().guildRecord({
        personId: operatorId,
        skillId,
        kind: 'deviation',
        outcome: 'pass',
        at: localToday(),
        observerId: null,
        source: { kind: 'deposition', ref: protocol.id, stepId },
        raw: `${where}: skipped while held (${hold}); the reason given was \u201c${reason}\u201d`,
      });
    return tags.length;
  },

  recordLessonForGuild: async (lessonId) => {
    const s = get();
    const lesson = s.lessons.find((l) => l.id === lessonId);
    const counts = lesson?.skills ?? [];
    const personId = runOperatorDefault(s);
    if (!lesson || counts.length === 0 || !personId) return null;
    const ledger = guildView(s);
    const missing = counts.filter(
      (skillId) =>
        !ledger.evidence.some(
          (e) =>
            e.personId === personId &&
            e.skillId === skillId &&
            e.kind === 'knowledge' &&
            e.source.kind === 'lesson' &&
            e.source.ref === lessonId &&
            !e.withdrawnAt,
        ),
    );
    // Every entry is applied before the first post is awaited, so a second
    // call made meanwhile finds them and writes nothing.
    const writes = missing.map((skillId) =>
      get().guildRecord({
        personId,
        skillId,
        kind: 'knowledge',
        outcome: 'pass',
        at: localToday(),
        observerId: null,
        source: { kind: 'lesson', ref: lessonId },
        raw: `Primer lesson ${lessonId}, \u201c${lesson.name}\u201d: every checkpoint question answered correctly`,
      }),
    );
    await Promise.all(writes);
    return { personId, skills: missing };
  },

  syncGuild: async () => {
    if (guildSyncing) return;
    guildSyncing = true;
    let stoppedByClear = false;
    try {
      if (!get().serviceUp) return;
      const server = await loadGuild();
      if (!server) return;
      const s = get();
      // A clear of this browser's data while the sync runs ends it: nothing more is sent, and nothing laid in; the
      // ledger is read again once this sync has let go (below).
      const epoch = stateEpoch;
      const pending = new Set(s.guildPending);
      // Already on the service: stored, with the answer lost on the way back.
      const stored = new Set([...server.people.map((p) => p.id), ...server.evidence.map((e) => e.id)]);
      const refused: string[] = [];
      let posted = 0;
      // What the service answered to each post: the person or entry as it keeps them.
      const answeredPeople = new Map<string, GuildPerson>();
      const answeredEvidence = new Map<string, GuildEvidence>();
      const attempt = async (
        label: string,
        post: () => Promise<GuildPerson | GuildEvidence>,
        onRefused?: (e: GuildRefused) => Promise<void>,
        kind: 'person' | 'evidence' = 'evidence',
      ): Promise<boolean> => {
        if (epoch !== stateEpoch) {
          stoppedByClear = true;
          return false;
        }
        try {
          const answer = await post();
          if (kind === 'person') answeredPeople.set(answer.id, answer as GuildPerson);
          else answeredEvidence.set(answer.id, answer as GuildEvidence);
          posted += 1;
          return true;
        } catch (e) {
          if (e instanceof GuildRefused) {
            refused.push(`${label} (${e.rule}: ${e.why})`);
            if (onRefused) await onRefused(e);
            return true;
          }
          if (e instanceof IntakeDown) {
            set({ serviceUp: false });
            return false;
          }
          throw e;
        }
      };
      // A run made offline that the service will not take as a run alone or a
      // cosigned run still happened, and is sent again as a deviation.
      const asDeviation = (e: GuildEvidence) => async (r: GuildRefused) => {
        if (e.source.kind !== 'deposition' || (e.kind !== 'independent' && e.kind !== 'supervised')) return;
        if (r.rule !== 'authority' && r.rule !== 'observer') return;
        const deviation: GuildEvidence = {
          ...e,
          id: newEvidenceId(),
          kind: 'deviation',
          observerId: null,
          raw: `${e.raw}; refused as ${e.kind === 'independent' ? 'a run alone' : 'a cosigned run'} (${r.why}), so it stands as a deviation`,
          recordedAt: null,
        };
        if (await attempt(`deviation on ${e.skillId}`, () => postEvidence(deviation))) return;
        // The service went away before it took the deviation: the deviation is owed in the run's place.
        set((x) => ({
          guild: { ...x.guild, evidence: [...x.guild.evidence.filter((y) => y.id !== e.id), deviation] },
          guildPending: [...x.guildPending.filter((id) => id !== e.id), deviation.id],
        }));
      };
      // A change to a person the service already holds is sent unless the service carries it already: its copy
      // says the same, or it holds a change made at or after this one (the service keeps a change's own time,
      // guild.py `_change_time`, as BioRepo keeps a decision's, and keeps the later of two). A copy the service
      // holds as an add alone carries no change, and a change follows its person's add, so the change is sent.
      // An add the service holds is the service's.
      const onService = new Map(server.people.map((p) => [p.id, p]));
      const carried = (p: GuildPerson) => {
        const q = onService.get(p.id);
        if (!q) return false;
        if (!p.updatedBy) return true;
        if (q.name === p.name && q.title === p.title && q.role === p.role && q.active === p.active) return true;
        if (!q.updatedAt) return false;
        return Date.parse(q.updatedAt) >= Date.parse(p.updatedAt ?? p.addedAt);
      };
      // A withdrawal of an entry the service shows withdrawn is the service's already.
      const withdrawnThere = new Set(server.evidence.filter((e) => e.withdrawnAt).map((e) => e.id));
      // People first, then entries, then withdrawals: each may name the one before. A person goes after the people
      // who added and changed them, so a lead added offline is on the ledger before the change they made.
      for (const p of byMakers(s.guild.people))
        if (pending.has(p.id) && !carried(p) && !(await attempt(p.name, () => postPerson(p), undefined, 'person'))) return;
      for (const e of s.guild.evidence)
        if (pending.has(e.id) && !stored.has(e.id) && !(await attempt(`${e.kind} on ${e.skillId}`, () => postEvidence(e), asDeviation(e))))
          return;
      for (const w of s.guildPendingWithdrawals)
        if (!withdrawnThere.has(w.evidenceId) && !(await attempt(`withdrawal of ${w.evidenceId}`, () => postWithdrawal(w)))) return;
      // Read again only when this sync sent something: with nothing posted the first read is the ledger. A read
      // again that fails takes the first read with each post's answer laid in, the ledger as the service keeps it.
      const reread = posted > 0 ? await loadGuild() : null;
      if (epoch !== stateEpoch) {
        stoppedByClear = true;
        return;
      }
      const laid = <T extends { id: string }>(rows: T[], answered: Map<string, T>) => [
        ...rows.map((r) => answered.get(r.id) ?? r),
        ...[...answered.values()].filter((a) => !rows.some((r) => r.id === a.id)),
      ];
      const fresh = reread ?? { ...server, people: laid(server.people, answeredPeople), evidence: laid(server.evidence, answeredEvidence) };
      // The service's ledger is the truth for everything this sync sent.
      // Anything made while it ran, and anything it did not send, stays.
      const sent = new Set(s.guildPending);
      const before = new Set([...s.guild.people.map((p) => p.id), ...s.guild.evidence.map((e) => e.id)]);
      set((x) => {
        const inFresh = new Set([...fresh.people.map((p) => p.id), ...fresh.evidence.map((e) => e.id)]);
        const still = x.guildPending.filter((id) => !sent.has(id));
        const keep = (id: string) => !inFresh.has(id) && (still.includes(id) || !before.has(id));
        return {
          guild: {
            ...fresh,
            people: [...fresh.people, ...x.guild.people.filter((p) => keep(p.id))],
            evidence: [...fresh.evidence, ...x.guild.evidence.filter((e) => keep(e.id))],
          },
          guildPending: still,
          guildPendingWithdrawals: x.guildPendingWithdrawals.filter((w) => !s.guildPendingWithdrawals.includes(w)),
        };
      });
      // The queue reads the ledger it was ranked from, so it is fetched with it.
      await get().loadChecks();
      if (posted || refused.length)
        get().logActivity({
          at: stamp(),
          icon: 'upload',
          text:
            `${posted} Guild change${posted === 1 ? '' : 's'} made offline sent to the service` +
            (refused.length ? `; refused and dropped: ${refused.join('; ')}` : ''),
          href: '#/guild/people',
          provenance: 'user',
        });
      if (refused.length)
        get().toast({ text: `The service refused ${refused.length} Guild change${refused.length === 1 ? '' : 's'} made offline: ${refused[0]}`, kind: 'error' });
    } finally {
      guildSyncing = false;
      // Stopped by a clear: the ledger is read again, so the page shows the service's ledger alone.
      if (stoppedByClear) void get().syncGuild();
    }
  },

  clearBrowserData: () => {
    // Clear persistence as well as memory. A reset that leaves a durable
    // snapshot behind would restore itself on the next reload, which is the
    // opposite of what the button says.
    void clearDurable();
    // A flush to the service still out when the data goes puts back nothing it took (flushProjectState).
    stateEpoch += 1;
    // The overlay is the service's state, not the session's: it survives a
    // reset the way it survives a reload.
    const overlay = get().overlay;
    const serviceUp = get().serviceUp;
    // The project's strains, products, skills and lessons are its catalogues' on the service (alpha 2.2 E.9, E.12),
    // and its protocols are the service's too (ADR-017): each survives a reset the same way.
    const { strains, products, skills, lessons, protocols } = get();
    // The open project's rows are the service's, and survive a reset the way
    // the overlay does: they are loaded again, and nothing is taken back on
    // the service. What this browser still owed it goes with the browser's data.
    set({
      ...initialState(),
      strains,
      products,
      skills,
      lessons,
      protocols,
      toasts: [],
      serviceUp,
      durableReview: null,
      decisionAt: {},
      refusedDecisions: {},
      stateSeen: null,
      stateOutbox: [],
      stateLegacy: null,
    });
    void get().hydrateProjectState();
    // The activity went with the reset, so a candidate left out is named again.
    unreadCandidates.clear();
    if (overlay) get().applyOverlay(overlay);
    // Guild's ledger is the service's when there is one, and survives a reset
    // the way the overlay does; what was only ever in this browser goes: a row
    // still owed leaves the page's ledger until the sync below reads it again.
    const owed = new Set(get().guildPending);
    const known = get().guild;
    set({
      guild: serviceUp
        ? { ...known, people: known.people.filter((x) => !owed.has(x.id)), evidence: known.evidence.filter((x) => !owed.has(x.id)) }
        : EMPTY_GUILD,
      guildPending: [],
      guildPendingWithdrawals: [],
      guildActingId: serviceUp ? get().guildActingId : null,
    });
    if (serviceUp) void get().syncGuild();
    get().toast({
      text: 'This browser’s data is cleared: every change it had not yet sent to the service is gone; the project’s rows load again from the service',
      kind: 'info',
    });
  },
}));

// ── Guild helpers (OF-BLD-013 §1.3) ────────────────────────────────────

/** The ledger every Guild screen reads. */
export function guildView(s: Pick<OFState, 'guild'>): Guild {
  return s.guild;
}

/** One move on one open check: `post` asks the service and the queue is fetched again. */
async function checkMove(get: () => OFState, post: (by: string) => Promise<unknown>): Promise<string | null> {
  const by = actingIdOf(get());
  if (!by) return 'Choose who you are first.';
  try {
    await post(by);
    await get().loadChecks();
    return null;
  } catch (e) {
    return whyNot(e);
  }
}

/** Who is signing, as chosen in Guild's header. */
export function actingIdOf(s: Pick<OFState, 'guildActingId'>): string | null {
  return s.guildActingId;
}

let guildSyncing = false;

/** Whoever is signing in Guild, when they are on the ledger and can hold skills. */
function runOperatorDefault(s: OFState): string | null {
  const id = actingIdOf(s);
  const p = id ? guildView(s).people.find((x) => x.id === id) : undefined;
  return p && p.active && p.role !== 'auditor' ? p.id : null;
}

/** The run in this page's memory that writes into a deposition and has not finished; a reload or a closed tab ends it. */
export function liveRunOf(runs: Record<string, RunState>, depositionId: string): RunState | null {
  return Object.values(runs).find((r) => r.depositionId === depositionId && r.finishedAt === undefined) ?? null;
}

/** The step a deposition's latest reading or observation was recorded at; null when it holds none. */
function latestStepOf(d: Deposition): string | null {
  const recorded = [...d.entries.map((e) => ({ at: e.correctedAt ?? e.at, stepId: e.stepId })), ...d.observations];
  return recorded.reduce<{ at: string; stepId: string } | null>((was, x) => (was === null || x.at >= was.at ? x : was), null)?.stepId ?? null;
}

/**
 * Where a deposition's record takes it to the bench: the readings alone to
 * their own bench (alpha 2.2 C.5); a protocol's steps to the run in this
 * page's memory that writes into it, or, once a reload or a closed tab ended
 * that run, to its protocol, where `resumeDeposition` takes it up. A closed
 * deposition goes to no bench, and nor does one whose protocol the project
 * does not hold.
 */
export type BenchOffer =
  | { kind: 'readings'; to: string }
  | { kind: 'run'; to: string }
  | { kind: 'take-up'; protocol: Protocol }
  | { kind: 'none'; why: 'closed' | 'no-protocol' };

export function benchOf(d: Deposition, runs: Record<string, RunState>, protocols: readonly Protocol[]): BenchOffer {
  if (d.state === 'closed') return { kind: 'none', why: 'closed' };
  if (d.protocolId === null) return { kind: 'readings', to: `/runbooks/depositions/${encodeURIComponent(d.id)}/bench` };
  const live = liveRunOf(runs, d.id);
  if (live) return { kind: 'run', to: `/runbooks/protocols/${live.protocolId}/run/${live.id}` };
  const protocol = protocols.find((p) => p.id === d.protocolId);
  return protocol ? { kind: 'take-up', protocol } : { kind: 'none', why: 'no-protocol' };
}

type StoreSet = (partial: Partial<OFState> | ((s: OFState) => Partial<OFState>)) => void;

/**
 * Post one write that is already applied locally. Stored: replace it with what
 * the service kept. Refused: take it back out and say which rule. No service:
 * keep it, pending, for `syncGuild`.
 */
async function guildPost<T>(
  set: StoreSet,
  get: () => OFState,
  id: string,
  post: () => Promise<T>,
  onStored: (stored: T) => Partial<OFState>,
  onRefused: () => Partial<OFState>,
  local: T,
): Promise<T | null> {
  const pend = () => set((x) => ({ guildPending: x.guildPending.includes(id) ? x.guildPending : [...x.guildPending, id] }));
  if (!get().projectId) {
    set(onRefused());
    get().toast({ text: 'Open a project first: each project keeps its own Guild ledger.', kind: 'error' });
    return null;
  }
  if (!get().serviceUp) {
    pend();
    return local;
  }
  try {
    const stored = await post();
    set(onStored(stored));
    return stored;
  } catch (e) {
    if (e instanceof GuildRefused) {
      set(onRefused());
      get().toast({ text: `The service refused this (${e.rule}): ${e.why}`, kind: 'error' });
      return null;
    }
    if (e instanceof IntakeDown) {
      set({ serviceUp: false });
      pend();
      get().toast({ text: 'The service stopped answering. This is kept in this browser and sent when it is back.', kind: 'warn' });
      return local;
    }
    throw e;
  }
}

// ── durable persistence (OF-BLD-006 §4.6) ──────────────────────────────
//
// Only the Durable tier is written. Reference data is never mutated so there
// is nothing to save, and Ephemeral UI state is deliberately excluded — a
// collapsed panel that followed you across sessions would be a bug, not a
// feature.

// ── the parameter panel's overrides (OF-BLD-020 §2.1, D3) ────────────────
//
// An override is a person's change to one parameter of one scope, kept as
// one of the project's rows and sent with the run. Proforma's
// older `proformaAssumptions` is the same thing for one kind of scope: a
// scenario's assumptions are the overrides of `proforma:<scenario id>`, and
// the old field is derived from them. Since OF-BLD-020 §2.2 the scenario page
// is the panel and nothing on a screen reads the old field.

const PROFORMA_SCOPE = 'proforma:';
const NO_OVERRIDES: Override[] = [];

/** The scope a Proforma scenario's parameters live under. */
export function proformaScope(scenarioId: string): string {
  return `${PROFORMA_SCOPE}${scenarioId}`;
}

/** One scope's overrides, for `useStore(overridesFor(scope))`: the same empty list every time when there are none. */
export function overridesFor(scope: string): (s: Pick<OFState, 'parameterOverrides'>) => Override[] {
  return (s) => s.parameterOverrides[scope] ?? NO_OVERRIDES;
}

/**
 * A Proforma assumption as the override of its scenario's scope. The old
 * form (OF-BLD-019's Keep assumption) asked for a value, a low and a high
 * every time, so a fixed value was typed with both ends at itself; such ends
 * say nothing the value does not, and are read as none (OF-BLD-020 §2.R,
 * finding 10: kept, they held every later value to the old one, and the
 * service refused it as outside its own low and high).
 */
function overrideOfAssumption(scenarioId: string, a: ScenarioAssumption): Override {
  const fixed = a.low === a.value && a.high === a.value;
  return {
    scope: proformaScope(scenarioId),
    key: a.key,
    value: a.value,
    low: fixed ? null : a.low,
    high: fixed ? null : a.high,
    by: a.by,
    at: a.at,
    note: a.note ?? null,
    origin: 'person-assumption',
  };
}

/**
 * An override's interval as every reader takes it (OF-BLD-020 §2.R,
 * findings 1 and 14; the service's `params.held`): one end typed and the
 * other left empty, the empty end is the value itself; with neither, the
 * value is held at itself and both stay empty. The panel's row, the
 * scenario page's binding and `assumptionOfOverride` read it so, as the
 * service's resolve and run do.
 */
export function overrideEnds(o: Pick<Override, 'value' | 'low' | 'high'>): { low: number | null; high: number | null } {
  if (typeof o.value !== 'number' || (o.low == null && o.high == null)) return { low: o.low ?? null, high: o.high ?? null };
  return { low: o.low ?? o.value, high: o.high ?? o.value };
}

/**
 * An override as a Proforma assumption; null for a value in words, which no Proforma input takes, and for a reading
 * deposited at the bench, which is a measurement in its own value and unit (alpha 2.2 E.17), so the derived
 * `proformaAssumptions` an older build reads holds a person's values alone.
 */
export function assumptionOfOverride(o: Override): ScenarioAssumption | null {
  if (o.origin === 'measurement' || typeof o.value !== 'number' || !Number.isFinite(o.value)) return null;
  const ends = overrideEnds(o);
  return { key: o.key, value: o.value, low: ends.low ?? o.value, high: ends.high ?? o.value, by: o.by, at: o.at, note: o.note ?? null };
}

/** `proformaAssumptions` as the overrides of every `proforma:` scope give it, by scenario id. */
export function assumptionsFromOverrides(overrides: Record<string, Override[]>): Record<string, ScenarioAssumption[]> {
  const out: Record<string, ScenarioAssumption[]> = {};
  for (const [scope, list] of Object.entries(overrides)) {
    if (!scope.startsWith(PROFORMA_SCOPE)) continue;
    out[scope.slice(PROFORMA_SCOPE.length)] = list.map(assumptionOfOverride).filter((a): a is ScenarioAssumption => a !== null);
  }
  return out;
}

/**
 * A snapshot's overrides, with its `proformaAssumptions` read once into
 * `proforma:<id>` for every scenario whose scope the snapshot holds no entry
 * for (D3: a snapshot written before the panel carries only the old field).
 */
function overridesOfSnapshot(snap: Pick<DurableSnapshot, 'parameterOverrides' | 'proformaAssumptions'>): Record<string, Override[]> {
  const out: Record<string, Override[]> = { ...(snap.parameterOverrides ?? {}) };
  for (const [id, typed] of Object.entries(snap.proformaAssumptions ?? {})) {
    const scope = proformaScope(id);
    if (!(scope in out)) out[scope] = typed.map((a) => overrideOfAssumption(id, a));
  }
  return out;
}

/**
 * People in an order that puts each after the people who added and changed them (a lead added offline goes before
 * the change they made, so the service holds them as a lead by then); the rest keep their order.
 */
export function byMakers(people: GuildPerson[]): GuildPerson[] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const placed = new Set<string>();
  const out: GuildPerson[] = [];
  const visit = (p: GuildPerson, seen: Set<string>) => {
    if (placed.has(p.id) || seen.has(p.id)) return;
    seen.add(p.id);
    for (const maker of [p.addedBy, p.updatedBy]) {
      const q = maker ? byId.get(maker) : undefined;
      if (q && q.id !== p.id) visit(q, seen);
    }
    placed.add(p.id);
    out.push(p);
  };
  for (const p of people) visit(p, new Set());
  return out;
}

/** What this page saves to Durable, as the store holds it now (exported for `check:state`). */
export function snapshotOf(s: OFState): DurableSnapshot {
  const reviewDecisions: DurableSnapshot['reviewDecisions'] = {};
  for (const r of s.records) {
    const server = s.overlay?.records[r.id];
    const madeAt = s.decisionAt[r.id];
    // Only records a reviewer has actually touched, and a record taken back to undecided (an undo) after a decision
    // the service holds: that undo is owed to the service like any decision.
    const undone = !!server && !!madeAt && server.at < madeAt;
    if (r.status === 'unverified' && !r.gold && !r.corrected && !r.reviewer && !undone) continue;
    // And only decisions the service does not hold yet: one it holds at this
    // time or later is its own, and loads with the overlay.
    if (server && madeAt && server.at >= madeAt) continue;
    // Keyed by the project and the record, so another project's decision on a record of the same id stays its own.
    reviewDecisions[decisionKey(s.projectId, r.id)] = {
      recordId: r.id,
      status: r.status,
      provenance: r.provenance,
      gold: r.gold,
      corrected: r.corrected,
      rejectReason: r.rejectReason,
      reviewer: r.reviewer,
      at: s.decisionAt[r.id],
      // The project it was made in, so a page re-applies and sends only its own project's decisions.
      ...(s.projectId ? { project: s.projectId } : {}),
      // The sentence a promotion re-anchored to, when it did (§7.3).
      ...(reanchoredSpan(r) ?? {}),
    };
  }
  const owed = new Set(s.guildPending);
  const legacy = s.stateLegacy;
  const savedAt = new Date().toISOString();
  return {
    ...EMPTY_SNAPSHOT,
    savedAt,
    reviewDecisions,
    reviewerName: s.reviewer,
    // Guild's owed writes in the open project, by its id: another project's block stays as stored (mergeSnapshot).
    guildOwed: s.projectId
      ? {
          [s.projectId]: {
            // Only what the service has not acknowledged; the ledger loads from it.
            ledger: { ...s.guild, people: s.guild.people.filter((x) => owed.has(x.id)), evidence: s.guild.evidence.filter((x) => owed.has(x.id)) },
            pending: s.guildPending,
            withdrawals: s.guildPendingWithdrawals,
            actingId: s.guildActingId,
            // When this project's block was written: what a save takes whole of it is the later block's (foldParting).
            at: savedAt,
          },
        }
      : {},
    outbox: s.stateOutbox,
    // Rows kept here before alpha 2.0 stay until a project is open to take them.
    ...(legacy
      ? {
          depositions: legacy.depositions,
          measuredEvidence: legacy.measuredEvidence,
          runbookLocks: legacy.runbookLocks,
          adoptedRunbooks: legacy.runbooks,
          parameterOverrides: legacy.overrides,
          proformaFits: legacy.fits,
          createdScenarios: Object.fromEntries(legacy.scenarios.map((sc) => [sc.id, sc])),
          trainsMade: legacy.trains,
          liveConversations: legacy.conversations,
        }
      : {}),
  };
}

/** The open project's rows as the page holds them (lib/projectState.ts). */
export function projectStateOf(s: OFState): ProjectRows {
  const runbookLocks: ProjectRows['runbookLocks'] = {};
  for (const r of s.runbooks) if (r.lockedAt && r.lockHash) runbookLocks[r.id] = lockOf(r.id, r.lockedAt, r.lockHash);
  return {
    depositions: s.depositions,
    measuredEvidence: s.measuredEvidence,
    runbooks: s.runbooks.filter((r) => s.adoptedRunbookIds.includes(r.id)),
    runbookLocks,
    overrides: s.parameterOverrides,
    fits: s.proformaFits,
    scenarios: s.scenarios,
    trains: s.trainsMade,
    conversations: s.liveConversations,
    pins: s.pins,
    contexts: s.contexts,
  };
}

// One object per lock, so a runbook object that changes for another reason
// does not read as a new lock (a lock is sent once, and kept as made).
const LOCKS = new Map<string, { lockedAt: string; lockHash: string }>();
function lockOf(id: string, lockedAt: string, lockHash: string): { lockedAt: string; lockHash: string } {
  const key = `${id}\u0000${lockedAt}\u0000${lockHash}`;
  let lock = LOCKS.get(key);
  if (!lock) LOCKS.set(key, (lock = { lockedAt, lockHash }));
  return lock;
}

/** The rows a snapshot from before alpha 2.0 kept in this browser, or null when it kept none. */
function legacyStateOf(snap: DurableSnapshot): ProjectRows | null {
  const state: ProjectRows = {
    depositions: snap.depositions ?? [],
    measuredEvidence: snap.measuredEvidence ?? [],
    runbooks: snap.adoptedRunbooks ?? [],
    runbookLocks: snap.runbookLocks ?? {},
    overrides: overridesOfSnapshot(snap),
    fits: snap.proformaFits ?? {},
    scenarios: Object.values(snap.createdScenarios ?? {}),
    trains: snap.trainsMade ?? {},
    conversations: snap.liveConversations ?? [],
    pins: [],
    contexts: [],
  };
  const held = Object.values(state).some((v) => (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0));
  return held ? state : null;
}

/** The ledger the page holds, with what a snapshot still owes the service laid beside it. */
function owedLedger(ledger: Guild, owed: Guild | undefined): Guild {
  if (!owed) return ledger;
  const people = new Set(ledger.people.map((p) => p.id));
  const evidence = new Set(ledger.evidence.map((e) => e.id));
  return {
    ...ledger,
    people: [...ledger.people, ...owed.people.filter((p) => !people.has(p.id))],
    evidence: [...ledger.evidence, ...owed.evidence.filter((e) => !evidence.has(e.id))],
  };
}

let stateFlushing = false;

/**
 * The writes this page made that no flush has taken yet. Each may give way to a later write of its row; a write a
 * flush took, or one the page took from the browser's snapshot at load, may have reached the service already.
 */
const unsent = new WeakSet<OutboxEntry>();
const mayHaveLanded = (e: OutboxEntry) => !unsent.has(e);

/**
 * Queue the page's own `entries` behind `outbox` (lib/projectState.ts `enqueue`): a later write of a row replaces its
 * last write still unsent, and a scope's overrides follow a write of the scope that may have reached the service, on
 * the rows they were made from, so the two land in order (bug hunt H7-04).
 */
export function queueOwed(outbox: OutboxEntry[], entries: OutboxEntry[]): OutboxEntry[] {
  const queued = enqueue(outbox, entries, mayHaveLanded);
  for (const e of queued.slice(queued.length - entries.length)) unsent.add(e);
  return queued;
}

/** Each scope's overrides the service answered, by `rowKey`, with the count of answers when it did. */
const overridesAnswered = new Map<string, number>();
let overridesAnswers = 0;
/** The newest read of the project's overrides; an older one that answers later is set aside. */
let overridesReads = 0;

/**
 * Read the open project's overrides again once the service refused a write of a scope's overrides (bug hunt H7-04):
 * the page shows each scope as the service keeps it, what this browser still owes laid over it, and the next change
 * stands on that. A scope whose write the service answered while the read was out keeps what the page holds, since the
 * read may predate that write; the newest read alone is laid, while the same project stays open. A read that fails is
 * said in words.
 */
async function rereadOverrides(project: string): Promise<void> {
  const read = ++overridesReads;
  const from = overridesAnswers;
  let held: ProjectState;
  try {
    held = await loadProjectState();
  } catch (e) {
    if (read !== overridesReads) return;
    useStore.getState().logActivity({
      at: stamp(),
      icon: 'alert',
      text: `This page could not read the project's overrides again after the service refused a change, so it shows the change until the project loads again: ${e instanceof Error ? e.message : String(e)}`,
      href: '#/projects',
      provenance: 'user',
    });
    return;
  }
  if (read !== overridesReads) return;
  useStore.setState((s) => {
    if (s.projectId !== project || !s.stateSeen) return {};
    const overrides = applyEntries(held, s.stateOutbox.filter((e) => e.project === project)).overrides;
    for (const [row, n] of overridesAnswered) {
      if (n <= from) continue;
      const scope = row.split('\u0000')[2];
      if (!row.startsWith(`${project}\u0000overrides\u0000`) || scope === undefined) continue;
      if (scope in s.parameterOverrides) overrides[scope] = s.parameterOverrides[scope];
      else delete overrides[scope];
    }
    return { parameterOverrides: overrides, proformaAssumptions: assumptionsFromOverrides(overrides), stateSeen: { ...s.stateSeen, overrides } };
  });
}
/** Bumped when the browser's data is cleared, so a flush out at the time puts back nothing it took. */
let stateEpoch = 0;
/** The page's first read of the project list, which settles the project it acts in (`loadProjects`). */
let firstProjects: Promise<void> | null = null;
let stateRetry: ReturnType<typeof setTimeout> | null = null;
/** How many reads of the project's catalogues this page has asked for; only the newest one's answer is kept. */
let catalogueReads = 0;
/** How many reads of the project's protocols this page has asked for; only the newest one's answer is kept. */
let protocolReads = 0;
/** How long a project row the service did not answer waits before it is sent again. */
const STATE_RETRY_MS = 15_000;

/**
 * Every change to the open project's rows goes to the outbox and is sent (lib/projectState.ts); nothing is compared
 * before the rows have loaded. It answers how to stop watching.
 */
export function watchProjectRows(): () => void {
  return useStore.subscribe((s, prev) => {
    if (
      !s.stateSeen ||
      !s.projectId ||
      (s.depositions === prev.depositions &&
        s.measuredEvidence === prev.measuredEvidence &&
        s.runbooks === prev.runbooks &&
        s.adoptedRunbookIds === prev.adoptedRunbookIds &&
        s.parameterOverrides === prev.parameterOverrides &&
        s.proformaFits === prev.proformaFits &&
        s.scenarios === prev.scenarios &&
        s.trainsMade === prev.trainsMade &&
        s.liveConversations === prev.liveConversations &&
        s.pins === prev.pins &&
        s.contexts === prev.contexts)
    )
      return;
    const now = projectStateOf(s);
    const owed = changes(s.stateSeen, now, s.projectId, decidedBy());
    useStore.setState(owed.length ? { stateSeen: now, stateOutbox: queueOwed(s.stateOutbox, owed) } : { stateSeen: now });
    if (owed.length) void useStore.getState().flushProjectState();
  });
}
if (typeof window !== 'undefined') watchProjectRows();

if (durableAvailable()) {
  useStore.subscribe((s, prev) => {
    if (
      s.records === prev.records &&
      s.decisionAt === prev.decisionAt &&
      s.overlay === prev.overlay &&
      s.reviewer === prev.reviewer &&
      s.guild === prev.guild &&
      s.guildPending === prev.guildPending &&
      s.guildPendingWithdrawals === prev.guildPendingWithdrawals &&
      s.guildActingId === prev.guildActingId &&
      s.stateOutbox === prev.stateOutbox &&
      s.stateLegacy === prev.stateLegacy
    )
      return;
    saveDurable(snapshotOf(s));
  });
  // A tab closing mid-run must not lose the last few hundred milliseconds: it leaves them under its own key
  // (durable.ts `flushDurable`), and the next page to load lays them in.
  window.addEventListener('pagehide', flushDurable);
}

/**
 * OF-BLD-020 §5.R — what pureOS's Builder showed of one train this session
 * (`builderShown`): each part absent until the page has shown it.
 */
interface BuilderShown {
  /** The newest run made on the page, as the service returned it. */
  run?: TrainRun | null;
  /** What the service said reading the train from a kept run's units. */
  fromRun?: { artifactId: string; answer: TrainFromRun | null; problem: string | null } | null;
  /** The train a model built that this train copies, as the service listed it. */
  copyOf?: KeptTrain | null;
  /** Whether Price this in Proforma is open. */
  pricing?: boolean;
}

/** Skills by id, for the competence engine: a lab's own skills (stage 2). */
export function skillById(skills: readonly Skill[]): Record<string, Skill> {
  return Object.fromEntries(skills.map((sk) => [sk.id, sk]));
}

/** The lab's skills, for a component: none ship with the app (ADR-010). */
export function useSkills(): Skill[] {
  return useStore((s) => s.skills);
}

/** Where a screen's protocol stands: read and held, still being read, kept by no one under the id, or unreadable. */
interface HeldProtocol {
  protocol: Protocol | undefined;
  /** `reading` until the project's protocols (or this one) are read; `problem` names why they could not be. */
  state: 'held' | 'reading' | 'missing' | 'problem';
  problem: string | null;
}

/**
 * The open project's protocol `protocolId`, for a screen that names one by its address. The store reads the project's
 * protocols as the page opens; a protocol it does not hold once they are read is asked of the service by its id
 * (`readProtocol`), so one made after the page opened is found, and only the service's answer that the project keeps
 * none of the id reads as missing.
 */
export function useProtocol(protocolId: string): HeldProtocol {
  const protocol = useStore((s) => s.protocols.find((p) => p.id === protocolId));
  const read = useStore((s) => s.protocolsRead);
  const problem = useStore((s) => s.protocolsProblem);
  const readProtocol = useStore((s) => s.readProtocol);
  // The service's answer for each id this screen asked after a miss, and the id being asked now.
  const [answers, setAnswers] = useState<Record<string, null | 'missing' | string>>({});
  const asking = useRef<string | null>(null);
  useEffect(() => {
    if (protocol || !read || protocolId in answers || asking.current === protocolId) return;
    asking.current = protocolId;
    void readProtocol(protocolId).then((answer) => {
      asking.current = null;
      setAnswers((was) => ({ ...was, [protocolId]: answer }));
    });
  }, [protocol, read, protocolId, answers, readProtocol]);
  if (protocol) return { protocol, state: 'held', problem: null };
  if (!read) return problem ? { protocol, state: 'problem', problem } : { protocol, state: 'reading', problem: null };
  const answer = answers[protocolId];
  if (answer === 'missing') return { protocol, state: 'missing', problem: null };
  if (typeof answer === 'string') return { protocol, state: 'problem', problem: answer };
  return { protocol, state: 'reading', problem: null };
}

/** The lab's skills by id, for a component. */
export function useSkillById(): Record<string, Skill> {
  const skills = useSkills();
  return useMemo(() => skillById(skills), [skills]);
}

/**
 * A record's display provenance, by the rule `biorepo.provenance_of`
 * computes a decision's class with (ADR-006): a promoted record is gold with
 * a gold value and verified without one, a rejected one unverified, and an
 * undecided one keeps the class it arrived with. A measured or
 * industry-estimate record keeps its class: review promotes neither.
 */
export function provenanceOf(r: ExtractionRecord): Provenance {
  if (r.provenance === 'measured') return 'measured';
  if (r.gold) return 'gold';
  if (r.provenance === 'industry-estimate') return 'industry-estimate';
  if (r.status === 'verified') return 'verified';
  if (r.status === 'rejected') return 'unverified';
  return r.provenance ?? 'unverified';
}

/**
 * Why a record is held out of aggregate statistics, or null when nothing holds
 * it out (OF-COR-001 §16 O8 and §19). Industry estimates are not evidence, and
 * a paper reciting someone else's number is not an independent measurement —
 * counting either one overstates consensus.
 *
 * This is the reason, not just the verdict, so a screen can say which records
 * it left out of a median instead of silently dropping them. Exclusion applies
 * to the statistic only: the records stay visible in per-record tables and
 * plots, because they are real values, just not independent evidence.
 */
type AggregateExclusion = 'rejected' | 'industry-estimate' | 'computed' | 'assumed' | 'not-primary';

export function aggregateExclusion(r: Pick<ExtractionRecord, 'provenance' | 'status' | 'isPrimary'>): AggregateExclusion | null {
  if (r.status === 'rejected') return 'rejected';
  if (r.provenance === 'industry-estimate') return 'industry-estimate';
  // A computed value is derived from inputs already counted on their own
  // (OF-BLD-014 E.4); counting it beside them counts them twice.
  if (r.provenance === 'computed') return 'computed';
  // A person's assumption or a model's estimate is never evidence (ADR-006).
  if (r.provenance === 'assumed') return 'assumed';
  if (r.isPrimary === false) return 'not-primary';
  return null;
}

/** Records that may enter a median, range or count-based summary. */
export function isAggregatable(r: ExtractionRecord): boolean {
  return aggregateExclusion(r) === null;
}

/** Short phrase a per-record view can print next to a held-out value. */
export const EXCLUSION_NOTE: Record<AggregateExclusion, string> = {
  rejected: 'rejected — excluded from statistics',
  'industry-estimate': 'industry estimate — excluded from statistics',
  computed: 'computed from other values — excluded from statistics',
  assumed: 'an assumption or an estimate — excluded from statistics',
  'not-primary': 'reports another study\u2019s measurement — excluded from statistics',
};

/**
 * Strength order, strongest first (OF-BLD-006 §6). 'measured' outranks 'gold'
 * because a gold-set value is a careful reading of somebody else's paper,
 * while a measured one is data this platform holds with its own conditions
 * attached.
 */
export const PROVENANCE_RANK: Record<Provenance, number> = {
  measured: 0,
  gold: 1,
  verified: 2,
  curated: 3,
  computed: 4,
  unverified: 5,
  user: 6,
  'industry-estimate': 7,
  assumed: 8,
};

export const tickClass = (p: Provenance | 'rejected'): string =>
  ({
    measured: 'tick tick-measured',
    gold: 'tick tick-gold',
    verified: 'tick tick-verified',
    curated: 'tick tick-curated',
    computed: 'tick tick-computed',
    unverified: 'tick tick-unverified',
    user: 'tick tick-user',
    'industry-estimate': 'tick tick-industry-estimate',
    assumed: 'tick tick-assumed',
    rejected: 'tick tick-rejected',
  })[p];
