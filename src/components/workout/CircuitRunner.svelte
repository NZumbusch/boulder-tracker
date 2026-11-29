<script lang="ts" module>
  /** Where a running circuit is kept, so it survives Android closing the app. */
  export const CIRCUIT_RUN_KEY = 'boulder_tracker_circuit_run';

  /**
   * The group a stored run belongs to, if one is waiting to be resumed in
   * this session (`sessionKey` = its start time). Group ids repeat across
   * weeks (they come from templates), so a run is only ever resumed in the
   * session it was started in.
   */
  export function storedCircuitGroupId(sessionKey: string | undefined): string | null {
    try {
      const raw = localStorage.getItem(CIRCUIT_RUN_KEY);
      const stored = raw ? JSON.parse(raw) : null;
      return stored && stored.sessionKey === sessionKey && typeof stored.groupId === 'string' ? stored.groupId : null;
    } catch {
      return null;
    }
  }

  export function forgetCircuitRun() {
    try { localStorage.removeItem(CIRCUIT_RUN_KEY); } catch { /* storage unavailable */ }
  }
</script>

<script lang="ts">
  /**
   * A circuit or superset, run live and full screen: round by round, timed
   * sets counting down, counted sets waiting for Done (with the reps), the
   * switches and rests on the clock (lib/timer/circuitRun.ts).
   *
   * Its own component rather than a fourth engine in TimerWidget: while it
   * runs it owns the timer side of the session notification (`live`), and
   * the widget stands aside (`live.circuitRunning`). Same cues, same
   * settings (beep, vibrate, 3-2-1, 15 s warning, keep awake, background).
   *
   * Survives the app being killed: the run is saved on every change and
   * replayed from the gap on the next start.
   */
  import { onDestroy, untrack } from 'svelte';
  import Icon from '@iconify/svelte';
  import type { ExerciseGroup, ExerciseSlot, ExerciseValues } from '../../lib/types';
  import { trainingState } from '../../lib/state.svelte';
  import { slotTypeName } from '../../lib/exerciseSlot';
  import { paramsWithValues } from '../../lib/exercise/valueParams';
  import { defaultRepLabel } from '../../lib/exercise/repLabel';
  import { formatClock } from '../../lib/session/formatSession';
  import { backWhile } from '../../lib/navigation/backStack.svelte';
  import { circuitHud, setCircuitToggle, setCircuitSettler, resetCircuitHud } from '../../lib/session/circuitHud.svelte';
  import ExerciseDetails from './ExerciseDetails.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import { showConfirm } from '../../lib/utils';
  import { repRestWord } from '../../lib/exercise/repLabel';
  import VolumeControl from './VolumeControl.svelte';
  import VolumeBar from './VolumeBar.svelte';
  import ExerciseLogSheet from './ExerciseLogSheet.svelte';
  import { displayWeight } from '../../lib/units';
  import SetDetailSheet from './SetDetailSheet.svelte';
  import { perSetKeysFor, formatPerSet } from '../../lib/exercise/setRows';
  import type { PerSetKey } from '../../lib/types';
  import RangeSlider from '../common/RangeSlider.svelte';
  import { PARAMETER_LABELS } from '../../lib/constants';
  import {
    type CircuitStep,
    type CircuitRunState,
    circuitSteps,
    startCircuitRun,
    tickCircuitRun,
    finishCircuitStep,
    setCircuitDetail,
    detailDefaults,
    skipCircuitStep,
    previousCircuitStep,
    setCircuitResult,
    currentStep,
    stepRemainingSeconds,
    previousWork,
    upcomingWork,
    circuitProgress,
    circuitLoggedValues,
    buildCircuitLive,
    repeaterPosition,
    stepsEndingAfterRound,
    currentRound,
    roundsDone,
    circuitAlerts,
    replanRun,
    isTimedMember,
    CIRCUIT_LEAD_IN_SECONDS,
  } from '../../lib/timer/circuitRun';
  import { soloRun } from '../../lib/timer/soloRun';
  import RunAdjustSheet from './RunAdjustSheet.svelte';
  import { scheduleTimerAlerts, cancelTimerAlerts, ensureTimerAlertPermission } from '../../lib/notifications/timerAlerts';
  import { CueSound, type CueKind } from '../../lib/timer/cueSound';
  import { speakText } from '../../lib/timer/speech';
  import { cueMute, toggleCueMute } from '../../lib/timer/cueMute.svelte';
  import { miniViewOn } from '../../lib/ui/miniWindow.svelte';
  import { measureMissing, measurerFor } from '../../lib/timer/speechMeter';
  import { ScreenWakeLock } from '../../lib/timer/screenWakeLock';
  import { liveTimerAvailable, type LiveAction } from '../../lib/native/timerService';
  import { live, onLiveAction, collectLiveActions } from '../../lib/native/liveNotification.svelte';

  let {
    sessionKey,
    group: groupProp,
    slots,
    visible,
    onLog,
    onClose,
    onMinimize,
    variant = 'circuit',
    autoStart = true,
    leadIn: leadInProp = CIRCUIT_LEAD_IN_SECONDS,
    logLabel,
    onSavePreset,
    baseValues,
    title,
  }: {
    /** The running session's start time - a saved run belongs to exactly one session. */
    sessionKey: string;
    group: ExerciseGroup;
    /**
     * What is being run: a real circuit (default), or a single exercise as a circuit of one - `timed`
     * (a repeater or hold), `counted` (sets of reps) or a `pacer` (one problem per cadence). A single
     * exercise can be adjusted while it runs.
     */
    variant?: 'circuit' | 'timed' | 'counted' | 'pacer';
    /** Start running straight away (a circuit does); false waits for Start. */
    autoStart?: boolean;
    /** Seconds of "get ready" at the start. */
    leadIn?: number;
    /** The log button's text; without `onLog`... it always logs - hosts that log nothing pass their own. */
    logLabel?: string;
    /** Save this run's numbers as a preset (single exercises only); absent hides the button. */
    onSavePreset?: (values: ExerciseValues, leadIn: number) => void;
    /** The name to show for a single exercise that isn't a library exercise (a quick timer, a preset). */
    title?: string;
    /** The numbers the run began from, for "Back to the plan" in the adjust sheet. */
    baseValues?: ExerciseValues;
    /** The members, in order, as the session has them now. */
    slots: ExerciseSlot[];
    visible: boolean;
    /** Log the run: values per member (undefined = no set done, so the member is skipped). */
    onLog: (values: Record<string, ExerciseValues | undefined>) => void;
    /** Throw the run away. */
    onClose: () => void;
    onMinimize: () => void;
  } = $props();

  const WARN_SECONDS = 15;

  // --- State (restored if this group's run was saved) ---
  type Member = { slot: ExerciseSlot; values: ExerciseValues; repLabel?: string };
  type Cfg = { group: ExerciseGroup; members: Member[]; leadIn: number };
  type Stored = { sessionKey: string; groupId: string; steps: CircuitStep[]; state: CircuitRunState; running: boolean; lastTickAt: number; stoppedEarly: boolean; cfg?: Cfg };
  function restore(): Stored | null {
    try {
      const raw = localStorage.getItem(CIRCUIT_RUN_KEY);
      const s = raw ? (JSON.parse(raw) as Stored) : null;
      return s && s.sessionKey === untrack(() => sessionKey) && s.groupId === untrack(() => groupProp.id) && Array.isArray(s.steps) && s.state ? s : null;
    } catch {
      return null;
    }
  }
  /** A member of the run, with the word for its reps ("Hang", "Hold") when the exercise names none. */
  function memberOf(slot: ExerciseSlot, values: ExerciseValues): Member {
    const type = trainingState.exerciseTypes.find((t) => t.id === slot.typeId);
    return { slot, values, repLabel: defaultRepLabel(type?.name, slot.activeParameters ?? type?.parameters ?? []) };
  }
  const stored = restore();
  /**
   * What is run: the group, its members and the get-ready time. Fixed at the start - editing the session
   * mid-run can't reshuffle it - and changed only by adjusting a single exercise (below).
   */
  let cfg = $state.raw<Cfg>(stored?.cfg ?? untrack(() => ({
    group: groupProp,
    members: slots.map((slot) => memberOf(slot, slot.prescribed ?? slot.logged ?? {})),
    leadIn: leadInProp,
  })));
  const group = $derived(cfg.group);
  const members = $derived(cfg.members);
  const leadIn = $derived(cfg.leadIn);
  const memberName = (i: number) => (!members[i] ? '' : i === 0 && title ? title : slotTypeName(members[i].slot, trainingState.exerciseTypes));
  const solo = $derived(variant !== 'circuit');
  // Replaced when the run is cut short after a round.
  let steps = $state.raw<CircuitStep[]>(stored?.steps ?? untrack(() => circuitSteps(cfg.group, cfg.members, cfg.leadIn)));
  const fullSteps = $derived(circuitSteps(group, members, leadIn));
  /** Rounds the circuit was set up for, whatever the run was cut to. */
  const plannedRounds = $derived(roundsDone(fullSteps, startCircuitRun()).planned);
  // A run that was going when the app closed catches up on the time since.
  let run = $state<CircuitRunState>(
    !stored ? startCircuitRun() : stored.running ? tickCircuitRun(untrack(() => steps), stored.state, Date.now() - stored.lastTickAt) : stored.state,
  );
  let running = $state(stored?.running ?? untrack(() => autoStart));
  let lastTickAt = Date.now();
  let stoppedEarly = $state(stored?.stoppedEarly ?? false);
  /** Ending after the round under way (chosen in the End menu); shown on the header. */
  const lastRound = $derived(!run.done && steps.length < fullSteps.length);

  function save() {
    try {
      localStorage.setItem(CIRCUIT_RUN_KEY, JSON.stringify({ sessionKey, groupId: group.id, steps, state: $state.snapshot(run), running, lastTickAt, stoppedEarly, cfg: $state.snapshot(cfg) }));
    } catch { /* storage unavailable */ }
  }
  const forget = forgetCircuitRun;

  // --- Derived view ---
  const step = $derived(currentStep(steps, run));
  const remaining = $derived(stepRemainingSeconds(steps, run));
  /** Inside a repeater set: which hang or rest the clock is in. */
  const rep = $derived(step?.kind === 'work' && step.interval ? repeaterPosition(step.interval, run.stepElapsedMs) : null);
  /** Seconds left on the dial's clock: the hang or rest of a repeater, else the step's. */
  const dialRemaining = $derived(rep ? rep.remaining : remaining);
  const phaseKey = () => `${run.stepIndex}:${rep ? `${rep.rep}${rep.phase}` : ''}`;
  let lastPhaseKey = '';
  const progress = $derived(circuitProgress(steps, run));
  const previous = $derived(previousWork(steps, run));
  const upcoming = $derived(upcomingWork(steps, run));
  /** What each member did. A single exercise keeps the rest between sets it ran with - the group held it, the exercise's own record needs it. */
  const counted = $derived.by(() => {
    const out = circuitLoggedValues(members, run);
    const rest = group.roundRest ?? 0;
    if (solo && variant !== 'pacer' && rest > 0 && members[0] && out[members[0].slot.id]) out[members[0].slot.id] = { ...out[members[0].slot.id]!, timeBetweenSets: rest };
    return out;
  });
  /** Members corrected on the summary (weight, notes ...) - what they typed replaces what the run counted. */
  let edits = $state<Record<string, ExerciseValues>>({});
  const logged = $derived(Object.fromEntries(Object.entries(counted).map(([id, v]) => [id, v && edits[id] ? edits[id] : v])) as Record<string, ExerciseValues | undefined>);
  let editingId = $state<string | null>(null);
  const editingMember = $derived(members.find((m) => m.slot.id === editingId) ?? null);
  /** Rounds done in full, of the rounds the circuit was set up for - "2 of 4" when ended early. */
  const rounds = $derived(roundsDone(steps, run, plannedRounds));

  /** Reps staged for the open counted set, prefilled with its target. */
  let stagedReps = $state(0);
  let stagedFor = -1;
  $effect(() => {
    if (step?.kind === 'work' && step.seconds === undefined && stagedFor !== run.stepIndex) {
      stagedFor = run.stepIndex;
      stagedReps = step.reps ?? 10;
    }
  });

  // --- Clock ---
  let ticker: ReturnType<typeof setInterval> | null = null;
  /** The service owns the clock while the page is hidden; the page catches up when it's back. */
  let held = false;

  function tick() {
    const t = Date.now();
    // Held (hidden, the service owns the clock): lastTickAt must stay where
    // it was, or the time spent hidden is lost and the page wakes up behind
    // the notification - then publishes that stale plan over the right one.
    if (held) return;
    if (!running) { lastTickAt = t; return; }
    const before = run.stepIndex;
    run = tickCircuitRun(steps, run, t - lastTickAt);
    lastTickAt = t;
    if (run.stepIndex !== before) onStepChanged();
    else if (phaseKey() !== lastPhaseKey) {
      // A repeater's hang ended or its rest did: the beep for the switch.
      lastPhaseKey = phaseKey();
      lastTickSecond = -1;
      if (rep) cue(rep.phase === 'on' ? 'work' : 'rest');
    }
    cueCountdown();
    speakDue(t);
  }

  function syncTicker() {
    const shouldTick = running && !run.done;
    if (shouldTick && !ticker) ticker = setInterval(tick, 100);
    if (!shouldTick && ticker) { clearInterval(ticker); ticker = null; }
  }

  // --- Cues ---
  const sound = new CueSound({ sound: () => trainingState.timerBeepEnabled && !cueMute.muted, vibrate: () => trainingState.timerVibrateEnabled, volume: () => trainingState.timerCues.volume, preset: () => trainingState.timerCues.sound });
  const useLive = $derived(liveTimerAvailable() && trainingState.timerBackgroundAlerts);
  const liveActive = $derived(live.timerPlan !== null && live.serviceOk && useLive);
  let lastTickSecond = -1;
  let warnedStep = -1;

  function cue(kind: CueKind, immediate = false) {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (liveActive && !immediate) return;
    if (kind === 'tick' && !trainingState.timerCountdownTicks) return;
    sound.play(kind);
  }

  function onStepChanged(immediate = false) {
    lastTickSecond = -1;
    lastPhaseKey = phaseKey();
    if (run.done) { cue('done', immediate); return; }
    const s = currentStep(steps, run);
    if (s) cue(s.kind === 'work' ? 'work' : s.kind === 'leadIn' ? 'leadIn' : 'rest', immediate);
  }

  function cueCountdown() {
    const left = dialRemaining;
    if (left === undefined || run.done) return;
    const second = Math.ceil(left);
    if (trainingState.timerWarnBeforeEnd && step?.kind === 'roundRest' && second === WARN_SECONDS && warnedStep !== run.stepIndex) {
      warnedStep = run.stepIndex;
      cue('warn');
    }
    if (left > 0 && second <= 3 && second !== lastTickSecond) {
      lastTickSecond = second;
      cue('tick');
    }
  }

  // --- Taps ---
  function finishStep() {
    sound.unlock();
    const counted = step?.kind === 'work' && step.seconds === undefined;
    run = finishCircuitStep(steps, run, counted ? stagedReps : undefined);
    lastTickAt = Date.now();
    onStepChanged(true);
  }
  function skipStep() {
    run = skipCircuitStep(steps, run);
    lastTickAt = Date.now();
    onStepChanged(true);
  }
  /** Bumped when the run changes without changing step (back, restart), so the notification's plan is re-made. */
  let planNonce = $state(0);
  function back() {
    sound.unlock();
    tick();
    const before = run.stepIndex;
    run = previousCircuitStep(steps, run);
    lastTickAt = Date.now();
    planNonce++;
    if (run.stepIndex !== before) onStepChanged(true);
  }
  let confirmRestart = $state(false);
  function restart() {
    confirmEnd = false;
    sound.unlock();
    confirmRestart = false;
    stoppedEarly = false;
    steps = circuitSteps(group, members, leadIn);
    run = startCircuitRun();
    running = true;
    lastTickAt = Date.now();
    stagedFor = -1;
    lastTickSecond = -1;
    warnedStep = -1;
    planNonce++;
    onStepChanged(true);
  }
  let volumeOpen = $state(false);
  /** The member whose details are open (by index), or null. */
  let infoMember = $state<number | null>(null);
  function toggle() {
    sound.unlock();
    if (trainingState.timerBackgroundAlerts) void ensureTimerAlertPermission();
    tick();
    running = !running;
    lastTickAt = Date.now();
  }
  /** The End menu is open: finish now, or after the round under way. */
  let confirmEnd = $state(false);
  /** Whether "after this round" means something: a set or switch of a round that is not the last. */
  const canEndAfterRound = $derived(
    !!step && (step.kind === 'work' || step.kind === 'transition') && currentRound(steps, run) < progress.rounds - 1,
  );
  /** Ends the run here: what was done is logged, the set under way and the rest are dropped. */
  function endNow() {
    tick();
    confirmEnd = false;
    stoppedEarly = true;
    run = { ...run, done: true };
  }
  /** The round under way is played out, then the run is over: no rest and no further rounds. */
  function endAfterRound() {
    tick();
    confirmEnd = false;
    stoppedEarly = true;
    steps = stepsEndingAfterRound(steps, currentRound(steps, run));
    planNonce++;
    save();
  }
  function correct(by: number) {
    if (!previous) return;
    const value = run.results[previous.slotId]?.[previous.round];
    if (typeof value !== 'number') return;
    run = setCircuitResult(run, previous.slotId, previous.round, Math.max(0, value + by));
  }
  /** How hard the circuit was - optional, and only written to members that track difficulty. */
  let difficulty = $state<number | undefined>(undefined);
  const tracksDifficulty = (slot: ExerciseSlot) =>
    (slot.activeParameters ?? trainingState.exerciseTypes.find((t) => t.id === slot.typeId)?.parameters ?? []).includes('difficulty');
  const anyTracksDifficulty = $derived(members.some((m) => tracksDifficulty(m.slot)));
  function log() {
    forget();
    const values = $state.snapshot(logged) as Record<string, ExerciseValues | undefined>;
    if (difficulty !== undefined) {
      for (const m of members) if (values[m.slot.id] && tracksDifficulty(m.slot)) values[m.slot.id] = { ...values[m.slot.id]!, difficulty };
    }
    onLog(values);
  }
  /** A member corrected on the summary: back to the summary with its numbers changed. Per-set reps the sheet can't show are kept. */
  function saveEdit(values: ExerciseValues) {
    const id = editingId;
    if (!id) return;
    const was = logged[id];
    const next = { ...values };
    if (next.reps === undefined && Array.isArray(was?.reps)) next.reps = was.reps;
    edits[id] = next;
    editingId = null;
  }
  // --- Set details: weight, angle... for one set, behind a button ---
  /** The set whose details are open. */
  let detailFor = $state<{ member: number; round: number } | null>(null);
  /** The per-set numbers a member can have besides its reps (which the stepper holds). */
  function detailKeysOf(member: number): PerSetKey[] {
    const slot = members[member]?.slot;
    if (!slot) return [];
    const tracked = paramsWithValues(slot.activeParameters ?? trainingState.exerciseTypes.find((t) => t.id === slot.typeId)?.parameters ?? [], members[member].values);
    return perSetKeysFor(tracked, trainingState.exerciseTypes.find((t) => t.id === slot.typeId)?.perSetParameters).filter((k) => k !== 'reps');
  }
  /** The set the button is about: the one under way, or the one just finished while resting. */
  const detailTarget = $derived.by(() => {
    if (step?.kind === 'work') return { member: step.member, round: step.round };
    if (previous) return { member: previous.member, round: previous.round };
    return null;
  });
  const detailTargetKeys = $derived(detailTarget ? detailKeysOf(detailTarget.member) : []);
  function saveDetail(row: import('../../lib/exercise/setRows').SetRow) {
    if (!detailFor) return;
    run = setCircuitDetail(run, members[detailFor.member].slot.id, detailFor.round, row);
    detailFor = null;
  }
  /** Closing the summary without logging drops what the run recorded: asked first when it recorded anything. */
  async function discard() {
    if (progress.sets > 0 && !(await showConfirm('Close without logging?', `The ${progress.sets} ${progress.sets === 1 ? 'set' : 'sets'} this run recorded will not be logged.`, { ok: 'Close without logging', cancel: 'Keep it' }))) return;
    forget();
    onClose();
  }

  // --- Adjusting a single exercise while it runs ---
  let adjusting = $state(false);
  /** The numbers the run uses now: the member's, with the rest between sets that the group holds. */
  const soloValues = $derived<ExerciseValues>(!solo || !members[0] ? {} : variant === 'pacer' ? { ...members[0].values } : { ...members[0].values, timeBetweenSets: group.roundRest ?? 0 });
  /**
   * New numbers for the run, applied from where it stands: the steps are made again and the run keeps its place
   * (and what it has recorded). A longer rest or one more problem shows up at once; nothing already done is lost.
   */
  function adjust(next: ExerciseValues, nextLeadIn: number) {
    if (!solo || !members[0]) return;
    const made = soloRun({ ...next, leadIn: nextLeadIn }, { name: group.name });
    const nextCfg: Cfg = { group: { ...made.group, id: group.id }, members: [memberOf(members[0].slot, made.values)], leadIn: made.leadIn };
    const nextSteps = circuitSteps(nextCfg.group, nextCfg.members, nextCfg.leadIn);
    run = replanRun(steps, run, nextSteps);
    cfg = nextCfg;
    steps = nextSteps;
    stoppedEarly = false;
    lastTickAt = Date.now();
    stagedFor = -1;
    planNonce++;
    save();
  }

  // --- The Android service and the page's own lifecycle ---
  /** The announcements still to come, for when the page (not the service) is the one speaking. */
  let speakQueue: { at: number; text?: string }[] = [];
  function syncLive() {
    live.circuitRunning = true;
    // The phone's speech engine tells how long phrases really take; until it has, the plan uses an estimate and is made again.
    const speech = $state.snapshot(trainingState.timerCues.speech);
    const meter = measurerFor(speech);
    const plan = buildCircuitLive({
      steps, state: run, running, name: group.name || 'Circuit', memberName,
      ticks: trainingState.timerCountdownTicks, warningSeconds: trainingState.timerWarnBeforeEnd ? WARN_SECONDS : 0,
      announce: trainingState.timerCues.announce, speechRate: speech.rate,
      measure: liveTimerAvailable() ? meter.measure : undefined,
    }, Date.now());
    const unknown = meter.missing();
    if (unknown.length > 0) void measureMissing(unknown, speech).then((learned) => { if (learned) planNonce++; });
    speakQueue = plan ? plan.cues.filter((c) => c.kind === 'speak') : [];
    if (!useLive) { live.timerPlan = null; live.timerFinished = false; return; }
    live.timerFinished = !plan && run.done;
    live.timerPlan = plan;
  }
  /** Speaks what has come due - unless the service does, or the page is hidden. */
  function speakDue(t: number) {
    if (speakQueue.length === 0 || speakQueue[0].at > t) return;
    const due = speakQueue.filter((c) => c.at <= t);
    speakQueue = speakQueue.filter((c) => c.at > t);
    const last = due[due.length - 1];
    if (last?.text && !liveActive && !cueMute.muted && document.visibilityState !== 'hidden') speakText(last.text, trainingState.timerCues.volume, trainingState.timerCues.speech.rate, trainingState.timerCues.speech.pitch);
  }

  // `run` is replaced on every 100 ms tick, so an effect that reads it re-runs every tick - sending the whole plan to
  // Android ten times a second. These deriveds only change when the step or the results do, and the effects follow them.
  const stepKey = $derived(`${run.stepIndex}:${run.done}`);
  const resultsKey = $derived(JSON.stringify([run.results, run.extras]));
  $effect(() => {
    // exerciseTypes: after a cold restore the notification is made before the names load, and says "Unknown" until the plan is made again.
    void [stepKey, running, useLive, planNonce, trainingState.exerciseTypes.length, trainingState.timerCountdownTicks, trainingState.timerWarnBeforeEnd, JSON.stringify(trainingState.timerCues.announce), JSON.stringify(trainingState.timerCues.speech)];
    untrack(() => {
      syncLive();
      syncTicker();
      save();
    });
  });
  // Corrections and reps change the saved run but not the plan.
  $effect(() => {
    void resultsKey;
    untrack(save);
  });

  // Pausing the session pauses the circuit with it (on Android with the timer service, the service does that itself),
  // and resuming resumes it - but only a circuit this pause stopped: one paused by hand stays paused.
  let pausedBySession = false;
  $effect(() => {
    const paused = trainingState.sessionStore.isPaused;
    untrack(() => {
      if (useLive || run.done) return;
      if (paused && running) {
        tick();
        running = false;
        pausedBySession = true;
      } else if (!paused && pausedBySession) {
        pausedBySession = false;
        running = true;
        lastTickAt = Date.now();
      }
    });
  });

  function applyLiveAction({ kind, at }: LiveAction) {
    if (kind === 'done' || kind === 'skip') {
      // Done / Skip in the notification: the run is brought up to the moment of the press, then that step is ended -
      // a set as done (a counted one with its target reps) or as skipped, a rest or the get-ready by moving on.
      if (!running || run.done) return;
      run = tickCircuitRun(steps, run, Math.max(0, at - lastTickAt));
      lastTickAt = at;
      const open = step?.kind === 'work' && step.seconds === undefined;
      if (open) stagedReps = step.reps ?? stagedReps;
      if (run.done) return;
      if (kind === 'skip' && variant !== 'pacer') skipStep();
      else finishStep();
      return;
    }
    if (kind !== 'pause' && kind !== 'resume') return;
    if (kind === 'pause' && running) {
      run = tickCircuitRun(steps, run, Math.max(0, at - lastTickAt));
      running = false;
    } else if (kind === 'resume' && !running) {
      running = true;
    }
    lastTickAt = at;
  }
  $effect(() => onLiveAction(applyLiveAction));

  /**
   * No Android service to carry the timer (it isn't there, or Android refused it): hand the next moments to
   * scheduled notifications instead. Taken back when the app is shown again.
   */
  function scheduleFallbackAlerts() {
    if (!trainingState.timerBackgroundAlerts || !running || run.done) return;
    tick();
    void scheduleTimerAlerts(circuitAlerts({ steps, state: run, running, name: group.name || memberName(0) || 'Timer', memberName, warningSeconds: trainingState.timerWarnBeforeEnd ? WARN_SECONDS : 0 }, Date.now()));
  }
  // The service can fail after the app was already hidden (Android answers the first update late): fall back then.
  $effect(() => {
    if (live.serviceOk) return;
    untrack(() => { if (document.visibilityState === 'hidden') scheduleFallbackAlerts(); });
  });

  async function onVisibility() {
    if (document.visibilityState === 'hidden') {
      held = liveActive;
      if (!liveActive) scheduleFallbackAlerts();
      return;
    }
    void cancelTimerAlerts();
    if (held) await collectLiveActions();
    held = false;
    tick();
  }
  $effect(() => {
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  });

  const screenLock = new ScreenWakeLock();
  $effect(() => {
    if (running && !run.done && trainingState.timerKeepAwakeEnabled) void screenLock.acquire();
    else screenLock.release();
  });

  onDestroy(() => {
    void cancelTimerAlerts();
    if (ticker) clearInterval(ticker);
    screenLock.release();
    resetCircuitHud();
    live.circuitRunning = false;
    live.timerPlan = null;
    live.timerFinished = false;
  });

  backWhile(() => visible, () => onMinimize());

  // --- Display ---
  /** The exercise on now, or coming up during a rest. */
  const focus = $derived(step?.kind === 'work' ? step.member : upcoming?.member);
  /** The dial's word: "Go", or "Hang 3/6" / "Rest 3/6" inside a repeater set. */
  const stepWord = $derived(
    step?.kind === 'leadIn' ? 'Get ready'
      : step?.kind === 'work' ? (rep && step.interval ? `${rep.phase === 'on' ? (step.interval.label ?? 'Hang') : repRestWord(step.interval.label ?? 'Hang')} ${rep.rep}/${step.interval.reps}` : step.label ? `${step.label} ${step.round + 1}/${plannedRounds}` : 'Go')
      : step?.kind === 'roundRest' ? 'Rest'
      : 'Switch',
  );
  /** Not started yet: waiting for Start (a single exercise or the pacer doesn't begin by itself). */
  /** A small window (pop-up over an audiobook, split screen, watch size): only the clock and the buttons to go on. */
  const mini = $derived(miniViewOn(trainingState.tunableOn('session.miniView')));
  const neverStarted = $derived(!running && !run.done && run.stepIndex === 0 && run.stepElapsedMs === 0);
  const phaseLabel = $derived(neverStarted ? 'Ready' : !running ? 'Paused' : stepWord);
  /** "round" for a circuit, "set" for a single exercise, "problem" for the pacer. */
  const unitWord = $derived(variant === 'pacer' ? 'problem' : solo ? 'set' : 'round');
  const headline = $derived(solo && !run.done ? `${unitWord === 'problem' ? 'Problem' : 'Set'} ${Math.min(progress.round, plannedRounds)}/${plannedRounds}` : '');
  const clockText = $derived(
    !step ? '' : dialRemaining !== undefined ? formatClock(Math.ceil(dialRemaining) * 1000) : formatClock(run.stepElapsedMs),
  );
  /** What the minimised pill and the session bubble show. */
  $effect(() => {
    circuitHud.active = !run.done;
    circuitHud.phase = phaseLabel;
    circuitHud.exercise = focus !== undefined ? memberName(focus) : (group.name || 'Circuit');
    circuitHud.time = clockText;
    circuitHud.running = running;
    circuitHud.accent = accent;
    circuitHud.started = !neverStarted;
    circuitHud.sets = progress.sets;
    circuitHud.name = group.name || 'Circuit';
  });
  setCircuitToggle(() => toggle());
  // Stopping the session logs what this run has recorded so far, then drops the run.
  setCircuitSettler(() => {
    tick();
    return $state.snapshot(logged) as Record<string, ExerciseValues | undefined>;
  });
  /** This round's sets, in order, with where each stands - the whole round at a glance. */
  const roundSets = $derived(
    steps.filter((s): s is Extract<CircuitStep, { kind: 'work' }> => s.kind === 'work' && s.round === progress.round - 1)
      .map((s) => {
        const result = run.results[s.slotId]?.[s.round];
        const here = step?.kind === 'work' && step.slotId === s.slotId && step.round === s.round;
        return { s, state: here ? 'now' : result === undefined ? 'next' : result === null ? 'skipped' : 'done' } as const;
      }),
  );
  const accent = $derived(
    run.done ? 'var(--color-success)'
      : step?.kind === 'leadIn' ? 'var(--color-warning)'
      : step?.kind === 'work' ? (rep?.phase === 'off' ? 'var(--color-primary)' : 'var(--color-danger)')
      : 'var(--color-primary)',
  );
  const RING = 2 * Math.PI * 45;
  const fraction = $derived.by(() => {
    if (!step || dialRemaining === undefined) return 0;
    const total = rep ? rep.length : step.kind === 'work' ? step.seconds ?? 0 : step.seconds;
    return total > 0 ? Math.max(0, Math.min(1, 1 - dialRemaining / total)) : 0;
  });
  const correctable = $derived(
    step && step.kind !== 'work' && previous && previous.seconds === undefined && typeof run.results[previous.slotId]?.[previous.round] === 'number',
  );
  function targetText(s: Extract<CircuitStep, { kind: 'work' }>): string {
    if (s.seconds !== undefined) return s.reps && s.reps > 1 ? `${s.reps} reps · ${formatClock(s.seconds * 1000)}` : formatClock(s.seconds * 1000);
    return s.reps ? `${s.reps} reps` : 'at your pace';
  }
</script>

<div class="fixed inset-0 z-[112] safe-y bg-app-bg flex flex-col {visible ? '' : 'hidden'}">
  <!-- Header: the controls on one row, the title under them on a narrow screen (beside them in landscape). The compact
       view has its own, smaller one. -->
  {#if !mini || run.done}
  <div class="shrink-0 flex flex-wrap items-center justify-between gap-x-2 px-4 pt-4 pb-1 short:flex-nowrap short:pt-2 short:pb-2 mini:flex-nowrap mini:px-1 mini:pt-1 mini:pb-0">
    <button onclick={onMinimize} class="btn-icon -ml-2 mini:ml-0" aria-label={solo ? 'Minimise — the timer keeps running' : 'Minimise — the circuit keeps running'}>
      <Icon icon="ic:baseline-keyboard-arrow-down" class="text-2xl" />
    </button>
    <div class="text-center min-w-0 order-last basis-full pb-2 short:order-none short:basis-auto short:flex-1 short:pb-0 mini:order-none mini:basis-auto mini:flex-1 mini:pb-0">
      {#if solo}
        <p class="text-caption uppercase text-content-subtle tracking-widest truncate">{memberName(0) || group.name || 'Timer'}</p>
        <p class="text-label text-content-muted tabular-nums truncate">{headline}{#if lastRound} · <span class="text-warning">last {unitWord}</span>{/if}</p>
      {:else}
        <p class="text-caption uppercase text-content-subtle tracking-widest truncate">{group.name || 'Circuit'}</p>
        <p class="text-label text-content-muted tabular-nums truncate">Round {Math.min(progress.round, plannedRounds)}/{plannedRounds} · {progress.sets}/{progress.totalSets} sets{#if lastRound} · <span class="text-warning">last round</span>{/if}</p>
      {/if}
    </div>
    {#if !run.done}
      <div class="flex items-center gap-1 -mr-2">
        <VolumeControl bind:open={volumeOpen} />
        {#if solo}
          <button onclick={() => { confirmEnd = false; confirmRestart = false; adjusting = true; }} class="btn-icon" aria-label="Adjust the numbers" title="Change the timing while it runs">
            <Icon icon="ic:baseline-tune" class="text-xl" />
          </button>
        {/if}
        <button onclick={() => { confirmEnd = false; confirmRestart = true; }} class="btn-icon" aria-label={solo ? 'Restart' : 'Restart the circuit'} title="Restart from the beginning">
          <Icon icon="ic:baseline-restart-alt" class="text-xl" />
        </button>
        <button onclick={() => { confirmRestart = false; confirmEnd = !confirmEnd; }} aria-expanded={confirmEnd} class="btn-quiet px-3 text-label font-bold {confirmEnd ? 'text-danger' : 'text-content-subtle hover:text-danger'}">End</button>
      </div>
    {:else}
      <span class="w-10"></span>
    {/if}
  </div>
  {/if}

  {#if volumeOpen && !run.done}
    <VolumeBar onclose={() => (volumeOpen = false)} />
  {/if}

  {#if confirmRestart && !run.done}
    <Sheet title="Restart?" level="nested" onClose={() => (confirmRestart = false)}>
      <p class="text-body text-content">Restart from {solo ? 'the beginning' : 'round 1'}? This run's progress is dropped.</p>
      {#snippet footer()}
        <button onclick={restart} class="btn btn-danger flex-1">Restart</button>
        <button onclick={() => (confirmRestart = false)} class="btn btn-ghost">Cancel</button>
      {/snippet}
    </Sheet>
  {/if}

  {#if confirmEnd && !run.done}
    <!-- End early: a round fewer is a smaller circuit, logged as what was done. -->
    <Sheet title="End early?" level="nested" onClose={() => (confirmEnd = false)}>
      <p class="text-body text-content">End {solo ? 'here' : 'the circuit here'}? Only the sets you did are logged{progress.sets > 0 ? ` (${progress.sets} so far)` : ''}.</p>
      <div class="space-y-2">
        {#if canEndAfterRound}
          <button onclick={endAfterRound} class="btn btn-primary w-full">Finish this {unitWord}</button>
        {/if}
        <button onclick={endNow} class="btn btn-danger w-full">End now</button>
      </div>
      {#snippet footer()}
        <button onclick={() => (confirmEnd = false)} class="btn btn-ghost flex-1">Keep going</button>
      {/snippet}
    </Sheet>
  {/if}

  {#if run.done}
    <!-- Summary -->
    <div class="flex-1 min-h-0 overflow-y-auto no-scrollbar px-6 py-4 short:py-2 mini:px-3 mini:py-1 w-full max-w-lg mx-auto space-y-3 short:space-y-2">
      <div class="text-center space-y-0.5">
        <p class="text-section uppercase tracking-[0.2em] {rounds.done < rounds.planned ? 'text-warning' : 'text-success'}">{rounds.done < rounds.planned ? 'Ended early' : 'Done'}</p>
        <p class="text-label text-content-muted tabular-nums">{rounds.done} of {rounds.planned} {unitWord}{rounds.planned === 1 ? '' : 's'} done</p>
      </div>
      {#each members as m, i (m.slot.id)}
        {@const results = run.results[m.slot.id] ?? []}
        <svelte:element
          this={logged[m.slot.id] ? 'button' : 'div'}
          onclick={logged[m.slot.id] ? () => (editingId = m.slot.id) : undefined}
          role={logged[m.slot.id] ? 'button' : undefined}
          class="w-full text-left p-3 rounded-card border border-border bg-surface/40 flex items-center gap-3 {logged[m.slot.id] ? 'hover:bg-surface/70 active:scale-[0.99] transition-all' : ''}"
        >
          <div class="min-w-0 flex-1">
            <p class="text-body font-bold text-content truncate">{memberName(i)}</p>
            <p class="text-caption text-content-subtle tabular-nums">
              {#if results.length === 0}Not done{:else}{#if logged[m.slot.id] && formatPerSet(logged[m.slot.id]!, 'weight', (n) => String(Math.round(displayWeight(n, trainingState.units.weight) * 10) / 10))}{formatPerSet(logged[m.slot.id]!, 'weight', (n) => String(Math.round(displayWeight(n, trainingState.units.weight) * 10) / 10))} {trainingState.units.weight} ·{' '}{/if}{results.map((v) => v === null || v === undefined ? '–' : isTimedMember(m.values) ? formatClock(v * 1000) : `${v}`).join(' · ')}{/if}
            </p>
          </div>
          {#if logged[m.slot.id]}
            <Icon icon="ic:baseline-edit" class="text-base text-content-subtle shrink-0" />
            <Icon icon="ic:baseline-check-circle" class="text-lg text-success shrink-0" />
          {/if}
        </svelte:element>
      {/each}
      {#if anyTracksDifficulty}
        <div class="space-y-1.5 pt-1">
          <span class="flex items-baseline justify-between gap-2">
            <span class="text-label text-content-subtle">{PARAMETER_LABELS.difficulty}</span>
            <span class="text-caption text-content-muted tabular-nums">{difficulty ?? '—'}</span>
          </span>
          <RangeSlider value={difficulty ?? 5} label={PARAMETER_LABELS.difficulty} onchange={(v) => difficulty = v} />
        </div>
      {/if}
    </div>
    <div class="shrink-0 px-6 pb-8 short:pb-2 mini:px-3 mini:pb-1 space-y-2 mini:space-y-0 w-full max-w-lg mx-auto">
      <button onclick={log} class="btn w-full py-4 mini:py-2 bg-success hover:bg-success-hover text-on-primary active:scale-[0.98]">
        <Icon icon="ic:baseline-check" class="text-base" /> {logLabel ?? (solo ? 'Log' : 'Log circuit')}
      </button>
      {#if onSavePreset && members[0]}
        <button onclick={() => onSavePreset(soloValues, leadIn)} class="btn btn-ghost w-full"><Icon icon="ic:baseline-bookmark-add" class="text-base" /> Save as a preset</button>
      {/if}
      <button onclick={discard} class="btn btn-ghost w-full font-normal text-content-subtle">Close without logging</button>
    </div>
  {:else if step && mini}
    <!-- The compact view: what is on and its clock, then the buttons - under it when the window is tall, beside it
         when wide, icons only when narrow. The window is the container (see the styles at the end). -->
    <div class="crmini flex-1 min-h-0 flex flex-col">
      <div class="shrink-0 flex items-center gap-0.5 px-1 pt-1">
        <button onclick={onMinimize} class="btn-icon shrink-0" aria-label={solo ? 'Minimise — the timer keeps running' : 'Minimise — the circuit keeps running'}>
          <Icon icon="ic:baseline-keyboard-arrow-down" class="text-2xl" />
        </button>
        <p class="min-w-0 flex-1 truncate text-label text-content-muted tabular-nums">
          <b class="text-content">{solo ? memberName(0) || group.name || 'Timer' : group.name || 'Circuit'}</b>
          <span class="meta">· {solo ? headline : `Round ${Math.min(progress.round, plannedRounds)}/${plannedRounds} · ${progress.sets}/${progress.totalSets}`}{#if lastRound}{' '}<span class="text-warning">last</span>{/if}</span>
        </p>
        <button
          onclick={toggleCueMute}
          class="btn-icon shrink-0 {cueMute.muted ? 'text-warning bg-warning/15' : ''}"
          aria-label={cueMute.muted ? 'Sound is off for this session - turn it on' : 'Mute sound for this session'}
          aria-pressed={cueMute.muted}
        >
          <Icon icon={cueMute.muted ? 'ic:baseline-volume-off' : 'ic:baseline-volume-up'} class="text-xl" />
        </button>
        <button onclick={() => { confirmRestart = false; confirmEnd = !confirmEnd; }} aria-expanded={confirmEnd} class="btn-quiet shrink-0 px-2.5 text-label font-bold text-content-subtle hover:text-danger">End</button>
      </div>

      <div class="stage flex-1 min-h-0">
        <div class="info min-w-0 min-h-0 px-3">
          <p class="state" style="color: {accent};">{stepWord}</p>
          {#if step.kind === 'work' && step.seconds === undefined && !neverStarted}
            <!-- A counted set: the reps are the number to set, the clock runs quietly under them. -->
            <div class="flex items-center gap-2">
              <button onclick={() => (stagedReps = Math.max(0, stagedReps - 1))} class="w-11 h-11 shrink-0 rounded-full grid place-items-center bg-surface-elevated text-content border border-border-strong active:scale-90" aria-label="One fewer rep">
                <Icon icon="ic:baseline-remove" class="text-2xl" />
              </button>
              <span class="big tabular-nums min-w-[2ch] text-center" aria-label="{stagedReps} reps done">{stagedReps}</span>
              <button onclick={() => (stagedReps += 1)} class="w-11 h-11 shrink-0 rounded-full grid place-items-center bg-surface-elevated text-content border border-border-strong active:scale-90" aria-label="One more rep">
                <Icon icon="ic:baseline-add" class="text-2xl" />
              </button>
            </div>
            <p class="sub text-content-subtle tabular-nums">{step.reps ? `target ${step.reps} · ` : ''}{formatClock(run.stepElapsedMs)}</p>
          {:else if step.kind === 'work' && step.seconds === undefined}
            <p class="big tabular-nums">{step.reps ?? '✓'}</p>
          {:else}
            <p class="big tabular-nums">{formatClock(Math.ceil(dialRemaining ?? 0) * 1000)}</p>
          {/if}
          {#if step.kind === 'work'}
            <p class="who" title={memberName(step.member)}>{memberName(step.member)}</p>
          {:else if upcoming}
            <p class="who text-content-muted">Next: {solo ? `${unitWord === 'problem' ? 'Problem' : 'Set'} ${upcoming.round + 1}` : memberName(upcoming.member)}</p>
          {/if}
          <div class="bar" aria-hidden="true"><span style="width: {Math.max(0, Math.min(1, 1 - fraction)) * 100}%; background: {accent};"></span></div>
        </div>

        <div class="actions">
          {#if neverStarted}
            <button onclick={toggle} class="act primary text-on-primary" style="background: {accent};"><Icon icon="ic:baseline-play-arrow" class="text-2xl" /><span class="lbl">Start</span></button>
          {:else}
            {#if step.kind === 'work' && step.seconds === undefined}
              <button onclick={finishStep} class="act primary text-on-primary" style="background: {accent};" aria-label="Done, {stagedReps} reps"><Icon icon="ic:baseline-check-circle" class="text-2xl" /><span class="lbl">Done</span></button>
            {:else if step.kind === 'leadIn'}
              <button onclick={finishStep} class="act primary btn-primary"><Icon icon="ic:baseline-play-arrow" class="text-2xl" /><span class="lbl">Ready</span></button>
            {/if}
            <button onclick={back} class="act btn-secondary" aria-label="Previous step: restart this step, or go back to the one before" title="Back"><Icon icon="ic:baseline-skip-previous" class="text-2xl" /><span class="lbl">Back</span></button>
            {@const pauseLeads = !(step.kind === 'work' && step.seconds === undefined) && step.kind !== 'leadIn'}
            <button onclick={toggle} class="act {pauseLeads ? 'primary' : ''} {running ? 'btn-secondary' : 'text-on-primary'}" style={running ? '' : `background: ${accent};`} aria-label={running ? 'Pause' : 'Resume'}>
              <Icon icon={running ? 'ic:baseline-pause' : 'ic:baseline-play-arrow'} class="text-2xl" /><span class="lbl">{running ? 'Pause' : 'Resume'}</span>
            </button>
            {#if step.kind === 'work' && step.seconds !== undefined}
              <button onclick={finishStep} class="act btn-secondary" aria-label={variant === 'pacer' ? 'Next problem' : 'Done early'} title={variant === 'pacer' ? 'Next problem' : 'Done early'}>
                <Icon icon={variant === 'pacer' ? 'ic:baseline-skip-next' : 'ic:baseline-check'} class="text-2xl" /><span class="lbl">{variant === 'pacer' ? 'Next' : 'Done'}</span>
              </button>
            {/if}
            {#if step.kind !== 'leadIn' && variant !== 'pacer'}
              <button onclick={skipStep} class="act btn-secondary" aria-label={step.kind === 'work' ? 'Skip set' : 'Skip rest'} title={step.kind === 'work' ? 'Skip set' : 'Skip rest'}>
                <Icon icon="ic:baseline-skip-next" class="text-2xl" /><span class="lbl">Skip</span>
              </button>
            {/if}
          {/if}
        </div>
      </div>
    </div>
  {:else if step}
   <!-- What is on, what is next and the round: one block under the dial (beside it in landscape), so it never runs into the buttons. -->
   {#snippet aside(landscape: boolean)}
    {#if step && step.kind !== 'work' && upcoming}
      <p class="text-body text-content-muted {landscape ? '' : 'text-center'}">Next: <b class="text-content">{solo ? `${unitWord === 'problem' ? 'Problem' : 'Set'} ${upcoming.round + 1}` : memberName(upcoming.member)}</b> · {targetText(upcoming)}</p>
    {/if}
    {#if focus !== undefined && !title}
      <!-- The exercise's note on one line; a tap opens what to do (details, notes, how-to) without leaving the run. -->
      <button onclick={() => (infoMember = focus)} class="w-full max-w-sm min-h-11 flex items-center gap-2 px-3 py-2 rounded-control bg-surface-elevated/40 border border-border text-left hover:border-border-strong transition-colors" aria-label="How to do {memberName(focus)}">
        <Icon icon="ic:outline-info" class="text-lg text-content-subtle shrink-0" />
        <span class="min-w-0 flex-1 text-caption text-content-muted line-clamp-2 break-words">{members[focus].values.notes?.trim() || `${memberName(focus)} — how to, details`}</span>
        <Icon icon="ic:baseline-chevron-right" class="text-base text-content-subtle shrink-0" />
      </button>
    {/if}
    {#if roundSets.length > 1}
      <div class="flex flex-wrap items-center gap-1.5 {landscape ? '' : 'justify-center max-w-sm'}" aria-label="This round">
        {#each roundSets as { s, state } (s.slotId)}
          <span class="px-2.5 py-1 rounded-full text-caption border flex items-center gap-1 max-w-full
            {state === 'now' ? 'border-transparent text-on-primary font-bold' : state === 'done' ? 'border-success/40 text-success bg-success/10' : state === 'skipped' ? 'border-border text-content-subtle line-through' : 'border-border text-content-muted'}"
            style={state === 'now' ? `background: ${accent};` : ''}>
            {#if state === 'done'}<Icon icon="ic:baseline-check" class="text-xs shrink-0" />{/if}
            <span class="truncate">{memberName(s.member)}</span>
          </span>
        {/each}
      </div>
    {/if}
    {#if correctable && previous}
      <!-- The set just finished, correctable while resting: Done kept the flow, this keeps the record honest. -->
      <div class="flex items-center gap-3 {landscape ? 'justify-between' : ''}">
        <span class="text-label text-content-subtle min-w-0 truncate">{memberName(previous.member)}</span>
        <span class="flex items-center gap-2">
          <button onclick={() => correct(-1)} class="w-11 h-11 rounded-full grid place-items-center bg-surface-elevated text-content border border-border-strong active:scale-90" aria-label="One fewer rep">
            <Icon icon="ic:baseline-remove" class="text-xl" />
          </button>
          <span class="w-8 text-center text-metric text-content tabular-nums">{run.results[previous.slotId]?.[previous.round]}</span>
          <button onclick={() => correct(1)} class="w-11 h-11 rounded-full grid place-items-center bg-surface-elevated text-content border border-border-strong active:scale-90" aria-label="One more rep">
            <Icon icon="ic:baseline-add" class="text-xl" />
          </button>
        </span>
      </div>
    {/if}
   {/snippet}

   <!-- Portrait: the dial over its controls. A landscape phone has no height for that: side by side, extras dropped. -->
   <div class="flex-1 min-h-0 flex flex-col short:flex-row">
    <!-- The dial -->
    <div class="flex-1 min-h-0 min-w-0 flex flex-col items-center justify-center px-6 pt-2 pb-5 gap-4 short:px-4 short:py-1 short:gap-1">
      <!-- Sized by the room it has on both axes, so the dial fits in landscape too. -->
      <div class="flex-1 min-h-0 w-full grid place-items-center" style="container-type: size;">
        <div class="relative aspect-square" style="--dial: min(max(17rem, 46vmin), 28rem); width: min(var(--dial), 100cqw, 100cqh); container-type: inline-size;">
          <svg viewBox="0 0 100 100" class="absolute inset-0 w-full h-full -rotate-90">
            <circle cx="50" cy="50" r="45" fill="none" stroke="var(--color-surface-elevated)" stroke-width="5" />
            <circle cx="50" cy="50" r="45" fill="none" stroke={accent} stroke-width="5" stroke-linecap="round"
              stroke-dasharray="{(1 - fraction) * RING} {RING}" class="transition-[stroke-dasharray] duration-200 ease-linear" />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <p class="text-section uppercase tracking-[0.2em]" style="color: {accent};">
              {stepWord}
            </p>
            {#if step.kind === 'work' && step.seconds === undefined}
              <p class="text-[length:min(calc(var(--dial)*0.206),24cqw)] leading-none font-black text-content tabular-nums my-2">{step.reps ?? '✓'}</p>
              <p class="text-label text-content-subtle tabular-nums">{step.reps ? 'reps · ' : ''}{formatClock(run.stepElapsedMs)}</p>
            {:else}
              <p class="text-[length:min(calc(var(--dial)*0.206),24cqw)] leading-none font-black text-content tabular-nums my-2">{formatClock(Math.ceil(dialRemaining ?? 0) * 1000)}</p>
            {/if}
            {#if step.kind === 'work'}
              <p class="text-body font-bold text-content mt-1 break-words">{memberName(step.member)}</p>
            {/if}
          </div>
        </div>
      </div>

      <div class="short:hidden shrink-0 w-full flex flex-col items-center gap-3">
        {@render aside(false)}
      </div>
    </div>

    <!-- Controls -->
    <div class="shrink-0 px-6 pt-1 pb-8 space-y-3 short:w-[min(26rem,52%)] short:flex short:flex-col short:justify-center-safe short:px-5 short:pb-2 short:space-y-2.5 short:overflow-y-auto short:min-h-0">
      <div class="hidden short:flex short:order-last shrink-0 w-full flex-col items-stretch gap-2">
        {@render aside(true)}
      </div>

      {#if neverStarted}
        <button onclick={toggle} class="btn w-full py-5 short:py-3 text-on-primary active:scale-[0.98] shadow-xl" style="background: {accent};">
          <Icon icon="ic:baseline-play-arrow" class="text-xl" /> Start
        </button>
      {:else if step.kind === 'work' && step.seconds === undefined}
        <div class="flex items-center justify-between gap-3 px-1">
          <span class="text-label text-content-subtle">Reps done{step.reps ? ` (target ${step.reps})` : ''}</span>
          <div class="flex items-center gap-2">
            <button onclick={() => (stagedReps = Math.max(0, stagedReps - 1))} class="w-14 h-14 short:w-11 short:h-11 rounded-full grid place-items-center bg-surface-elevated text-content border border-border-strong active:scale-90" aria-label="One fewer rep">
              <Icon icon="ic:baseline-remove" class="text-2xl" />
            </button>
            <span class="w-10 text-center text-metric text-content tabular-nums">{stagedReps}</span>
            <button onclick={() => (stagedReps += 1)} class="w-14 h-14 short:w-11 short:h-11 rounded-full grid place-items-center bg-surface-elevated text-content border border-border-strong active:scale-90" aria-label="One more rep">
              <Icon icon="ic:baseline-add" class="text-2xl" />
            </button>
          </div>
        </div>
        <button onclick={finishStep} class="btn w-full py-5 short:py-3 text-on-primary active:scale-[0.98] shadow-xl" style="background: {accent};">
          <Icon icon="ic:baseline-check-circle" class="text-xl" /> Done
        </button>
      {:else if step.kind === 'leadIn'}
        <button onclick={finishStep} class="btn btn-primary w-full py-5 short:py-3 active:scale-[0.98]">I'm ready</button>
      {/if}
      {#if detailTarget && detailTargetKeys.length > 0}
        <button onclick={() => (detailFor = detailTarget)} class="btn w-full py-2 border border-dashed border-border-strong text-content-subtle hover:text-primary hover:border-primary/50 gap-1.5">
          <Icon icon="ic:baseline-tune" class="text-base" />
          {step?.kind === 'work' ? 'Set' : 'Last set'} details
          <span class="font-normal text-caption truncate min-w-0">({detailTargetKeys.map((k) => PARAMETER_LABELS[k as keyof typeof PARAMETER_LABELS] ?? k).join(', ')})</span>
        </button>
      {/if}
      {#if !neverStarted}
      <!-- Labels give way to icons (names kept for screen readers and as tooltips) when the row is too narrow for them:
           a pop-up window, split screen or a small phone. -->
      <div class="@container"><div class="flex items-center gap-2">
        <button onclick={back} class="btn btn-ghost flex-1 px-1 gap-1.5 whitespace-nowrap text-content-subtle" aria-label="Previous step: restart this step, or go back to the one before">
          <Icon icon="ic:baseline-skip-previous" class="text-base" /> <span class="@max-[20rem]:sr-only">Previous</span>
        </button>
        <button onclick={toggle} class="btn btn-ghost flex-1 px-1 gap-1.5 whitespace-nowrap text-content-subtle" title={running ? 'Pause' : 'Resume'}>
          <Icon icon={running ? 'ic:baseline-pause' : 'ic:baseline-play-arrow'} class="text-base" /> <span class="@max-[20rem]:sr-only">{running ? 'Pause' : 'Resume'}</span>
        </button>
        {#if step.kind === 'work' && step.seconds !== undefined}
          <button onclick={finishStep} class="btn btn-ghost flex-1 px-1 gap-1.5 whitespace-nowrap text-content-subtle" title={variant === 'pacer' ? 'Next problem' : 'Done early'}>
            <Icon icon={variant === 'pacer' ? 'ic:baseline-skip-next' : 'ic:baseline-check'} class="text-base" /> <span class="@max-[20rem]:sr-only">{variant === 'pacer' ? 'Next problem' : 'Done early'}</span>
          </button>
        {/if}
        {#if step.kind !== 'leadIn' && variant !== 'pacer'}
        <button onclick={skipStep} class="btn btn-ghost flex-1 px-1 gap-1.5 whitespace-nowrap text-content-subtle" title={step.kind === 'work' ? 'Skip set' : 'Skip rest'}>
          <Icon icon="ic:baseline-skip-next" class="text-base" /> <span class="@max-[20rem]:sr-only">{step.kind === 'work' ? 'Skip set' : 'Skip rest'}</span>
        </button>
        {/if}
      </div></div>
      {/if}
    </div>
   </div>
  {/if}
  {#if adjusting && solo}
    <RunAdjustSheet
      {variant}
      values={soloValues}
      {leadIn}
      {baseValues}
      onApply={(v, l) => { adjust(v, l); adjusting = false; }}
      onSavePreset={onSavePreset ? (v, l) => { adjust(v, l); onSavePreset(v, l); adjusting = false; } : undefined}
      onClose={() => (adjusting = false)}
    />
  {/if}

  {#if infoMember !== null && members[infoMember]}
    {@const m = members[infoMember]}
    <Sheet title={memberName(infoMember)} level="nested" onClose={() => (infoMember = null)}>
      <div><ExerciseDetails slot={m.slot} values={m.values} inGroup showHowTo /></div>
    </Sheet>
  {/if}

  {#if detailFor}
    {@const dm = members[detailFor.member]}
    <SetDetailSheet
      title={memberName(detailFor.member)}
      subtitle="Set {detailFor.round + 1} · its own numbers"
      keys={detailKeysOf(detailFor.member)}
      initial={detailDefaults(run, dm.values, dm.slot.id, detailFor.round, detailKeysOf(detailFor.member))}
      onSave={saveDetail}
      onCancel={() => (detailFor = null)}
    />
  {/if}

  {#if editingMember && logged[editingMember.slot.id]}
    <ExerciseLogSheet
      slot={{ ...editingMember.slot, logged: logged[editingMember.slot.id] }}
      saveLabel="Save"
      onSave={saveEdit}
      onCancel={() => (editingId = null)}
    />
  {/if}
</div>

<style>
  /* The compact view (see the markup): the window is the container, so what fits follows its shape and size, from a
     watch to a wide pop-up window. */
  .crmini { container: crmini / size; }
  .stage { display: flex; flex-direction: column; }
  .info { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: 0.2rem; overflow: hidden; }
  .state { font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.18em; }
  .big { font-weight: 900; line-height: 1; font-size: clamp(2rem, 24cqmin, 7rem); color: var(--color-content); }
  .sub { font-size: 0.8125rem; }
  .who { font-weight: 700; font-size: clamp(0.875rem, 6cqmin, 1.375rem); line-height: 1.2; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bar { width: min(100%, 16rem); height: 4px; border-radius: 9999px; background: var(--color-surface-elevated); overflow: hidden; margin-top: 0.25rem; }
  .bar > span { display: block; height: 100%; border-radius: inherit; transition: width 0.2s linear; }
  .actions { flex-shrink: 0; display: flex; gap: 0.375rem; padding: 0.375rem 0.5rem 0.5rem; }
  .act { flex: 1 1 0; min-width: 0; min-height: 3rem; border-radius: 1rem; display: flex; align-items: center; justify-content: center; gap: 0.375rem; font-weight: 700; font-size: 0.875rem; transition: transform 0.1s; }
  .act:active { transform: scale(0.97); }
  .act.primary { flex-grow: 1.6; order: 9; }
  .lbl { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* Wide (a pop-up window, a landscape split half): the clock on the left, the buttons beside it - the main one across
     the top, the rest in two columns. */
  @container crmini (min-aspect-ratio: 4/3) and (min-height: 170px) {
    .stage { flex-direction: row; align-items: stretch; }
    .actions { width: min(50%, 20rem); display: grid; grid-template-columns: 1fr 1fr; align-content: center; padding: 0.5rem; }
    .act { min-height: 3.25rem; }
    .act.primary { grid-column: 1 / -1; order: -1; min-height: 3.5rem; }
  }
  /* In a row of four there is room for words only from about 400 px; the main button keeps its word longest. */
  @container crmini (max-width: 400px) and (max-aspect-ratio: 4/3) {
    .act:not(.primary) .lbl { display: none; }
  }
  @container crmini (max-width: 300px) {
    .act:not(.primary) .lbl { display: none; }
  }
  @container crmini (max-width: 260px) {
    .act.primary .lbl { display: none; }
  }
  @container crmini (max-width: 230px) {
    .act .lbl, .meta { display: none; }
  }
  @container crmini (max-height: 200px) {
    .who, .sub { display: none; }
  }
</style>
