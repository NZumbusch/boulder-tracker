import { arrangeSession, type EditEntry } from '../session/editList';
import type { BreakReason, ExerciseGroup, ExerciseSlot, ExerciseValues, ParameterBlock, PlannedBreak, SessionBreak, Workout } from '../types';
import type { AddedExerciseTarget } from '../preferences/migrate';
import {
  type ActiveSession,
  startSession,
  togglePause,
  pause,
  resume,
  isPaused,
  elapsedMs,
  elapsedMinutes,
  expectedMinutes,
  sessionProgress,
  isSessionComplete,
  currentSlot,
  logSlot,
  skipSlot,
  unfinishSlot,
  addSlot,
  addPlannedSlot,
  updateSlot,
  removeSlot,
  reorderSlots,
  regroupSlots,
  focusSlot,
  updateWorkout,
  toCompletedWorkout,
  syncSlotClock,
  phaseOf,
  slotElapsedMs,
} from '../session/activeSession';
import { sessionPace, type SessionPace } from '../session/sessionPace';
import { DEFAULT_SESSION_SETTINGS, type SessionSettings } from '../session/settings';
import { startExercise, pauseExercise, endWarmup, creditUnstarted, changeoverMinutes, wasStarted, segmentTotals, autoStartDue, releaseAutoStart } from '../session/phases';
import { startBreak, endBreak, describeOpenBreak, needsReason, explainBreak, unexplainedBreak, openBreakMs, duePlannedBreak, openBreakOver, skipPlannedBreak, unskipPlannedBreak, changeTakenBreak, passBreaks } from '../session/breaks';
import { generateId } from '../utils';
import { ACTIVE_SESSION_KEY, serializeSession, parseStoredSession } from '../session/persistSession';
import { log } from '../log';

/** A live session in a few words for the data log: which session, how far. */
function describeLive(s: ActiveSession): string {
  const w = s.workout;
  const done = w.exercises.filter((e) => e.logged).length;
  const skipped = w.exercises.filter((e) => e.skipped).length;
  return `${w.id}${s.sourceWorkoutId && s.sourceWorkoutId !== w.id ? ` (from ${s.sourceWorkoutId})` : ''} "${w.notes ?? ''}": ${done} logged, ${skipped} skipped of ${w.exercises.length}`;
}

/**
 * The one running session, if there is one.
 *
 * **At most one session runs at a time**, enforced structurally: this is a
 * single nullable field, not a collection, so "two sessions at once" is
 * not a state the app can represent. `start()` refuses rather than
 * replacing, leaving it to the caller to finish or discard first.
 *
 * Reactive and persisted; all the actual behaviour lives in the pure
 * `lib/session/activeSession.ts`, which this delegates to and then writes
 * the result of. Keeping the logic out of here is what makes it testable
 * without a browser.
 */
export class SessionStore {
  /** `null` when nothing is running. */
  session = $state<ActiveSession | null>(null);

  /**
   * Whether the full-screen session modal is showing. Minimising the modal
   * leaves the session running and swaps it for the corner bubble, so this
   * is view state, not session state - it deliberately does **not**
   * persist: reopening the app lands on the normal screen with the
   * bubble showing, rather than trapping the user in the modal.
   */
  isModalOpen = $state(false);

  /**
   * Ticks while a session is running so every elapsed-time readout stays
   * reactive. One interval for the whole app, started only when a session
   * is actually running and torn down the moment it isn't - a timer that
   * keeps firing after the session ends is a battery cost for nothing.
   */
  now = $state(Date.now());
  #ticker: ReturnType<typeof setInterval> | null = null;

  /** Settings -> Live sessions and what your past sessions taught (`SessionSettings`), read fresh on every use. */
  readonly #settings: () => SessionSettings;

  constructor(settings: () => SessionSettings = () => DEFAULT_SESSION_SETTINGS) {
    this.#settings = settings;
    if (typeof localStorage !== 'undefined') {
      const stored = parseStoredSession(localStorage.getItem(ACTIVE_SESSION_KEY));
      // A restored session picks its exercise clock up where it left off
      // (the time the app was away counts, as it does for the session).
      this.session = stored ? syncSlotClock(stored, stored, Date.now()) : null;
      if (this.session) log.info('session', `Live session found on the device at start: ${describeLive(this.session)}`);
      else if (localStorage.getItem(ACTIVE_SESSION_KEY)) log.error('session', 'A live session on the device could not be read, so it was not restored');
    }
    this.#syncTicker();
  }

  // --- Derived readouts ---

  get isActive() {
    return this.session !== null;
  }

  get isPaused() {
    return this.session ? isPaused(this.session) : false;
  }

  /** Running time in ms, recomputed as `now` ticks. */
  get elapsedMs() {
    return this.session ? elapsedMs(this.session, this.now) : 0;
  }

  get elapsedMinutes() {
    return this.session ? elapsedMinutes(this.session, this.now) : 0;
  }

  /** What the session was expected to take - the denominator in "50/100 min". */
  get expectedMinutes() {
    return this.session ? expectedMinutes(this.session, this.#settings().learned) : 0;
  }

  /** The changeover between exercises when the session doesn't set its own (Settings -> Live sessions). */
  get defaultChangeoverMin(): number {
    return this.#settings().changeoverMin;
  }

  /** Remaining time, finish estimate and running long/short against the plan, live (`lib/session/sessionPace.ts`). */
  get pace(): SessionPace | null {
    return this.session ? sessionPace(this.session, this.now, this.#settings()) : null;
  }

  /** `{ done, skipped, settled, total }` - `settled/total` is the "3/5" readout. */
  get progress() {
    return this.session
      ? sessionProgress(this.session)
      : { done: 0, skipped: 0, settled: 0, total: 0 };
  }

  get isComplete() {
    return this.session ? isSessionComplete(this.session) : false;
  }

  get workout(): Workout | null {
    return this.session?.workout ?? null;
  }

  get exercises(): ExerciseSlot[] {
    return this.session?.workout.exercises ?? [];
  }

  get currentIndex() {
    return this.session?.currentIndex ?? 0;
  }

  /** Time spent on one exercise so far (ms), live - stops with the session pause. */
  slotElapsedMs(slotId: string): number {
    return this.session ? slotElapsedMs(this.session, slotId, this.now) : 0;
  }

  get currentSlot(): ExerciseSlot | undefined {
    return this.session ? currentSlot(this.session) : undefined;
  }

  /** True when this exact workout is the one currently running - drives "Resume" vs "Start" on a session row. */
  isRunning(workoutId: string): boolean {
    if (!this.session) return false;
    return this.session.sourceWorkoutId === workoutId || this.session.workout.id === workoutId;
  }

  // --- Lifecycle ---

  /**
   * Begins a session, unless one is already running.
   *
   * Returns `false` rather than replacing a running session: silently
   * throwing away an hour of logged work because a Start button was
   * tapped on a different day's session would be unrecoverable. The
   * caller surfaces the refusal (the Start buttons show "Resume" while a
   * session is live, so this is a backstop, not the normal path).
   */
  start(workout: Workout, options: { sourceWorkoutId?: string | null } = {}): boolean {
    if (this.session) {
      log.warn('session', `Refused to start ${workout.id}: a live session is already running (${describeLive(this.session)})`);
      return false;
    }
    this.#commit(startSession(workout, Date.now(), options));
    if (this.session) log.info('session', `Live session started: ${describeLive(this.session)}`);
    this.isModalOpen = true;
    return true;
  }

  /** Ends the session with nothing saved. The source plan is left exactly as it was. */
  discard() {
    if (this.session) log.info('session', `Live session ended (discarded, or closed after its save): ${describeLive(this.session)}`);
    this.#commit(null);
    this.isModalOpen = false;
  }

  /**
   * The workout to persist, with the measured running time folded in
   * (or `actualDuration` overridden by an edit at the finish step).
   * Reading this does not end the session - the caller ends it with
   * `discard()` once the save has actually gone through, so a failed save
   * can't lose the session.
   */
  buildCompletedWorkout(overrides: { actualDuration?: number } = {}): Workout | null {
    if (!this.session) return null;
    const now = Date.now();
    // Finished during a break: the break is recorded as it stands (the clock was stopped, so it adds no time).
    const base = this.session.openBreak ? endBreak($state.snapshot(this.session) as ActiveSession, now, generateId) : this.session;
    const done = toCompletedWorkout(base, now, overrides);
    log.info('session', `Live session finished, waiting for its rating: ${describeLive(this.session)}, ${done.actualDuration ?? '?'} min`);
    return done;
  }

  // --- Pauses are breaks (lib/session/breaks.ts) ---

  /** Pause or resume. Resuming here records the break as it stands; the screen asks for its reason first (`needsReason`). */
  togglePause() {
    if (this.isPaused) this.resume();
    else this.pause();
  }

  /** Stops the clock and opens a break where the session stands. */
  pause() {
    this.#apply((s) => startBreak(s, Date.now()));
  }

  /** The footer's Break: the planned break whose turn it is, else a break where the session stands. */
  takeBreak() {
    const due = this.duePlannedBreak;
    if (due) this.startPlannedBreak(due.id);
    else this.pause();
  }

  /** Skips a planned break - not taken this time - or takes that back. */
  skipPlannedBreak(plannedId: string) {
    this.#apply((s) => skipPlannedBreak(s, plannedId));
  }
  unskipPlannedBreak(plannedId: string) {
    this.#apply((s) => unskipPlannedBreak(s, plannedId));
  }
  /** Whether a planned break was skipped in this session. */
  breakSkipped(plannedId: string): boolean {
    return !!this.session?.skippedBreaks?.includes(plannedId);
  }

  /** Corrects a break taken in this session, or removes it (`patch` null). */
  changeTakenBreak(breakId: string, patch: Parameters<typeof changeTakenBreak>[2]) {
    this.#apply((s) => ({ ...s, workout: changeTakenBreak(s.workout, breakId, patch) }));
  }

  /** Starts a planned break (dinner, a long rest): the clock stops and its countdown runs. */
  startPlannedBreak(plannedId: string) {
    this.#apply((s) => startBreak(s, Date.now(), plannedId));
  }

  /** The reason and note of the break under way. */
  describeBreak(patch: { reason?: BreakReason; note?: string }) {
    this.#apply((s) => describeOpenBreak(s, patch));
  }

  /**
   * Ends the break and runs on. A break long enough to keep that ends without a reason (the notification's Resume)
   * is asked about afterwards: `askReasonFor`.
   */
  resume(patch: { reason?: BreakReason; note?: string } = {}) {
    const now = Date.now();
    this.#apply((s) => endBreak(s, now, generateId, patch));
    const missing = this.session ? unexplainedBreak(this.session.workout) : undefined;
    this.askReasonFor = missing && !patch.reason ? missing.id : null;
  }

  /** The break under way, if the session is paused. */
  get openBreak() {
    return this.session?.openBreak ?? null;
  }

  /** How long the break under way has run, ms (ticks with `now`). */
  get breakMs(): number {
    return this.session ? openBreakMs(this.session, this.now) : 0;
  }

  /** A planned break under way that has run past its time (shown orange; a break on time is shown blue). */
  get breakOver(): boolean {
    return this.session ? openBreakOver(this.session, this.now) : false;
  }

  /** The planned break whose turn it is (its items before are done), if any. */
  get duePlannedBreak() {
    return this.session ? duePlannedBreak(this.session) : undefined;
  }

  /** Whether resuming should ask for the reason first. */
  get needsReason(): boolean {
    return this.session ? needsReason(this.session, this.now) : false;
  }

  /** A recorded break that still wants its reason (after a resume that could not ask), or null. */
  askReasonFor = $state<string | null>(null);

  /** Gives a recorded break its reason, or closes the question with none (`reason` undefined). */
  explainBreak(breakId: string, reason?: BreakReason, note?: string) {
    if (reason || note) this.#apply((s) => ({ ...s, workout: explainBreak(s.workout, breakId, reason, note) }));
    if (this.askReasonFor === breakId) this.askReasonFor = null;
  }

  /** Adds, changes or removes the session's planned breaks (the whole list). */
  setPlannedBreaks(breaks: PlannedBreak[]) {
    this.#apply((s) => ({ ...s, workout: { ...s.workout, plannedBreaks: breaks.length ? breaks : undefined } }));
  }

  // --- Modal vs bubble ---

  openModal() {
    if (this.session) log.info('screen', `Live session opened (${this.session.workout.id})`);
    this.isModalOpen = true;
  }

  /** Minimises to the corner bubble. The session keeps running. */
  minimize() {
    if (this.session) log.info('screen', `Live session minimised (${this.session.workout.id})`);
    this.isModalOpen = false;
  }

  // --- Editing ---

  /** Logs an exercise. One that was never started (its Start forgotten) is credited the time since the last thing ended, less a changeover. */
  logExercise(slotId: string, values: ExerciseValues) {
    const now = Date.now();
    this.#apply((s) => releaseAutoStart(logSlot(creditUnstarted(this.#pass(s, slotId), slotId, now, changeoverMinutes(s.workout, this.#settings().changeoverMin)), slotId, values), now));
  }

  /**
   * The planned breaks the last start or log went past without taking them (`passBreaks`), for the "Food break
   * skipped - Undo" toast; `seq` changes with each.
   */
  passedBreaks = $state<{ ids: string[]; seq: number } | null>(null);
  #pass(s: ActiveSession, slotId: string): ActiveSession {
    const r = passBreaks(s, slotId);
    if (r.skipped.length) this.passedBreaks = { ids: r.skipped, seq: (this.passedBreaks?.seq ?? 0) + 1 };
    return r.session;
  }

  // --- Where the time goes (lib/session/phases.ts) ---

  /** Starts working on an exercise (its Start, its timer, its circuit): only a started exercise is timed. */
  startExercise(slotId: string) {
    this.#apply((s) => (s.runningSince === null ? s : startExercise(this.#pass(s, slotId), slotId)));
  }

  /** Stops the exercise, the session running on (changeover) - e.g. helping someone on the wall. */
  pauseExercise() {
    this.#apply((s) => pauseExercise(s));
  }

  /** Ends (or skips) the warm-up without starting an exercise yet. */
  endWarmup() {
    this.#apply((s) => endWarmup(s));
  }

  /** The warm-up is over. */
  get warmupDone(): boolean {
    return this.session?.warmupDone !== false;
  }

  /** Minutes the warm-up has taken so far (recorded, and under way). */
  get warmupMinutes(): number {
    return this.session ? segmentTotals(this.session.workout, this.session.segment, this.now).warmup : 0;
  }

  /** The exercise being worked on (started), or null. */
  get activeSlotId(): string | null {
    return this.session?.activeSlotId ?? null;
  }

  /** What the time counts as now. */
  get phase() {
    return this.session ? phaseOf(this.session) : null;
  }

  /** How long the stretch under way has run, ms. */
  get phaseMs(): number {
    return this.session?.segment ? Math.max(0, this.now - this.session.segment.since) : 0;
  }

  /** Whether this exercise has been started (it has time, or runs now). */
  wasStarted(slotId: string): boolean {
    return this.session ? wasStarted(this.session, slotId) : false;
  }

  skipExercise(slotId: string) {
    this.#apply((s) => releaseAutoStart(skipSlot(s, slotId), Date.now()));
  }

  /**
   * The last exercise that started by itself (`autoStartDue`), for the "Started X - Not yet" toast; `seq` changes
   * with each one. `before` is the session just before it, to take it back.
   */
  autoStarted = $state<{ slotId: string; at: number; seq: number } | null>(null);
  #autoStartBefore: ActiveSession | null = null;
  #autoStarting = false;

  /** Starts the exercise in focus when it is due (Settings → Live sessions → Start the next exercise), from when it was due. */
  #autoStart() {
    if (!this.session || this.#autoStarting) return;
    const before = $state.snapshot(this.session) as ActiveSession;
    const settings = this.#settings();
    const due = autoStartDue(before, { mode: settings.autoStart, changeoverMin: changeoverMinutes(before.workout, settings.changeoverMin), warmup: settings.autoEndWarmup });
    const now = Date.now();
    if (!due || due.at > now) return;
    this.#autoStarting = true;
    try {
      this.#commit(syncSlotClock(before, startExercise(before, due.slotId), Math.min(now, due.at)));
      this.#autoStartBefore = before;
      this.autoStarted = { slotId: due.slotId, at: due.at, seq: (this.autoStarted?.seq ?? 0) + 1 };
      log.info('session', `Exercise ${due.slotId} started by itself (${Math.round((now - due.at) / 1000)}s after it was due)`);
    } finally {
      this.#autoStarting = false;
    }
  }

  /**
   * "Not yet" on an exercise that started by itself: the time goes back to the changeover (or warm-up) it came from,
   * and nothing starts by itself until you start, log or skip one. If anything was entered on it since, it is only
   * paused, so nothing entered is lost.
   */
  undoAutoStart() {
    const before = this.#autoStartBefore;
    const ev = this.autoStarted;
    if (!this.session || !before || !ev) return;
    const now = $state.snapshot(this.session) as ActiveSession;
    const untouched = now.activeSlotId === ev.slotId && JSON.stringify(now.workout.exercises) === JSON.stringify(before.workout.exercises);
    if (untouched) this.#commit({ ...before, autoStartHeld: true });
    else this.pauseExercise();
    this.#autoStartBefore = null;
    this.autoStarted = null;
  }

  unfinishExercise(slotId: string) {
    this.#apply((s) => unfinishSlot(s, slotId));
  }

  addExercise(
    slot: { id: string; typeId: string; categoryId?: string; activeParameters?: ParameterBlock[]; values: ExerciseValues },
    target: AddedExerciseTarget,
    options: { pending?: boolean } = {},
  ) {
    this.#apply((s) => addSlot(s, slot, target, options));
  }

  /** A planned benchmark test, still to do, right after the exercise in focus. */
  addPlannedExercise(slot: ExerciseSlot) {
    this.#apply((s) => addPlannedSlot(s, slot));
  }

  updateExercise(
    slotId: string,
    changes: { typeId: string; categoryId?: string; activeParameters?: ParameterBlock[]; values: ExerciseValues },
    bucket: 'prescribed' | 'logged',
  ) {
    this.#apply((s) => updateSlot(s, slotId, changes, bucket));
  }

  removeExercise(slotId: string) {
    this.#apply((s) => removeSlot(s, slotId));
  }

  reorderExercises(exercises: ExerciseSlot[]) {
    this.#apply((s) => reorderSlots(s, $state.snapshot(exercises) as ExerciseSlot[]));
  }

  /** Replaces the exercise order and the circuits together (make a circuit, dissolve one, take a member out). */
  regroupExercises(next: { exercises: ExerciseSlot[]; groups?: ExerciseGroup[]; plannedBreaks?: PlannedBreak[]; breaks?: SessionBreak[] }) {
    this.#apply((s) => regroupSlots(s, $state.snapshot(next) as Parameters<typeof regroupSlots>[1]));
  }

  /** A drop in the live Edit list: exercises settled, each dragged break where it was dropped (`arrangeSession`). */
  arrangeList(order: EditEntry[], settled: { exercises: ExerciseSlot[]; groups?: ExerciseGroup[] }) {
    this.#apply((s) => arrangeSession(s, $state.snapshot(order) as EditEntry[], $state.snapshot(settled) as typeof settled));
  }

  focusExercise(index: number) {
    this.#apply((s) => focusSlot(s, index));
  }

  updateWorkout(changes: Partial<Workout>) {
    this.#apply((s) => updateWorkout(s, changes));
  }

  // --- Internals ---

  /** Runs a pure transition against the live session, if there is one. */
  #apply(fn: (session: ActiveSession) => ActiveSession) {
    if (!this.session) return;
    const before = $state.snapshot(this.session) as ActiveSession;
    this.#commit(syncSlotClock(before, fn(before), Date.now()));
  }

  /**
   * The single write path: every change to the session goes through here,
   * so persisting can't be forgotten at a call site and the ticker can't
   * be left running after the session ends.
   */
  #commit(session: ActiveSession | null) {
    this.session = session;
    this.#persist();
    this.#syncTicker();
    // "Right away" starts the next exercise as soon as one is logged; a due one starts now rather than on the next tick.
    this.#autoStart();
  }

  #persist() {
    if (typeof localStorage === 'undefined') return;
    try {
      if (this.session) {
        const snapshot = $state.snapshot(this.session) as ActiveSession;
        localStorage.setItem(ACTIVE_SESSION_KEY, serializeSession(snapshot));
        log.debug('session', `Live session kept on the device: ${describeLive(snapshot)}`);
      } else {
        localStorage.removeItem(ACTIVE_SESSION_KEY);
      }
    } catch (err) {
      log.error('session', `Keeping the live session on the device FAILED: ${err instanceof Error ? err.message : String(err)}`);
      // A full or unavailable localStorage must not take the session down
      // with it - the in-memory session stays perfectly usable, it just
      // won't survive the app being killed. Same degrade-silently
      // discipline as the timer's vibrate/beep/wake-lock.
    }
  }

  /** Runs the 1s tick only while a session is actually running. */
  #syncTicker() {
    // A break ticks too: its timer and the planned break's countdown run on the screen.
    const shouldTick = this.session !== null && (!isPaused(this.session) || !!this.session.openBreak);
    if (shouldTick && this.#ticker === null) {
      this.now = Date.now();
      this.#ticker = setInterval(() => { this.now = Date.now(); this.#autoStart(); }, 1000);
    } else if (!shouldTick && this.#ticker !== null) {
      clearInterval(this.#ticker);
      this.#ticker = null;
      this.now = Date.now();
    }
  }
}
