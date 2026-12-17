<script lang="ts">
  import { backWhile } from '../../lib/navigation/backStack.svelte';
  import { live, composeLive, onLiveAction, pushTimerAction, timerRunning } from '../../lib/native/liveNotification.svelte';
  import { liveTimerAvailable, sendLiveTimer, stopLiveTimer } from '../../lib/native/timerService';
  import { tick, untrack } from 'svelte';
  import { motionMs } from '../../lib/motion';
  /**
   * The running session, full screen.
   *
   * The linear path is the point: the current exercise is expanded with
   * everything needed to do it, and finishing it logs what was done and
   * moves to the next one. Everything else (jumping around, reordering,
   * skipping, un-finishing, adding) is available but deliberately quieter.
   *
   * Leaving does not stop the session - closing minimises to
   * `SessionBubble`, and only the explicit Stop action opens the
   * save-or-discard fork. The stopwatch lives here and nowhere else, so it
   * can't compete with the bubble's own elapsed readout.
   */
  import { trainingState } from '../../lib/state.svelte';
  import type { ExerciseSlot, ExerciseValues, ParameterBlock, ExerciseGroup, Circuit } from '../../lib/types';
  import { insertCircuit } from '../../lib/exercise/circuits';
  import CircuitPickerSheet from './CircuitPickerSheet.svelte';
  import CircuitBuilder from './CircuitBuilder.svelte';
  import { slotValues, slotTypeName } from '../../lib/exerciseSlot';
  import { slotStatus } from '../../lib/session/activeSession';
  import { formatClock, formatMinutes } from '../../lib/session/formatSession';
  import { slotSummary } from '../../lib/session/slotDetails';
  import { generateId } from '../../lib/utils';
  import { dragHandleZone, dragHandle, type DndEvent } from 'svelte-dnd-action';
  import { flip } from 'svelte/animate';
  import ExerciseForm from './ExerciseForm.svelte';
  import ExerciseDetails from './ExerciseDetails.svelte';
  import ExerciseLogSheet from './ExerciseLogSheet.svelte';
  import TestSheet from './TestSheet.svelte';
  import { TEST_SLOT_MINUTES } from '../../lib/benchmarks/testSlot';
  import type { ExerciseSlot as TestSlotType } from '../../lib/types';
  import SessionExitModal from './SessionExitModal.svelte';
  import SessionNotesSheet from './SessionNotesSheet.svelte';
  import SessionPaceSheet from './SessionPaceSheet.svelte';
  import MiniSession from './MiniSession.svelte';
  import { miniWindow, miniViewOn } from '../../lib/ui/miniWindow.svelte';
  import { formatDelta, cutSuggestion, paceAlertStep, PACE_ALERT_MINUTES } from '../../lib/session/sessionPace';
  import TimerWidget from './TimerWidget.svelte';
  import { hasRunnableTiming, isPacer, soloRun } from '../../lib/timer/soloRun';
  import { openQuickTimerSheet } from '../../lib/timer/quickTimer.svelte';
  import PresetNameSheet from './PresetNameSheet.svelte';
  import { CIRCUIT_LEAD_IN_SECONDS } from '../../lib/timer/circuitRun';
  import { workoutItems, groupMinutes, groupSummary, groupSlots, ungroup, takeOutOfGroup, addToGroup, updateGroup, settleAfterMove, normaliseGroups } from '../../lib/exercise/groups';
  import { settleDrop } from '../../lib/session/slotList';
  import { repsPerSet } from '../../lib/exercise/reps';
  import GroupSettings from './GroupSettings.svelte';
  import CircuitPill from './CircuitPill.svelte';
  import { tonesFor } from '../../lib/timer/cueSound';
  import { cueMute, endSessionMute } from '../../lib/timer/cueMute.svelte';
  import { circuitHud, settleCircuit } from '../../lib/session/circuitHud.svelte';
  import { pendingMembers, skipPlan } from '../../lib/session/circuitFlow';
  import ChoiceSheet from './ChoiceSheet.svelte';
  import CircuitRunner, { storedCircuitGroupId, forgetCircuitRun } from './CircuitRunner.svelte';
  import { reportError } from '../../lib/log';
  import { ScreenWakeLock } from '../../lib/timer/screenWakeLock';
  import { haptic } from '../../lib/native/haptics';
  import { findLastLogged } from '../../lib/exercise/lastTime';
  import { fitLine } from '../../lib/ui/fitLine';
  import { swipeRow } from '../../lib/ui/swipeRow';
  import { showUndo, toast } from '../../lib/toast.svelte';
  import PainHeadsUp from '../health/PainHeadsUp.svelte';
  import BreakPanel from './BreakPanel.svelte';
  import WarmupCard from './WarmupCard.svelte';
  import BreakRow from './BreakRow.svelte';
  import BreakReasonSheet from './BreakReasonSheet.svelte';
  import PlannedBreakSheet from './PlannedBreakSheet.svelte';
  import { plannedBreaksOf, positionOfSlot, BREAK_REASONS, breakEndAlert } from '../../lib/session/breaks';
  import { changeoverMinutes } from '../../lib/session/phases';
  import { paceSettings } from '../../lib/session/sessionPace';
  import { scheduleBreakEndAlert, cancelBreakEndAlert, ensureTimerAlertPermission } from '../../lib/notifications/timerAlerts';
  import type { PlannedBreak } from '../../lib/types';
  import Icon from '@iconify/svelte';
  import OverflowMenu, { type OverflowItem } from '../ui/OverflowMenu.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';

  const store = trainingState.sessionStore;

  // --- Local view state ---
  /** The slot whose "what did you do" sheet is open, if any. */
  let loggingSlotId = $state<string | null>(null);
  /** The slot open in the full ExerciseForm, or 'new' while adding one. */
  let editingSlotId = $state<string | null>(null);
  let isAddingExercise = $state(false);
  /** The add form's "Still to do": add the exercise as the next target instead of logging it as done. */
  let addAsTodo = $state(false);
  /** Planning a benchmark test into the running session (it is added as still to do, next up). */
  let isAddingTest = $state(false);
  /** Edit mode: the circuit sheet (new / from exercises / saved) is open. */
  let isAddingSavedCircuit = $state(false);
  /** The circuit builder: a saved circuit to adjust, or a new one (null), with what was typed as its name. */
  let building = $state<{ from: Circuit | null; name: string } | null>(null);
  /** The add form is for the first exercise of a brand-new circuit. */
  let startingCircuit = $state(false);
  let isExiting = $state(false);
  let showNotes = $state(false);
  /** The tucked-away "change the session" mode - reorder handles, remove, add. */
  let isEditingPlan = $state(false);
  /** Edit mode: picking exercises to turn into a circuit. */
  let isPickingCircuit = $state(false);
  let pickedSlotIds = $state<string[]>([]);
  /** Edit mode: the circuit whose rounds and rests are open, and the one a new exercise is being added to. */
  let openGroupId = $state<string | null>(null);
  let addToGroupId = $state<string | null>(null);
  /**
   * Values handed over by a finished interval run (or the exercise's own
   * clock), seeding the finish sheet once - only for the slot they were
   * made for, so a leftover can never follow the user to another exercise.
   */
  let seedFor = $state<{ slotId: string; values: ExerciseValues } | null>(null);
  const intervalSeed = $derived(seedFor && seedFor.slotId === loggingSlotId ? seedFor.values : null);
  /** Bumped on every open, so the finish sheet always mounts fresh. */
  let sheetKey = $state(0);

  // --- Circuits (CircuitRunner) ---
  /** The group whose run is going (or waiting to be resumed after the app was closed). */
  let circuitGroupId = $state<string | null>(storedCircuitGroupId(untrack(() => store.session?.startedAt)));
  /** The runner is on screen (it keeps running when minimised). */
  let circuitVisible = $state(false);
  /** A single exercise's timer is a run of its own: `solo-<slot id>` stands in for a circuit's group id. */
  const SOLO_PREFIX = 'solo-';
  const circuitRun = $derived.by(() => {
    if (!circuitGroupId) return null;
    if (circuitGroupId.startsWith(SOLO_PREFIX)) {
      const slot = store.exercises.find((s) => `${SOLO_PREFIX}${s.id}` === circuitGroupId);
      if (!slot) return null;
      const base = slotValues(slot);
      const made = soloRun(base, { leadIn: trainingState.tunable('timer.leadIn'), setRest: trainingState.tunable('timer.setRest') });
      return { group: { ...made.group, id: circuitGroupId }, slots: [{ ...slot, prescribed: made.values }], solo: made, baseValues: base };
    }
    const item = workoutItems({ exercises: store.exercises, groups: store.workout?.groups }).find((i) => i.kind === 'group' && i.group.id === circuitGroupId);
    if (!item || item.kind !== 'group') return null;
    // Only what is still to do: a member already logged or skipped would run again.
    const slots = pendingMembers(store.exercises, item.group.id);
    return slots.length > 0 ? { group: item.group, slots, solo: null, baseValues: undefined } : null;
  });
  /** The group a slot is in, for its Circuit button. */
  const groupIdOf = (slot: ExerciseSlot) => (slot.groupId && store.workout?.groups?.some((g) => g.id === slot.groupId) ? slot.groupId : null);

  // A mute from the session's button lasts for the session; the next one starts with sound.
  $effect(() => {
    if (!session) endSessionMute();
  });

  // The session ended (finished or discarded): a run in progress goes with it.
  $effect(() => {
    if (!session && circuitGroupId) {
      forgetCircuitRun();
      circuitGroupId = null;
      circuitVisible = false;
    }
  });

  // A run whose exercises are gone (all logged or skipped, removed) leaves nothing to run: it must not keep the
  // other circuits' Start buttons blocked.
  $effect(() => {
    if (session && circuitGroupId && !circuitRun) {
      untrack(() => {
        forgetCircuitRun();
        circuitGroupId = null;
        circuitVisible = false;
      });
    }
  });

  // The session's corner bubble was tapped while a circuit ran: open straight into it.
  $effect(() => {
    if (circuitHud.openRequested && store.isModalOpen && circuitGroupId) {
      circuitHud.openRequested = false;
      circuitVisible = true;
    }
  });

  /** A single exercise's run waiting for a preset name. */
  let namingPreset = $state<{ values: ExerciseValues; leadIn: number } | null>(null);

  /** The pill's "intervals, sets and pacer": this exercise's own timer when it has timing, else the Timer sheet for a made-up one. */
  function openRun() {
    const slot = current;
    if (slot && !slot.groupId && hasRunnableTiming(slotValues(slot))) openSolo(slot.id);
    else openQuickTimerSheet();
  }

  /** Opens the timer for one exercise: a repeater, rest-timed sets or a pacer - a run that waits for Start. */
  function openSolo(slotId: string) {
    openCircuit(`${SOLO_PREFIX}${slotId}`);
  }

  /** The other run that is in the way of the one asked for, waiting for the answer. */
  let switchingTo = $state<string | null>(null);

  function openCircuit(groupId: string) {
    if (circuitGroupId && circuitGroupId !== groupId) {
      // One run at a time. One that was never started has nothing in it: it just makes way. One under way is asked about.
      if (!circuitHud.started) replaceRun(groupId);
      else switchingTo = groupId;
      return;
    }
    if (!circuitGroupId && live.circuitRunning) { toast.show('Finish the timer that is running first'); return; } // a quick timer from outside the session
    circuitGroupId = groupId;
    circuitVisible = true;
    startForRun(groupId);
  }

  /** Opening an exercise's timer or a circuit starts it (lib/session/phases): no separate Start needed. */
  function startForRun(groupId: string) {
    const id = groupId.startsWith(SOLO_PREFIX) ? groupId.slice(SOLO_PREFIX.length) : store.exercises.find((e) => e.groupId === groupId && slotStatus(e) === 'pending')?.id;
    if (id && store.workout?.exercises.some((e) => e.id === id)) startSlot(id);
  }

  /** Start (or resume) an exercise; during a break, the break ends first (asking its reason if it needs one). */
  function startSlot(id: string) {
    if (store.isPaused) {
      if (store.needsReason) { pendingStart = id; askingReason = true; return; }
      store.resume();
    }
    store.startExercise(id);
  }
  /** An exercise to start once the break's reason is given. */
  let pendingStart: string | null = null;

  /** Puts the run that is open away (what it recorded is lost) and opens another. */
  function replaceRun(groupId: string) {
    forgetCircuitRun();
    circuitGroupId = groupId;
    circuitVisible = true;
    switchingTo = null;
    startForRun(groupId);
  }

  /**
   * A finished (or ended-early) circuit: log what each member did and skip
   * the ones that did no set. A member left pending would count at its full
   * plan in the session's load, which an early finish must not do.
   */
  function handleCircuitLogged(values: Record<string, ExerciseValues | undefined>) {
    for (const [slotId, v] of Object.entries(values)) {
      if (v) store.logExercise(slotId, v);
      else store.skipExercise(slotId);
    }
    circuitGroupId = null;
    circuitVisible = false;
    // The next exercise with timing gets its timer opened - ready for Start, never running (Settings -> Timer).
    if (trainingState.tunableOn('timer.openNext')) {
      void tick().then(() => {
        const next = store.currentSlot;
        if (next && !next.groupId && !next.test && hasRunnableTiming(slotValues(next))) openSolo(next.id);
      });
    }
  }

  const session = $derived(store.session);

  // The timer pills sit just above the footer, whatever its height is (text size, landscape, the safe area).
  let footerH = $state(0);
  const TIMER_BOTTOM = 'bottom-[calc(var(--live-footer-b,68px)+env(safe-area-inset-bottom)+12px)]';
  $effect(() => {
    if (!(session && store.isModalOpen) || footerH === 0) return;
    document.documentElement.style.setProperty('--live-footer-b', `${footerH}px`);
    return () => document.documentElement.style.removeProperty('--live-footer-b');
  });

  // The screen stays on while a session runs (Settings -> Live sessions -> Keep
  // screen on during a session). Android drops the lock whenever the app
  // is hidden, so it's asked for again on the way back.
  const sessionWakeLock = new ScreenWakeLock();
  $effect(() => {
    const want = !!session && !store.isPaused && trainingState.sessionKeepAwake;
    if (!want) {
      sessionWakeLock.release();
      return;
    }
    void sessionWakeLock.acquire();
    const onVisible = () => { if (document.visibilityState === 'visible') void sessionWakeLock.acquire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      sessionWakeLock.release();
    };
  });

  // A session ending (or a different one starting) resets everything this
  // screen had open. Without it a sheet that failed to open left its slot
  // id behind, and the same plan's next session - same slot ids - found
  // Finish already "open" and did nothing, until the app was restarted.
  let viewFor: string | null = null;
  $effect(() => {
    const key = session?.startedAt ?? null;
    if (key === viewFor) return;
    viewFor = key;
    untrack(() => {
      loggingSlotId = null;
      seedFor = null;
      editingSlotId = null;
      isAddingExercise = false;
      addAsTodo = false;
      isAddingTest = false;
      startingCircuit = false;
      isAddingSavedCircuit = false;
      building = null;
      isEditingPlan = false;
      isPickingCircuit = false;
      pickedSlotIds = [];
      openGroupId = null;
      addToGroupId = null;
      isExiting = false;
      showNotes = false;
      showPace = false;
      openCircuits = new Set();
      memberShown = null;
    });
  });
  // --- The Android session notification (lib/native/liveNotification) ---
  // This is its one sender: the session (always, while one runs) plus the
  // timer's plan when a timer runs. Re-sent on every meaningful change.
  let notificationSent = false;
  $effect(() => {
    const s = session;
    void [live.timerPlan, live.timerFinished, s?.runningSince, s?.accumulatedMs, store.currentIndex, store.progress.settled, ph,
      s?.workout.notes, s?.workout.exercises.length, trainingState.exerciseTypes.length, trainingState.sessionNotification,
      trainingState.timerBeepEnabled, cueMute.muted, trainingState.timerVibrateEnabled, trainingState.timerCues.volume, trainingState.timerCues.volumeSetsMedia, trainingState.timerCues.sound, trainingState.timerCues.otherAudio, trainingState.timerCountdownTicks, trainingState.timerWarnBeforeEnd, JSON.stringify(trainingState.timerCues.announce), JSON.stringify(trainingState.timerCues.speech)];
    untrack(() => {
      if (!liveTimerAvailable()) return;
      const cur = store.currentSlot;
      const info = s ? {
        name: s.workout.notes || 'Session',
        // Between exercises it says so, and what is next.
        exercise: cur ? (ph === 'warmup' ? `Warm-up · next: ${slotTypeName(cur, trainingState.exerciseTypes)}` : ph === 'changeover' && store.activeSlotId === null && !store.isComplete ? `Next: ${slotTypeName(cur, trainingState.exerciseTypes)}` : slotTypeName(cur, trainingState.exerciseTypes)) : undefined,
        done: store.progress.settled,
        total: store.progress.total,
        running: !store.isPaused,
        elapsedMs: store.elapsedMs,
      } : null;
      const config = composeLive(live.timerPlan, info, { sessionNotification: trainingState.sessionNotification }, Date.now());
      if (config) {
        notificationSent = true;
        // Muted for now: no beeps and no announcements from the service; the notification and haptics go on.
        const muted = cueMute.muted;
        void sendLiveTimer(muted ? { ...config, cues: config.cues.filter((c) => c.kind !== 'speak') } : config, {
          sound: trainingState.timerBeepEnabled && !muted,
          vibrate: trainingState.timerVibrateEnabled,
          volume: trainingState.timerCues.volume,
          volumeSetsMedia: trainingState.timerCues.volumeSetsMedia,
          otherAudio: trainingState.timerCues.otherAudio,
          tones: tonesFor(trainingState.timerCues.sound),
          speech: $state.snapshot(trainingState.timerCues.speech),
        }).then((ok) => { live.serviceOk = ok; });
      } else if (notificationSent && !(live.timerFinished && s)) {
        notificationSent = false;
        void stopLiveTimer();
      }
    });
  });
  // Pausing the session pauses a running timer or circuit with it, and
  // resuming resumes it - but only a timer this pause stopped: one paused
  // by hand stays paused, and resuming the timer alone while the session is
  // paused just runs the timer on (the session is not touched).
  let timerPausedBySession = false;
  let sessionWasPaused = untrack(() => store.isPaused);
  function linkTimerToSession(paused: boolean) {
    if (paused) {
      if (timerRunning(live.timerPlan)) {
        timerPausedBySession = true;
        pushTimerAction('pause');
      }
    } else if (timerPausedBySession) {
      timerPausedBySession = false;
      pushTimerAction('resume');
    }
  }
  $effect(() => {
    const paused = store.isPaused;
    untrack(() => {
      if (paused === sessionWasPaused) return;
      sessionWasPaused = paused;
      linkTimerToSession(paused);
    });
  });
  // The timer running again by itself (a hand resume) ends the link. (A
  // paused self-paced timer has no plan at all, so "no plan" doesn't.)
  $effect(() => {
    if (timerRunning(live.timerPlan)) timerPausedBySession = false;
  });
  // Pause / Resume session pressed in the notification: the service has
  // already paused or resumed the timer itself when it should (`withTimer`).
  $effect(() => onLiveAction((action) => {
    if (action.kind === 'sessionPause') {
      if (action.withTimer) timerPausedBySession = true;
      store.pause();
      sessionWasPaused = store.isPaused;
      if (!action.withTimer) linkTimerToSession(true);
    } else if (action.kind === 'sessionResume') {
      store.resume();
      sessionWasPaused = store.isPaused;
      linkTimerToSession(false);
    }
  }));

  /** The session timer, so the exercise card's Timer button can open it. */
  let timer = $state<ReturnType<typeof TimerWidget> | undefined>(undefined);
  // --- The pace alert: one quiet message at 15 minutes behind the plan, again at 30, 45... (Settings -> Live sessions).
  // The step reached is kept per session, so reopening the app doesn't repeat it; catching up re-arms it.
  const PACE_KEY = 'boulder_tracker_pace_alert';
  function alertedStep(key: string): number {
    try { const v = JSON.parse(localStorage.getItem(PACE_KEY) ?? 'null'); return v?.session === key ? v.step : 0; } catch { return 0; }
  }
  function rememberStep(key: string, step: number) {
    try { localStorage.setItem(PACE_KEY, JSON.stringify({ session: key, step })); } catch { /* storage unavailable */ }
  }
  $effect(() => {
    if (!session || !pace || store.isPaused || !trainingState.tunableOn('session.paceAlert')) return;
    const step = paceAlertStep(pace.deltaMin);
    const key = session.startedAt;
    untrack(() => {
      const last = alertedStep(key);
      if (step < last) { rememberStep(key, step); return; }
      if (step === 0 || step === last) return;
      rememberStep(key, step);
      const cur = store.currentSlot;
      const curKey = cur ? (cur.groupId ? `group:${cur.groupId}` : cur.id) : undefined;
      const cut = cutSuggestion(pace, pace.deltaMin, curKey);
      const name = (key: string) => {
        if (key.startsWith('group:')) return store.workout?.groups?.find((g) => `group:${g.id}` === key)?.name || 'a circuit';
        const s = store.exercises.find((e) => e.id === key);
        return s ? slotTypeName(s, trainingState.exerciseTypes) : 'an exercise';
      };
      const saving = cut.reduce((t, r) => t + r.remainingMin, 0);
      haptic('tap');
      toast.show(`${step * PACE_ALERT_MINUTES} min behind plan.${cut.length ? ` Leaving out ${cut.map((r) => name(r.key)).join(', ')} saves ~${formatMinutes(saving)}.` : ''}`);
    });
  });

  /** Circuits opened to show their exercises (collapsed by default: a circuit is one item in the list). */
  let openCircuits = $state<Set<string>>(new Set());
  /** The circuit exercise whose details are shown in its opened card. */
  let memberShown = $state<string | null>(null);
  function toggleCircuit(id: string) {
    const next = new Set(openCircuits);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    openCircuits = next;
  }

  /** The tucked timer (it keeps running out of sight) and whether it is. */
  const tucked = $derived(timer && trainingState.timerPillHidden && !circuitRun ? timer.tucked() : undefined);
  const tuckedTimerRunning = $derived(!!tucked?.running);
  /** What the footer's menu holds: reorder/remove (nothing to do in an empty session), add an unplanned exercise, the tucked timer. */
  const toolItems = $derived.by((): OverflowItem[] => {
    const items: OverflowItem[] = [];
    if (exercises.length > 0) items.push({ label: 'Edit exercises', icon: 'ic:baseline-tune', onclick: () => { isEditingPlan = true; isPickingCircuit = false; pickedSlotIds = []; } });
    items.push({ label: 'Add an exercise', icon: 'ic:baseline-plus', onclick: () => (isAddingExercise = true) });
    items.push({ label: 'Plan a break', icon: 'ic:baseline-free-breakfast', onclick: () => (editingBreak = { at: Math.min(itemNames.length, (current ? positionOfSlot(store.workout!, store.currentIndex) : itemNames.length) + 1) }) });
    if (tucked) items.push({ label: tucked.text ? `Timer ${tucked.text}` : 'Timer', icon: tucked.icon, onclick: () => trainingState.setTimerPillHidden(false) });
    return items;
  });

  // Back (phone key or browser): the add/edit screen returns to the
  // session; the session itself minimises to the bubble - it keeps running.
  const sessionOpen = $derived(!!session && store.isModalOpen);
  const formOpen = $derived(isAddingExercise || editingSlotId !== null);
  backWhile(() => sessionOpen, () => store.minimize());
  backWhile(() => formOpen, () => { isAddingExercise = false; editingSlotId = null; addToGroupId = null; startingCircuit = false; });
  const exercises = $derived(store.exercises);
  /** What the session's time counts as now (lib/session/phases). */
  const ph = $derived(store.phase?.kind ?? 'exercise');

  // --- Breaks (lib/session/breaks.ts): a pause is a break; planned ones sit between the items ---
  /** The planned break being added or changed. */
  let editingBreak = $state<Partial<PlannedBreak> | null>(null);
  /** Resuming wants the reason first (Nathan: always ask). */
  let askingReason = $state(false);
  const sessionItems = $derived(workoutItems({ exercises, groups: store.workout?.groups }));
  const itemNames = $derived(sessionItems.map((it) => (it.kind === 'group' ? it.group.name || 'the circuit' : slotTypeName(it.slot, trainingState.exerciseTypes))));
  /** Slot index -> the item it starts (only first slots of items). */
  const itemStartsAt = $derived(new Map(sessionItems.map((it, k) => [it.kind === 'slot' ? it.index : it.members[0].index, k])));
  const plannedList = $derived(store.workout ? plannedBreaksOf(store.workout) : []);
  /** The breaks to show before item `k` (k = items.length: after the last): planned ones, and ones taken unplanned. */
  function breaksAt(k: number): { planned?: PlannedBreak; taken?: import('../../lib/types').SessionBreak }[] {
    const taken = store.workout?.breaks ?? [];
    return plannedList.filter((b) => b.at === k).map((b) => ({ planned: b, taken: taken.find((t) => t.plannedId === b.id) }));
  }
  /** The unplanned breaks taken before item `k`, as one quiet line ("Breaks: Rest 4m · 3m"), or null. */
  function takenLine(k: number): string | null {
    const list = (store.workout?.breaks ?? []).filter((t) => !t.plannedId && t.at === k);
    if (!list.length) return null;
    return `${list.length === 1 ? 'Break' : 'Breaks'}: ${list.map((t) => `${t.reason ? `${BREAK_REASONS.find((r) => r.id === t.reason)?.label} ` : ''}${Math.max(1, Math.round(t.minutes))}m`).join(' · ')}`;
  }
  function resumeSession() {
    if (store.needsReason) askingReason = true;
    else store.resume();
  }
  function saveBreak(b: PlannedBreak) {
    const rest = plannedList.filter((x) => x.id !== b.id);
    store.setPlannedBreaks([...rest, b]);
    editingBreak = null;
  }
  function removeBreak(id: string) {
    store.setPlannedBreaks(plannedList.filter((x) => x.id !== id));
    editingBreak = null;
  }
  // In the background, Android says when a planned break is over (the session timer's "alerts in the background"
  // setting covers it too); back in the app the screen does, so the notification is taken back.
  $effect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        const s = store.session;
        if (s && trainingState.timerBackgroundAlerts) void scheduleBreakEndAlert(breakEndAlert($state.snapshot(s) as typeof s, Date.now()));
      } else {
        void cancelBreakEndAlert();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  });
  // The break ended (or the session did) while a notification was waiting: take it back.
  $effect(() => {
    if (!store.openBreak?.plannedId) void cancelBreakEndAlert();
  });
  /** Starts a planned break; the first time, asks for notification permission (a real tap, which Android needs). */
  function startPlanned(id: string) {
    store.startPlannedBreak(id);
    if (trainingState.timerBackgroundAlerts) void ensureTimerAlertPermission();
  }

  // A planned break's time is up: once, a buzz and a word - you go on when you are ready.
  let alertedBreak: string | null = null;
  $effect(() => {
    const open = store.openBreak;
    const planned = open?.plannedId ? plannedList.find((b) => b.id === open.plannedId) : undefined;
    if (!planned || alertedBreak === planned.id) return;
    if (store.breakMs >= planned.minutes * 60_000) {
      alertedBreak = planned.id;
      haptic('warning');
      toast.show(`${planned.minutes} min break is over - time to go on`);
    }
  });

  /** Circuit headers in the list: which slot starts which group. Round-by-round running comes later. */
  const groupStarts = $derived.by(() => {
    const starts = new Map<string, ExerciseGroup>();
    for (const item of workoutItems({ exercises, groups: store.workout?.groups })) {
      if (item.kind === 'group') starts.set(item.members[0].slot.id, item.group);
    }
    return starts;
  });
  /** The number on each row: items in order (a circuit counts once), a circuit's exercises 1, 2, 3 within it. */
  const rowNumber = $derived.by(() => {
    const out = new Map<string, number>();
    workoutItems({ exercises, groups: store.workout?.groups }).forEach((item, i) => {
      if (item.kind === 'slot') out.set(item.slot.id, i + 1);
      else item.members.forEach((m, j) => out.set(m.slot.id, j + 1));
    });
    return out;
  });
  /** Each circuit's estimated length in minutes, for its card. */
  const groupMins = $derived(groupMinutes({ exercises, groups: store.workout?.groups }, 'estimate'));
  const progress = $derived(store.progress);
  const current = $derived(store.currentSlot);
  const expected = $derived(store.expectedMinutes);
  const elapsed = $derived(store.elapsedMinutes);

  const loggingSlot = $derived(exercises.find((e) => e.id === loggingSlotId) ?? null);

  /** What was logged the last time this exercise was done - not counting this session. */
  function lastTimeFor(slot: ExerciseSlot) {
    return findLastLogged(slot.typeId, trainingState.workouts, session?.sourceWorkoutId ?? session?.workout.id);
  }

  /**
   * Opens the finish sheet. For an exercise that records a duration, the
   * time actually spent on it (its own clock, which stops with the session
   * pause) is prefilled - rounded to whole minutes, and only once there is
   * at least half a minute of it, so a quick tick-off keeps the planned value.
   */
  function openFinish(slot: ExerciseSlot) {
    // Never started (the tap forgotten): what logging it will credit it - the time since the last thing ended, less a changeover.
    const ms = store.wasStarted(slot.id) ? store.slotElapsedMs(slot.id) : store.phase?.kind === 'changeover' || store.phase?.kind === 'warmup' ? store.phaseMs - changeoverMinutes(store.workout ?? {}, paceSettings.changeoverMin) * 60_000 : 0;
    const params = slot.activeParameters ?? trainingState.exerciseTypes.find((t) => t.id === slot.typeId)?.parameters ?? [];
    if (seedFor?.slotId !== slot.id) {
      seedFor = Array.isArray(params) && params.includes('duration') && ms >= 30_000
        ? { slotId: slot.id, values: { ...slotValues(slot), duration: Math.max(1, Math.round(ms / 60_000)) } }
        : null;
    }
    loggingSlotId = slot.id;
    sheetKey++;
  }

  /**
   * The finish sheet failed to open. It says so (and keeps a record under
   * Settings -> About & Help), closes cleanly so Finish works again, and
   * offers the full editor instead - the exercise can still be logged.
   */
  function handleSheetError(err: unknown) {
    const slotId = loggingSlotId;
    reportError(err, 'Finish exercise sheet');
    loggingSlotId = null;
    seedFor = null;
    if (slotId && !editorFailed) editingSlotId = slotId;
  }
  /** The full editor failed as well - don't bounce between the two. */
  let editorFailed = false;
  function handleEditorError(err: unknown) {
    reportError(err, 'Session exercise editor');
    editorFailed = true;
    isAddingExercise = false;
    editingSlotId = null;
  }

  /** "4:05", or "1:02:40" past an hour. */
  function clock(ms: number): string {
    const total = Math.floor(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = String(total % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  }
  const editingSlot = $derived(exercises.find((e) => e.id === editingSlotId) ?? null);

  /** Time left, finish estimate, longer/shorter than planned - the header line and the Time sheet. */
  const pace = $derived(store.pace);
  let showPace = $state(false);
  /** A small window (pop-up, split screen, watch size): the compact view, `MiniSession`, unless the full one was asked for. */
  const mini = $derived(miniViewOn(trainingState.tunableOn('session.miniView')));
  /** In a small window showing the full view anyway: the way back to the compact one. */
  const canGoMini = $derived(miniWindow.small && trainingState.tunableOn('session.miniView') && miniWindow.showFull);
  function timerLabelOf(slot: ExerciseSlot): string | null {
    if (groupIdOf(slot) || !hasRunnableTiming(slotValues(slot))) return null;
    return circuitGroupId === `${SOLO_PREFIX}${slot.id}` ? 'Resume' : isPacer(slotValues(slot)) ? 'Pacer' : 'Timer';
  }
  function circuitLabelOf(slot: ExerciseSlot): string | null {
    const gid = groupIdOf(slot);
    if (!gid) return null;
    return circuitGroupId === gid ? 'Resume circuit' : 'Start circuit';
  }
  const overrun = $derived(expected > 0 && elapsed > expected);

  // --- Handlers ---

  function handleLogged(values: ExerciseValues) {
    if (loggingSlotId) {
      store.logExercise(loggingSlotId, values);
      haptic(store.isComplete ? 'success' : 'tap');
    }
    loggingSlotId = null;
    seedFor = null;
  }

  /** A test's result was saved as a benchmark: the slot counts as done. */
  function handleTestRecorded(slotId: string) {
    const slot = exercises.find((e) => e.id === slotId);
    store.logExercise(slotId, { duration: slot?.prescribed?.duration ?? TEST_SLOT_MINUTES });
    haptic(store.isComplete ? 'success' : 'tap');
    loggingSlotId = null;
    seedFor = null;
  }

  /** A planned test goes in as the next thing to do. */
  function handleTestPlanned(slot: TestSlotType) {
    store.addPlannedExercise(slot);
    isAddingTest = false;
    isAddingExercise = false;
  }

  // --- Swiping a row ---
  function swipeDone(slot: ExerciseSlot) {
    if (lockedByRun(slot)) return;
    // A test is done when its result is in: swiping it away asks for the result instead.
    if (slot.test) { loggingSlotId = slot.id; return; }
    const name = slotTypeName(slot, trainingState.exerciseTypes);
    store.logExercise(slot.id, { ...(slot.prescribed ?? slotValues(slot)) });
    haptic(store.isComplete ? 'success' : 'tap');
    showUndo(`${name} done as prescribed`, () => store.unfinishExercise(slot.id));
  }
  /**
   * Skip on an exercise. A circuit's member asks first (unless Settings says not to): just this one - the circuit then
   * runs without it, its rests following the rest - or the whole circuit. Anything else is skipped at once.
   */
  function swipeSkip(slot: ExerciseSlot) {
    if (lockedByRun(slot)) return;
    const plan = skipPlan(store.exercises, slot.id);
    if (plan.kind === 'ask' && trainingState.tunableOn('circuit.askSkip')) {
      skipAsk = { slot, others: plan.others, circuit: circuitOf(slot)?.name || 'the circuit' };
      return;
    }
    skipSlots([slot]);
  }

  /** What the circuit-skip question is about, while it is open. */
  let skipAsk = $state<{ slot: ExerciseSlot; others: ExerciseSlot[]; circuit: string } | null>(null);

  /** Skips exercises together, with one Undo that reopens them all. */
  function skipSlots(slots: ExerciseSlot[], label?: string) {
    for (const s of slots) store.skipExercise(s.id);
    haptic('tap');
    const name = label ?? slotTypeName(slots[0], trainingState.exerciseTypes);
    showUndo(`${name} skipped`, () => { for (const s of [...slots].reverse()) store.unfinishExercise(s.id); });
  }

  function answerSkip(choice: string) {
    const ask = skipAsk;
    skipAsk = null;
    if (!ask) return;
    if (choice === 'one') skipSlots([ask.slot]);
    else if (choice === 'all') skipSlots([ask.slot, ...ask.others], ask.circuit.charAt(0).toUpperCase() + ask.circuit.slice(1));
  }

  function openFullEditor() {
    editingSlotId = loggingSlotId;
    loggingSlotId = null;
  }

  /**
   * The full form's save. While the session is running it writes the
   * `logged` bucket for an existing slot (it was opened from "edit full
   * details" on the finish sheet) and appends a new slot through
   * `addExercise`, which applies the added-exercise preference.
   */
  function handleFormSave(data: { typeId: string; categoryId?: string; activeParameters: ParameterBlock[]; values: ExerciseValues; planNote?: string }) {
    if (isAddingExercise) {
      const id = generateId();
      store.addExercise({ id, ...data }, trainingState.addedExerciseTarget, { pending: addAsTodo || startingCircuit });
      if (startingCircuit) {
        // The first member of a new circuit: it becomes the circuit, with its settings open to adjust.
        const gid = generateId();
        store.regroupExercises(groupSlots(groupingBase(), [id], { id: gid, rounds: 3, transition: 15, roundRest: 60 }));
        openGroupId = gid;
        startingCircuit = false;
      }
      const into = addToGroupId;
      addToGroupId = null;
      if (into) {
        // It lands at the end; move it to the end of the circuit it was added to.
        const base = groupingBase();
        const added = base.exercises.find((e) => e.id === id);
        if (added) store.regroupExercises(addToGroup({ ...base, exercises: base.exercises.filter((e) => e.id !== id) }, into, added));
      }
      isAddingExercise = false;
      addAsTodo = false;
    } else if (editingSlotId) {
      // Type/parameter changes first, then the log - `logExercise` is what
      // settles the slot and moves focus on, so it goes last.
      const planned = editingSlot?.prescribed;
      if (data.planNote !== undefined && planned) store.updateExercise(editingSlotId, { ...data, values: { ...planned, notes: data.planNote || undefined } }, 'prescribed');
      store.updateExercise(editingSlotId, data, 'logged');
      store.logExercise(editingSlotId, data.values);
      editingSlotId = null;
    }
  }

  /** Edit mode: a saved circuit goes in as a copy, after the focused exercise (or its circuit), still to do. */
  /** A circuit goes in after the exercise being done (or its circuit) - or, from the builder, at the end of the session. */
  function addSavedCircuit(circuit: Circuit, atEnd = false) {
    const base = groupingBase();
    const focus = base.exercises[store.currentIndex];
    let at = base.exercises.length === 0 ? 0 : store.currentIndex + 1;
    if (focus?.groupId) while (at < base.exercises.length && base.exercises[at].groupId === focus.groupId) at++;
    if (atEnd) at = base.exercises.length;
    const added = insertCircuit({ exercises: [], groups: base.groups }, circuit, generateId);
    const exercises = [...base.exercises.slice(0, at), ...added.exercises, ...base.exercises.slice(at)];
    store.regroupExercises(normaliseGroups({ exercises, groups: added.groups }));
    const made = added.groups?.[added.groups.length - 1];
    if (made) openGroupId = made.id;
    isAddingSavedCircuit = false;
  }

  /** The builder's Add: saved first when asked, then in at the end of the session. */
  async function addBuilt(circuit: Circuit, save: 'none' | 'new' | 'update') {
    if (save !== 'none') await trainingState.saveCircuit(circuit);
    addSavedCircuit(circuit, true);
    building = null;
  }

  /**
   * The list while a card is being dragged. The steps of a drag stay here, not in the session: the drag library puts a
   * stand-in card into the list as it moves, and storing those steps once left a stand-in in the saved session - two
   * cards with one id, an error on every start until the app's data was wiped. Only the drop is written.
   */
  let dragItems = $state<ExerciseSlot[] | null>(null);
  const editItems = $derived(dragItems ?? exercises);
  $effect(() => { if (!isEditingPlan) dragItems = null; });

  function handleDnd(e: CustomEvent<DndEvent<ExerciseSlot>>) {
    dragItems = e.detail.items;
  }

  /** On drop, an exercise landing inside a circuit joins it; a member dragged out leaves (as in the plan editor). */
  function handleDndFinalize(e: CustomEvent<DndEvent<ExerciseSlot>>) {
    dragItems = null;
    const base = groupingBase();
    store.regroupExercises(normaliseGroups({ exercises: settleAfterMove(settleDrop(base.exercises, e.detail.items)), groups: base.groups }));
  }

  const circuitOf = (slot: ExerciseSlot) => (slot.groupId ? store.workout?.groups?.find((g) => g.id === slot.groupId) : undefined);
  /** The workout as the grouping helpers want it (a plain copy, never the live proxy). */
  const groupingBase = () => ({ exercises: $state.snapshot(store.exercises) as ExerciseSlot[], groups: $state.snapshot(store.workout?.groups) as ExerciseGroup[] | undefined });

  /** A member of the circuit that is running: its run owns it, so it can't be finished, skipped or removed meanwhile. */
  const lockedByRun = (slot: ExerciseSlot) => !!circuitGroupId && slot.groupId === circuitGroupId;

  /** Removes an exercise (a logged one included) with an Undo that puts back the list, circuits and focus. */
  function removeWithUndo(slot: ExerciseSlot) {
    if (lockedByRun(slot)) return;
    const before = { ...groupingBase(), index: store.currentIndex };
    store.removeExercise(slot.id);
    showUndo(`${slotTypeName(slot, trainingState.exerciseTypes)} removed`, () => {
      store.regroupExercises(before);
      store.focusExercise(before.index);
    });
  }

  function dissolveCircuit(groupId: string) {
    if (circuitGroupId === groupId) return; // it is running: finish or stop it first
    const before = groupingBase();
    const name = before.groups?.find((g) => g.id === groupId)?.name || 'Circuit';
    store.regroupExercises(ungroup(before, groupId));
    showUndo(`${name} ungrouped`, () => store.regroupExercises(before));
  }

  function leaveCircuit(slotId: string) {
    const slot = store.exercises.find((s) => s.id === slotId);
    if (!slot || lockedByRun(slot)) return;
    store.regroupExercises(takeOutOfGroup(groupingBase(), slotId));
  }

  function togglePicked(id: string) {
    pickedSlotIds = pickedSlotIds.includes(id) ? pickedSlotIds.filter((p) => p !== id) : [...pickedSlotIds, id];
  }

  /** Turns the picked exercises into a circuit: rounds from the most sets any has, else 3 (as in the plan editor). */
  function makeCircuit() {
    if (pickedSlotIds.length < 1) return;
    const chosen = store.exercises.filter((e) => pickedSlotIds.includes(e.id));
    const sets = Math.max(0, ...chosen.map((e) => {
      const v = slotValues(e);
      return v?.sets || (Array.isArray(v?.reps) ? repsPerSet(v).length : 0);
    }));
    store.regroupExercises(groupSlots(groupingBase(), pickedSlotIds, { id: generateId(), rounds: sets || 3, transition: 15, roundRest: 60 }));
    pickedSlotIds = [];
    isPickingCircuit = false;
  }

  // Back leaves the circuit picker first, then Edit mode, before it would minimise the session.
  backWhile(() => isEditingPlan && !formOpen, () => { if (isPickingCircuit) { isPickingCircuit = false; pickedSlotIds = []; } else isEditingPlan = false; });

  // Edit mode has nothing to show once the list is empty (the empty-state
  // branch takes over), so leave it rather than stranding the toggle on.
  $effect(() => {
    if (exercises.length === 0 && isEditingPlan) isEditingPlan = false;
  });

  /**
   * A finished interval run, logged against the exercise it was run for.
   * Opens the normal finish sheet with the protocol's real numbers seeded,
   * rather than logging silently - what the timer counted and what the user did
   * are usually but not always the same thing.
   */
  function handleSaveAndFinish() {
    isExiting = false;
    settleRunningCircuit();
    trainingState.finishSession();
  }

  /**
   * Stopping the session with a circuit (or a single exercise's timer) open: what it recorded is logged first, as
   * if it had been ended there, and the run goes - otherwise its clock and notification would carry on behind the
   * rating, and the sets it counted would be lost. Members it did no set for stay as they were (unlogged).
   */
  function settleRunningCircuit() {
    if (!circuitGroupId) return;
    const done = settleCircuit();
    if (done) for (const [slotId, v] of Object.entries(done)) if (v) store.logExercise(slotId, v);
    forgetCircuitRun();
    circuitGroupId = null;
    circuitVisible = false;
  }

  function handleDiscard() {
    isExiting = false;
    trainingState.discardSession();
  }
</script>

{#if session && store.isModalOpen && mini}
  <MiniSession
    timerLabel={timerLabelOf}
    circuitLabel={circuitLabelOf}
    onMinimize={() => store.minimize()}
    onFull={() => (miniWindow.showFull = true)}
    onEnd={() => (isExiting = true)}
    onPace={() => (showPace = true)}
    onDone={swipeDone}
    onSkip={(slot) => {
      // A circuit is one item here, as on its card: Skip skips all of it that is still to do (with Undo).
      const gid = groupIdOf(slot);
      if (gid) skipSlots(pendingMembers(exercises, gid), circuitOf(slot)?.name || 'Circuit');
      else swipeSkip(slot);
    }}
    onTimer={(slot) => openSolo(slot.id)}
    onCircuit={(slot) => { const gid = groupIdOf(slot); if (gid) openCircuit(gid); }}
    onFinishSession={handleSaveAndFinish}
  />
{:else if session && store.isModalOpen}
  <div class="fixed inset-0 z-[110] safe-y bg-app-bg flex flex-col animate-in fade-in duration-200">
    <!-- Header: identity, clock, and the two ways out -->
    <header class="shrink-0 border-b border-border bg-surface/80 backdrop-blur-md">
      <div class="max-w-lg mx-auto w-full px-4 pt-3 pb-2.5 space-y-2 short:max-w-none short:flex short:items-center short:gap-4 short:py-1 short:space-y-0">
        <div class="flex items-start gap-3 short:flex-1 short:min-w-0 short:items-center cramped:gap-1 {isEditingPlan ? '' : 'cramped:flex-none'}">
          <button
            onclick={() => store.minimize()}
            class="btn-icon -ml-2 shrink-0"
            aria-label="Minimise session"
            title="Minimise — the session keeps running"
          >
            <Icon icon="ic:baseline-keyboard-arrow-down" class="text-2xl" />
          </button>
          <!-- In a low window the clock gives way while editing (the list needs the room), and the name comes back. -->
          <div class="@container min-w-0 flex-1 {isEditingPlan ? '' : 'cramped:hidden'}">
            <!-- What the time counts as, on the title line - no separate status row: an exercise is a green dot (its own clock
                 is on its card); warm-up and changeover say so with their time; a break is amber. On a narrow phone the
                 state is a small line above the name (always there, so the header doesn't jump when an exercise starts),
                 and the name gets the full width. -->
            <h2 class="text-title text-content flex flex-wrap items-center gap-x-1.5 min-w-0">
              <span class="shrink-0 inline-flex items-center gap-1.5 @max-[17rem]:basis-full">
                <span class="shrink-0 w-2 h-2 rounded-full {ph === 'break' ? 'bg-warning' : ph === 'exercise' ? 'bg-success animate-pulse' : 'bg-content-subtle'}" aria-hidden="true"></span>
                {#if ph !== 'exercise'}
                  <span class="text-label font-bold tabular-nums {ph === 'break' ? 'text-warning' : 'text-content-muted'}">{ph === 'break' ? 'Break' : ph === 'warmup' ? 'Warm-up' : store.isComplete ? 'Cool-down' : 'Changeover'}{ph === 'break' ? '' : ` ${clock(store.phaseMs)}`}</span>
                {:else}
                  <span class="hidden @max-[17rem]:inline text-label font-bold text-success">Exercise</span>
                {/if}
              </span>
              <span class="min-w-0 flex-1 truncate">{session.workout.notes || 'Session'}</span>
              <span class="sr-only">{ph === 'exercise' ? '(an exercise running)' : ''}</span>
            </h2>
            {#if session.workout.description}
              <!-- The clamp sits on a span: a button's own display overrides line-clamp, which let long notes fill half the screen. -->
              <button onclick={() => showNotes = true} class="short:hidden block w-full text-left mt-0.5 text-caption text-content-subtle hover:text-content" title="Read all notes">
                <span class="line-clamp-1 leading-snug break-words">{session.workout.description}</span>
              </button>
            {/if}
          </div>
          {#if canGoMini}
            <button onclick={() => (miniWindow.showFull = false)} class="btn-icon shrink-0" aria-label="Compact view" title="Compact view: the exercise and the buttons to go on">
              <Icon icon="ic:baseline-close-fullscreen" class="text-xl" />
            </button>
          {/if}
          <button
            onclick={() => showNotes = true}
            class="btn-icon shrink-0"
            aria-label="Session notes"
            title="Notes — the session's, the week's and each exercise's"
          >
            <Icon icon="ic:outline-sticky-note-2" class="text-xl" />
          </button>
        </div>

        <!-- Clock and progress (Pause and End are in the bar at the bottom, in reach of a thumb). A tap opens the time
             against the plan: what is left, when it ends, longer or shorter (SessionPaceSheet). -->
        <button
          onclick={() => (showPace = true)}
          class="w-full flex items-center gap-3 text-left rounded-control -mx-1 px-1 py-0.5 hover:bg-surface-elevated/50 active:bg-surface-elevated short:w-[42%] short:shrink-0 short:mx-0 cramped:w-auto cramped:flex-1 cramped:min-w-0 {isEditingPlan ? 'short:hidden' : ''}"
          aria-label="Time against the plan: {formatClock(store.elapsedMs)} so far{pace && pace.pendingCount > 0 ? `, about ${formatMinutes(pace.remainingMin)} left` : ''}"
        >
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex items-baseline justify-between gap-2 min-w-0">
              <span class="text-metric text-content tabular-nums shrink-0 {overrun ? 'text-warning' : ''}">
                {formatClock(store.elapsedMs)}
              </span>
              <!-- When it doesn't fit beside the clock, the difference to the plan goes first, then the break, then the words
                   "left"/"done" (fitLine); the Time sheet has it all. -->
              <span class="fit-stats min-w-0 text-label text-content-subtle tabular-nums truncate" use:fitLine={3}>
                {#if progress.total === 0}
                  No exercises yet
                {:else}
                  {#if pace && pace.pendingCount > 0}~{formatMinutes(pace.remainingMin)}<span class="fit-word">{' left'}</span>{#if pace.breakMin >= 1}<span class="fit-break">&nbsp;+&nbsp;{formatMinutes(Math.round(pace.breakMin))} break</span>{/if}{#if Math.round(pace.deltaMin) !== 0}<span class="fit-delta">&nbsp;<span class={pace.deltaMin > 0 ? 'text-warning' : 'text-success'}>({formatDelta(pace.deltaMin)})</span></span>{/if}{' · '}{/if}{progress.settled}/{progress.total}<span class="fit-word">{' done'}</span>
                {/if}
              </span>
            </div>
            <div class="h-1.5 bg-surface-elevated rounded-control overflow-hidden">
              <div
                class="h-full rounded-control transition-all duration-500 {overrun ? 'bg-warning' : 'bg-primary'}"
                style="width: {pace && pace.projectedMin > 0 && progress.total > 0 ? Math.min(100, (pace.elapsedMin / pace.projectedMin) * 100) : 0}%"
              ></div>
            </div>
          </div>
          <Icon icon="ic:baseline-chevron-right" class="text-lg text-content-subtle shrink-0" />
        </button>
      </div>
    </header>

    <!-- Exercise list -->
    <div class="flex-1 overflow-y-auto no-scrollbar">
      <div class="max-w-lg mx-auto w-full px-4 py-4 pb-40 short:pb-24 short:py-2 space-y-2.5">
        <PainHeadsUp workout={session.workout} variant="line" />
        {#if store.openBreak && !isEditingPlan}<BreakPanel onResume={resumeSession} />{/if}
        {#if !isEditingPlan && exercises.length > 0}<WarmupCard />{/if}
        {#if exercises.length === 0}
          <div class="py-10 px-6 text-center space-y-4">
            <p class="text-body text-content-muted">Nothing in this session yet.</p>
            <button onclick={() => isAddingExercise = true} class="btn btn-primary w-full max-w-xs">
              <Icon icon="ic:baseline-plus" class="text-lg" /> Add an exercise
            </button>
          </div>
        {:else if isEditingPlan}
          <!-- Edit mode: drag to reorder, remove, add. Deliberately a
               separate mode rather than handles always on show - the
               normal path is going through the list, not rearranging it. -->
          {#if isPickingCircuit}
            <p class="px-1 text-caption text-content-subtle">Pick the exercises to do in rounds - a circuit, or a superset.</p>
            {#each exercises as slot (slot.id)}
              {@const on = pickedSlotIds.includes(slot.id)}
              <button
                onclick={() => togglePicked(slot.id)}
                class="w-full p-3 min-h-11 rounded-card border flex items-center gap-2.5 text-left transition-colors {on ? 'bg-primary/10 border-primary/50' : 'bg-surface/60 border-border hover:border-border-strong'}"
                aria-pressed={on}
              >
                <Icon icon={on ? 'ic:baseline-check-box' : 'ic:baseline-check-box-outline-blank'} class="text-xl shrink-0 {on ? 'text-primary' : 'text-content-subtle'}" />
                <div class="min-w-0 flex-1">
                  <p class="text-body font-bold text-content truncate">{slotTypeName(slot, trainingState.exerciseTypes)}</p>
                  <p class="text-caption text-content-subtle truncate">{slotSummary(slot) || '—'}</p>
                </div>
                {#if circuitOf(slot)}
                  <span class="shrink-0 max-w-[40%] truncate text-caption text-content-subtle">{circuitOf(slot)?.name || 'Circuit'}</span>
                {/if}
              </button>
            {/each}
            <!-- Pinned to the bottom of the list: with a long session the buttons sat below every row, out of sight. -->
            <div class="sticky bottom-0 z-10 -mx-4 px-4 pt-2 pb-2 bg-app-bg space-y-1">
              {#if pickedSlotIds.length === 0}
                <p class="px-1 text-caption text-content-subtle">Tick at least one exercise to make a circuit.</p>
              {:else if pickedSlotIds.length === 1}
                <p class="px-1 text-caption text-content-subtle">One exercise repeats in rounds on its own; tick more to alternate them.</p>
              {/if}
              <div class="flex gap-2">
                <button
                  onclick={makeCircuit}
                  disabled={pickedSlotIds.length < 1}
                  class="btn btn-primary flex-1"
                >Make circuit{pickedSlotIds.length ? ` (${pickedSlotIds.length})` : ''}</button>
                <button onclick={() => { isPickingCircuit = false; pickedSlotIds = []; }} class="btn btn-secondary">Cancel</button>
              </div>
            </div>
          {:else}
          <div class="grid grid-cols-2 gap-2">
            <button
              onclick={() => (isAddingSavedCircuit = true)}
              class="min-h-11 py-2.5 rounded-control border border-dashed border-border-strong text-label font-bold text-content-subtle hover:text-primary hover:border-primary/50 transition-colors flex items-center justify-center gap-1.5"
            >
              <Icon icon="ic:baseline-repeat" class="text-base" /> Circuit
            </button>
            <button
              onclick={() => (isAddingTest = true)}
              class="min-h-11 py-2.5 rounded-control border border-dashed border-border-strong text-label font-bold text-content-subtle hover:text-primary hover:border-primary/50 transition-colors flex items-center justify-center gap-1.5"
            >
              <Icon icon="ic:baseline-flag" class="text-base" /> Test
            </button>
          </div>
          <section
            class="space-y-2.5 outline-none"
            use:dragHandleZone={{ items: editItems, flipDurationMs: motionMs(200), dropTargetStyle: {} }}
            onconsider={handleDnd}
            onfinalize={handleDndFinalize}
          >
            {#each editItems as slot, i (slot.id)}
              {@const group = circuitOf(slot)}
              {@const first = !!group && groupStarts.get(slot.id)?.id === group.id}
              <!-- A circuit's exercises join into one card, as in the session list: its header on top, the rows below it
                   with a line between them (each row still drags by its own handle). -->
              {@const joinedAbove = !!group && editItems[i - 1]?.groupId === slot.groupId}
              {@const joinedBelow = !!group && editItems[i + 1]?.groupId === slot.groupId}
              <div animate:flip={{ duration: motionMs(200) }} class="p-3 bg-surface/60 border border-border rounded-card space-y-2 {group ? 'border-l-4 border-l-primary/60' : ''} {joinedAbove ? 'rounded-t-none border-t-border/60' : ''} {joinedBelow ? 'rounded-b-none border-b-0 !mb-0' : ''}">
                {#if group && first}
                  <div class="flex items-center gap-1.5 text-caption text-content-subtle min-w-0">
                    <button
                      onclick={() => { if (circuitGroupId !== group.id) openGroupId = openGroupId === group.id ? null : group.id; }}
                      class="min-w-0 flex-1 min-h-11 flex items-center gap-1.5 text-left"
                      aria-expanded={openGroupId === group.id}
                      title="Rounds and rests"
                    >
                      <Icon icon="ic:baseline-repeat" class="text-sm shrink-0" />
                      <span class="font-bold text-content-muted truncate max-w-[45%] shrink-0">{group.name || 'Circuit'}</span>
                      <span class="truncate min-w-0">· {groupSummary(group)}</span>
                      <Icon icon={openGroupId === group.id ? 'ic:baseline-expand-less' : 'ic:baseline-expand-more'} class="text-sm shrink-0" />
                    </button>
                    <button
                      onclick={() => dissolveCircuit(group.id)}
                      disabled={circuitGroupId === group.id}
                      class="btn-quiet shrink-0 px-3 bg-surface-elevated text-label font-bold text-content-muted disabled:opacity-40"
                      title={circuitGroupId === group.id ? 'It is running: finish or stop it first' : 'Turn the circuit back into separate exercises'}
                    >Ungroup</button>
                  </div>
                  {#if openGroupId === group.id}
                    <GroupSettings
                      {group}
                      nameOf={(id) => { const m = exercises.find((e) => e.id === id); return m ? slotTypeName(m, trainingState.exerciseTypes) : ''; }}
                      onchange={(g) => store.regroupExercises(updateGroup(groupingBase(), g))}
                    />
                  {/if}
                {/if}
                <div class="flex items-center gap-2.5">
                  <!-- Only the handle drags: a finger anywhere else on the card scrolls the list. -->
                  <div use:dragHandle class="shrink-0 -ml-1 min-w-11 min-h-11 grid place-items-center touch-none cursor-grab active:cursor-grabbing text-content-subtle" aria-label="Drag {slotTypeName(slot, trainingState.exerciseTypes)} to reorder">
                    <Icon icon="ic:baseline-drag-indicator" class="text-xl" />
                  </div>
                  <button onclick={() => { if (!lockedByRun(slot)) editingSlotId = slot.id; }} class="min-w-0 flex-1 min-h-11 flex flex-col justify-center text-left" title="Edit what you did">
                    <p class="text-body font-bold text-content truncate">{slotTypeName(slot, trainingState.exerciseTypes)}</p>
                    <p class="text-caption text-content-subtle truncate">{slotSummary(slot) || '—'}</p>
                  </button>
                  {#if group}
                    <button
                      onclick={() => { addToGroupId = group.id; isAddingExercise = true; }}
                      class="btn-icon shrink-0 hover:text-primary {group.id !== slot.groupId || editItems[editItems.indexOf(slot) + 1]?.groupId === group.id ? 'hidden' : ''}"
                      aria-label="Add an exercise to this circuit"
                      title="Add to {group.name || 'the circuit'}"
                    >
                      <Icon icon="ic:baseline-plus" class="text-xl" />
                    </button>
                    <button
                      onclick={() => leaveCircuit(slot.id)}
                      disabled={lockedByRun(slot)}
                      class="btn-icon shrink-0 disabled:opacity-40"
                      aria-label="Take out of the circuit"
                      title="Take out of the circuit"
                    >
                      <Icon icon="ic:baseline-logout" class="text-xl" />
                    </button>
                  {/if}
                  <button
                    onclick={() => removeWithUndo(slot)}
                    disabled={lockedByRun(slot)}
                    class="btn-icon shrink-0 ml-1 hover:text-danger disabled:opacity-40"
                    aria-label="Remove exercise"
                  >
                    <Icon icon="ic:baseline-delete" class="text-xl" />
                  </button>
                </div>
              </div>
            {/each}
          </section>
          {/if}
        {:else}
          {#each exercises as slot, index (slot.id)}
            {@const status = slotStatus(slot)}
            {@const isCurrent = index === store.currentIndex}
            {@const groupStart = groupStarts.get(slot.id)}
            {#if itemStartsAt.has(index)}
              {@render takenAt(itemStartsAt.get(index)!)}
              {#each breaksAt(itemStartsAt.get(index)!) as b (b.planned?.id ?? b.taken?.id)}
                {@render breakRow(b)}
              {/each}
            {/if}
            {#if groupStart}
              {@const gid = groupStart.id}
              {@const members = exercises.filter((e) => e.groupId === gid)}
              {@const left = pendingMembers(exercises, gid)}
              {@const anyDone = members.some((e) => slotStatus(e) === 'done')}
              {@const isHere = !!current && current.groupId === gid && slotStatus(current) === 'pending'}
              {@const open = openCircuits.has(gid)}
              {@const paceRow = pace?.rows.find((r) => r.key === `group:${gid}`)}
              {@const mins = left.length === 0 && !anyDone ? undefined : paceRow ? (left.length > 0 ? paceRow.remainingMin : paceRow.spentMin) : groupMins.get(gid)}
              <!-- A circuit is one item: its name, what is in it and its time, collapsed. Open it for its exercises. -->
              <div class="rounded-card border border-l-4 border-l-primary/60 transition-all {isHere ? 'bg-surface border-primary/50 shadow-card' : left.length > 0 ? 'bg-surface/40 border-border' : 'bg-surface/20 border-border/60'}">
                <div class="flex items-center gap-1 pr-1.5">
                  <button onclick={() => toggleCircuit(gid)} class="min-w-0 flex-1 p-3.5 pr-1 min-h-11 flex items-center gap-3 text-left" aria-expanded={open} aria-label="{groupStart.name || 'Circuit'}: {open ? 'hide' : 'show'} its exercises">
                    <span class="shrink-0 w-8 h-8 rounded-full grid place-items-center {left.length === 0 ? (anyDone ? 'bg-success/15 text-success' : 'bg-surface-elevated text-content-subtle') : isHere ? 'bg-primary text-on-primary' : 'bg-primary/10 text-primary'}" aria-hidden="true">
                      <Icon icon={left.length === 0 ? (anyDone ? 'ic:baseline-check' : 'ic:baseline-remove') : 'ic:baseline-repeat'} class="text-base" />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block text-body font-bold truncate {left.length > 0 ? 'text-content' : 'text-content-muted'}">{groupStart.name || 'Circuit'}</span>
                      <span class="block text-caption text-content-subtle truncate tabular-nums">
                        {members.length} {members.length === 1 ? 'exercise' : 'exercises'} · {groupStart.rounds} {groupStart.rounds === 1 ? 'round' : 'rounds'}{left.length > 0 && paceRow && paceRow.remainingMin < 1 && paceRow.spentMin >= 1 ? ` · ${formatMinutes(Math.round(paceRow.spentMin))} so far` : mins ? ` · ${left.length > 0 ? '~' : ''}${formatMinutes(Math.max(1, Math.round(mins)))}${left.length > 0 && paceRow ? ' left' : ''}` : ''}{left.length > 0 && left.length < members.length ? ` · ${members.length - left.length}/${members.length} done` : left.length === 0 ? (anyDone ? ' · done' : ' · skipped') : ''}
                      </span>
                      {#if !open}<span class="block text-caption text-content-muted truncate">{members.map((m) => slotTypeName(m, trainingState.exerciseTypes)).join(' · ')}</span>{/if}
                    </span>
                    <Icon icon={open ? 'ic:baseline-expand-less' : 'ic:baseline-expand-more'} class="text-xl text-content-subtle shrink-0" />
                  </button>
                  {#if left.length > 0 && !isHere && !store.isComplete}
                    <!-- Out of order: start it from here too (the current circuit has the full buttons below). -->
                    <button onclick={() => openCircuit(gid)} class="btn-icon shrink-0 text-primary" aria-label="{circuitGroupId === gid ? 'Resume' : 'Start'} {groupStart.name || 'the circuit'}" title={circuitGroupId === gid ? 'Resume' : 'Start circuit'}>
                      <Icon icon="ic:baseline-play-arrow" class="text-2xl" />
                    </button>
                  {/if}
                </div>
                {#if open}
                  <!-- Its exercises, inside the card as plain rows - not cards of their own, so they can't be mistaken for
                       the session's other items. A tap shows one's details (notes, how-to) with a quiet Skip and Finish:
                       the circuit run is the usual way through them. -->
                  <ul class="mx-3.5 mb-2 border-t border-border/70 divide-y divide-border/70" aria-label="Exercises in {groupStart.name || 'the circuit'}">
                    {#each members as m (m.id)}
                      {@const ms = slotStatus(m)}
                      {@const shown = memberShown === m.id}
                      <li>
                        <div class="flex items-center gap-1">
                          <button
                            onclick={() => { memberShown = shown ? null : m.id; if (ms === 'pending') store.focusExercise(exercises.indexOf(m)); }}
                            class="min-w-0 flex-1 min-h-11 py-1.5 flex items-center gap-2.5 text-left"
                            aria-expanded={shown}
                            aria-label="{slotTypeName(m, trainingState.exerciseTypes)}: {shown ? 'hide' : 'show'} details"
                          >
                            <span class="shrink-0 w-6 h-6 rounded-full grid place-items-center text-caption font-bold {ms === 'done' ? 'bg-success/15 text-success' : 'bg-surface-elevated text-content-subtle'}" aria-hidden="true">
                              {#if ms === 'done'}<Icon icon="ic:baseline-check" class="text-sm" />{:else if ms === 'skipped'}<Icon icon="ic:baseline-remove" class="text-sm" />{:else}{rowNumber.get(m.id)}{/if}
                            </span>
                            <span class="min-w-0 flex-1">
                              <span class="block text-label font-semibold truncate {ms === 'pending' ? 'text-content' : 'text-content-muted'}">{slotTypeName(m, trainingState.exerciseTypes)}</span>
                              <span class="block text-caption text-content-subtle truncate">{ms === 'skipped' ? 'Skipped' : slotSummary(m) || '—'}</span>
                            </span>
                            <Icon icon={shown ? 'ic:baseline-expand-less' : 'ic:baseline-expand-more'} class="text-base text-content-subtle shrink-0" />
                          </button>
                          {#if ms !== 'pending'}
                            <button onclick={() => store.unfinishExercise(m.id)} disabled={lockedByRun(m)} class="btn-icon shrink-0 hover:text-primary disabled:opacity-40" aria-label="Reopen {slotTypeName(m, trainingState.exerciseTypes)}" title="Reopen — correct what you logged">
                              <Icon icon="ic:baseline-undo" class="text-lg" />
                            </button>
                          {/if}
                        </div>
                        {#if shown}
                          <div class="pb-3 space-y-2">
                            <ExerciseDetails slot={m} showHowTo lastTime={lastTimeFor(m)} />
                            {#if ms === 'pending'}
                              <div class="flex justify-end gap-1">
                                <button onclick={() => swipeSkip(m)} disabled={lockedByRun(m)} class="btn-quiet px-3 text-label font-bold text-content-subtle hover:text-content disabled:opacity-40">Skip</button>
                                <button onclick={() => openFinish(m)} disabled={lockedByRun(m)} class="btn-quiet px-3 text-label font-bold text-primary disabled:opacity-40 gap-1"><Icon icon="ic:baseline-check" class="text-base" /> Finish</button>
                              </div>
                            {/if}
                          </div>
                        {/if}
                      </li>
                    {/each}
                  </ul>
                {/if}
                {#if isHere && !store.isComplete}
                  <div class="px-3.5 pb-3.5 flex gap-2">
                    <button
                      onclick={() => skipSlots(left, groupStart.name || 'Circuit')}
                      disabled={circuitGroupId === gid}
                      class="btn shrink-0 py-3 bg-surface-elevated/50 hover:bg-surface-elevated text-content-subtle hover:text-content border border-border-strong/50 active:scale-[0.98]"
                      aria-label="Skip the whole circuit"
                    >Skip all</button>
                    <button onclick={() => openCircuit(gid)} class="btn btn-primary flex-1 min-w-0 py-3 active:scale-[0.98]">
                      <Icon icon="ic:baseline-play-arrow" class="text-lg" />
                      {circuitGroupId === gid ? 'Resume circuit' : 'Start circuit'}
                    </button>
                  </div>
                {/if}
              </div>
            {/if}
            <!-- A circuit's exercises are rows inside its card (above), never cards of their own. -->
            {#if !slot.groupId || !groupIdOf(slot)}
            <!-- Swipe a pending exercise: right = done as prescribed,
                 left = skip (both with Undo). The solid backing hides
                 the coloured layer until the row slides off it. -->
            <div class="relative">
              <div
                class="peer relative z-10 bg-app-bg rounded-card"
                use:swipeRow={{ enabled: status === 'pending' && !store.isComplete && !lockedByRun(slot), onRight: () => swipeDone(slot), onLeft: () => swipeSkip(slot) }}
              >
                <div
                  class="rounded-card border transition-all {slot.groupId ? 'border-l-4 border-l-primary/60' : ''} {isCurrent
                    ? 'bg-surface border-primary/50 shadow-card'
                    : status === 'pending'
                      ? 'bg-surface/40 border-border'
                      : 'bg-surface/20 border-border/60'}"
                >
                  <div class="flex items-center gap-3 p-3.5">
                    <!-- The status pip and the name are one target: jump to this exercise. -->
                    <button onclick={() => store.focusExercise(index)} class="min-w-0 flex-1 min-h-11 flex items-center gap-3 text-left" aria-label="Go to exercise {index + 1}: {slotTypeName(slot, trainingState.exerciseTypes)}">
                      <span
                        class="shrink-0 w-8 h-8 rounded-full grid place-items-center text-caption font-bold transition-colors {status === 'done'
                          ? 'bg-success/15 text-success'
                          : status === 'skipped'
                            ? 'bg-surface-elevated text-content-subtle'
                            : isCurrent
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface-elevated text-content-subtle'}"
                        aria-hidden="true"
                      >
                        {#if status === 'done'}
                          <Icon icon="ic:baseline-check" class="text-base" />
                        {:else if status === 'skipped'}
                          <Icon icon="ic:baseline-remove" class="text-base" />
                        {:else}
                          {rowNumber.get(slot.id) ?? index + 1}
                        {/if}
                      </span>
                      <span class="min-w-0 flex-1">
                        <span class="block text-body font-bold truncate {status === 'pending' ? 'text-content' : 'text-content-muted'}">
                          {slotTypeName(slot, trainingState.exerciseTypes)}
                        </span>
                        <!-- The open card shows its values in full below, so the one-line summary would say it twice. -->
                        {#if !(isCurrent && status === 'pending' && slot.prescribed)}
                        <span class="text-caption text-content-subtle truncate flex items-center gap-1.5">
                          {#if status === 'skipped'}
                            <span class="text-content-subtle">Skipped</span>
                          {:else if !slot.prescribed}
                            <span class="text-primary/80">Extra</span>
                            {#if slotSummary(slot)}&middot; {slotSummary(slot)}{/if}
                          {:else}
                            {slotSummary(slot) || '—'}
                          {/if}
                        </span>
                        {/if}
                      </span>
                    </button>

                    {#if isCurrent && status === 'pending' && groupIdOf(slot) && circuitGroupId !== slot.groupId}
                      <!-- A circuit member waits for the circuit to start: no clock running yet (it sits under its circuit's card). -->
                    {:else if isCurrent && status === 'pending' && store.wasStarted(slot.id)}
                      <!-- This exercise's own clock, from its Start: it stops with Pause (here or the session's)
                           and carries on from here if you come back to it. -->
                      {@const running = store.activeSlotId === slot.id && !store.isPaused}
                      <span
                        class="shrink-0 flex items-center gap-1 px-2 py-1 rounded-control text-caption tabular-nums {running ? 'bg-primary/10 text-primary' : 'bg-surface-elevated text-content-subtle'}"
                        title="Time on this exercise"
                        aria-label="Time on this exercise: {clock(store.slotElapsedMs(slot.id))}{running ? '' : ', paused'}"
                      >
                        <Icon icon={running ? 'ic:baseline-timer' : 'ic:baseline-pause'} class="text-sm" />
                        {clock(store.slotElapsedMs(slot.id))}
                      </span>
                    {:else if store.slotElapsedMs(slot.id) >= 60_000}
                      <span class="shrink-0 text-caption text-content-subtle tabular-nums" title="Time spent on this exercise" aria-label="Time spent on this exercise: {Math.round(store.slotElapsedMs(slot.id) / 60_000)} minutes">{Math.round(store.slotElapsedMs(slot.id) / 60_000)} min</span>
                    {/if}

                    {#if status !== 'pending'}
                      <button
                        onclick={() => store.unfinishExercise(slot.id)}
                        class="btn-icon shrink-0 hover:text-primary"
                        aria-label="Reopen this exercise"
                        title="Reopen — correct what you logged"
                      >
                        <Icon icon="ic:baseline-undo" class="text-xl" />
                      </button>
                    {/if}
                  </div>

                  <!-- The current exercise opens up: what to do, then the actions -->
                  {#if isCurrent && status === 'pending'}
                    {@const active = store.activeSlotId === slot.id}
                    {@const begun = store.wasStarted(slot.id)}
                    <div class="px-3.5 pb-3.5 space-y-3 animate-in fade-in duration-200">
                      <ExerciseDetails {slot} showHowTo lastTime={lastTimeFor(slot)} />

                      <!-- Only the buttons for where it stands: not started (Skip · Start), running (Pause · Finish), paused (Finish · Resume).
                           Swiping still does as prescribed (right) or skips (left); logging it without Start credits its time. -->
                      <div class="flex gap-2">
                        {#if active}
                          <button
                            onclick={() => store.pauseExercise()}
                            disabled={store.isPaused}
                            class="btn-icon shrink-0 w-12 h-12 rounded-control bg-surface-elevated/50 hover:bg-surface-elevated text-content border border-border-strong/50 active:scale-[0.98] disabled:opacity-40"
                            aria-label="Pause this exercise (the session runs on)"
                            title="Pause this exercise - the session runs on"
                          >
                            <Icon icon="ic:baseline-pause" class="text-xl" />
                          </button>
                        {:else if !begun}
                          <button
                            onclick={() => swipeSkip(slot)}
                            disabled={lockedByRun(slot)}
                            class="btn shrink-0 py-3 bg-surface-elevated/50 hover:bg-surface-elevated text-content-subtle hover:text-content border border-border-strong/50 active:scale-[0.98]"
                          >
                            Skip
                          </button>
                        {/if}
                        <!-- A circuit's exercise: the circuit card above starts the circuit; here it can only be finished on its own. -->
                        {#if !groupIdOf(slot) && hasRunnableTiming(slotValues(slot))}
                          <!-- The exercise's own timer - a repeater, rest-timed sets or a pacer - the same
                               runner as a circuit's. Opening it starts the exercise; the timer waits for its own Start. -->
                          <button
                            onclick={() => openSolo(slot.id)}
                            class="btn shrink-0 py-3 gap-1.5 bg-surface-elevated/50 hover:bg-surface-elevated text-content hover:text-primary border border-border-strong/50 active:scale-[0.98]"
                            aria-label={circuitGroupId === `${SOLO_PREFIX}${slot.id}` ? 'Resume the timer' : isPacer(slotValues(slot)) ? 'Open the pacer for this exercise' : 'Open the timer for this exercise'}
                          >
                            <Icon icon="ic:baseline-timer" class="text-base" />
                            {circuitGroupId === `${SOLO_PREFIX}${slot.id}` ? 'Resume' : isPacer(slotValues(slot)) ? 'Pacer' : 'Timer'}
                          </button>
                        {/if}
                        {#if active || groupIdOf(slot)}
                          <button
                            onclick={() => openFinish(slot)}
                            disabled={lockedByRun(slot)}
                            class={groupIdOf(slot)
                              ? 'btn flex-1 min-w-0 py-3 bg-surface-elevated/50 hover:bg-surface-elevated text-content hover:text-content border border-border-strong/50 active:scale-[0.98]'
                              : 'btn btn-primary flex-1 min-w-0 py-3 active:scale-[0.98]'}
                          >
                            <Icon icon="ic:baseline-check" class="text-base" />
                            {groupIdOf(slot) ? 'Finish' : 'Finish exercise'}
                          </button>
                        {:else}
                          {#if begun}
                            <button
                              onclick={() => openFinish(slot)}
                              disabled={lockedByRun(slot)}
                              class="btn shrink-0 py-3 gap-1.5 bg-surface-elevated/50 hover:bg-surface-elevated text-content border border-border-strong/50 active:scale-[0.98]"
                            >
                              <Icon icon="ic:baseline-check" class="text-base" /> Finish
                            </button>
                          {/if}
                          <button
                            onclick={() => startSlot(slot.id)}
                            disabled={lockedByRun(slot)}
                            class="btn btn-primary flex-1 min-w-0 py-3 active:scale-[0.98]"
                          >
                            <Icon icon="ic:baseline-play-arrow" class="text-base" />
                            {begun ? 'Resume' : 'Start'}
                          </button>
                        {/if}
                      </div>
                    </div>
                  {/if}
                </div>
              </div>
              {#if status === 'pending'}
                <div class="absolute inset-0 z-0 rounded-card bg-success/80 text-on-primary flex items-center px-5 gap-2 text-label font-bold opacity-0 peer-data-[swipe=right]:opacity-100 transition-opacity">
                  <Icon icon="ic:baseline-check" class="text-xl" /> Done as prescribed
                </div>
                <div class="absolute inset-0 z-0 rounded-card bg-surface-elevated text-content-muted flex items-center justify-end px-5 gap-2 text-label font-bold opacity-0 peer-data-[swipe=left]:opacity-100 transition-opacity">
                  Skip <Icon icon="ic:baseline-skip-next" class="text-xl" />
                </div>
              {/if}
            </div>
            {/if}
          {/each}
          {@render takenAt(sessionItems.length)}
          {#each breaksAt(sessionItems.length) as b (b.planned?.id ?? b.taken?.id)}
            {@render breakRow(b)}
          {/each}
          <!-- Next to each other: an exercise, or a circuit. -->
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button onclick={() => (isAddingExercise = true)} class="min-h-11 py-2.5 rounded-control border border-dashed border-border-strong text-label font-bold text-content-subtle hover:text-primary hover:border-primary/50 transition-colors flex items-center justify-center gap-1.5">
              <Icon icon="ic:baseline-plus" class="text-base" /> Exercise
            </button>
            <button onclick={() => (isAddingSavedCircuit = true)} class="min-h-11 py-2.5 rounded-control border border-dashed border-border-strong text-label font-bold text-content-subtle hover:text-primary hover:border-primary/50 transition-colors flex items-center justify-center gap-1.5">
              <Icon icon="ic:baseline-repeat" class="text-base" /> Circuit
            </button>
          </div>
        {/if}
      </div>
    </div>

    <!-- Footer: one row. Pause and End (and Finish) are the buttons that need a thumb; Edit, Add and the tucked timer sit
         behind the menu at the left, so the bar has one kind of button in one row. While editing, the menu is a Done button. -->
    <footer bind:offsetHeight={footerH} class="relative z-20 shrink-0 border-t border-border bg-surface/90 backdrop-blur-md">
      <div class="max-w-lg short:max-w-none mx-auto w-full px-4 py-2 short:py-1 flex items-center gap-2 short:gap-3">
        {#if isEditingPlan}
          <button
            onclick={() => { isEditingPlan = false; isPickingCircuit = false; pickedSlotIds = []; }}
            class="btn btn-secondary shrink-0 px-4 gap-1.5 bg-primary/15 text-primary"
            title="Done reordering"
          >
            <Icon icon="ic:baseline-check" class="text-xl" />
            Done
          </button>
        {:else}
          <OverflowMenu up icon="ic:baseline-more-horiz" label="Edit, add an exercise, timer" items={toolItems} dot={tuckedTimerRunning} />
        {/if}
        <button
          onclick={() => (store.isPaused ? resumeSession() : store.pause())}
          class="btn flex-1 short:flex-none short:px-5 {store.isPaused ? 'bg-success hover:bg-success-hover text-on-primary' : 'btn-secondary'}"
          aria-label={store.isPaused ? 'Resume session' : 'Take a break'}
          title={store.isPaused ? undefined : 'Take a break - pauses the whole session'}
        >
          <!-- "Break", not "Pause": the card's pause icon stops one exercise; this stops the session and keeps it as a break. -->
          <Icon icon={store.isPaused ? 'ic:baseline-play-arrow' : 'ic:baseline-free-breakfast'} class="text-xl" />
          {store.isPaused ? 'Resume' : 'Break'}
        </button>
        <button
          onclick={() => isExiting = true}
          class="btn flex-1 short:flex-none short:px-5 rounded-full border border-danger/50 bg-danger/5 text-danger hover:bg-danger/10 active:bg-danger/15"
          aria-label="End the session"
        >
          <Icon icon="ic:baseline-stop-circle" class="text-xl" />
          End
        </button>
        {#if store.isComplete}
          <button
            onclick={handleSaveAndFinish}
            class="btn flex-[1.3] short:flex-none short:px-5 bg-success hover:bg-success-hover text-on-primary active:scale-[0.98]"
          >
            Finish
            <Icon icon="ic:baseline-arrow-forward" class="text-base" />
          </button>
        {/if}
      </div>
    </footer>

  </div>
{/if}

{#snippet takenAt(k: number)}
  {@const line = takenLine(k)}
  {#if line}
    <p class="flex items-center gap-1.5 px-2 text-caption text-content-subtle tabular-nums">
      <Icon icon="ic:baseline-pause-circle-outline" class="text-sm shrink-0" /><span class="truncate">{line}</span>
    </p>
  {/if}
{/snippet}

{#snippet breakRow(b: { planned?: PlannedBreak; taken?: import('../../lib/types').SessionBreak })}
  {@const running = !!b.planned && store.openBreak?.plannedId === b.planned.id}
  {@const due = !!b.planned && !b.taken && !running && store.duePlannedBreak?.id === b.planned.id}
  <BreakRow planned={b.planned} taken={b.taken} {running} {due}
    onStart={b.planned && !b.taken && !store.isComplete ? () => startPlanned(b.planned!.id) : undefined}
    onEdit={b.planned && !b.taken && !running ? () => (editingBreak = { ...b.planned }) : undefined} />
{/snippet}

{#if editingBreak}
  <PlannedBreakSheet initial={editingBreak} {itemNames} onSave={saveBreak} onRemove={editingBreak.id ? () => removeBreak(editingBreak!.id!) : undefined} onClose={() => (editingBreak = null)} />
{/if}
{#if askingReason && store.openBreak}
  <BreakReasonSheet minutes={store.breakMs / 60_000} onAnswer={(reason, note) => { askingReason = false; store.resume({ reason, note }); if (pendingStart) { store.startExercise(pendingStart); pendingStart = null; } }} onClose={() => { askingReason = false; pendingStart = null; }} />
{:else if store.askReasonFor && store.isModalOpen}
  {@const b = store.workout?.breaks?.find((x) => x.id === store.askReasonFor)}
  {#if b}<BreakReasonSheet minutes={b.minutes} onAnswer={(reason, note) => store.explainBreak(b.id, reason, note)} onClose={() => store.explainBreak(b.id)} />{/if}
{/if}

{#if session}
  <!-- Outside the modal block on purpose. Mounted for as long as the
       session runs, hidden (not unmounted) while the modal is minimised -
       unmounting here would throw away a running interval mid-protocol,
       and `visible` still keeps it off screen exactly when the session
       modal is, so it never competes with the session bubble. -->
  <TimerWidget
    bind:this={timer}
    currentSlot={current ?? null}
    bottomClass={TIMER_BOTTOM}
    docked
    visible={store.isModalOpen && !circuitRun && !mini}
    onOpenRun={openRun}
  />
{/if}

{#if session && circuitRun}
  <CircuitPill visible={store.isModalOpen && !circuitVisible && !mini} bottomClass={TIMER_BOTTOM} onOpen={() => (circuitVisible = true)} />
  {#key circuitGroupId}
    <CircuitRunner
      sessionKey={session.startedAt}
      group={circuitRun.group}
      slots={circuitRun.slots}
      variant={circuitRun.solo ? circuitRun.solo.kind : 'circuit'}
      autoStart={!circuitRun.solo}
      leadIn={circuitRun.solo ? circuitRun.solo.leadIn : CIRCUIT_LEAD_IN_SECONDS}
      baseValues={circuitRun.baseValues}
      logLabel={circuitRun.solo ? 'Log' : undefined}
      onSavePreset={circuitRun.solo ? (values, leadIn) => (namingPreset = { values: $state.snapshot(values) as ExerciseValues, leadIn }) : undefined}
      visible={store.isModalOpen && circuitVisible}
      onLog={handleCircuitLogged}
      onClose={() => { circuitGroupId = null; circuitVisible = false; }}
      onMinimize={() => (circuitVisible = false)}
    />
  {/key}
{/if}

{#if namingPreset}
  <PresetNameSheet values={namingPreset.values} leadIn={namingPreset.leadIn} suggestion={current ? slotTypeName(current, trainingState.exerciseTypes) : ''} onDone={() => (namingPreset = null)} />
{/if}

{#if loggingSlot?.test && session}
  {@const tslot = loggingSlot}
  <TestSheet
    mode="result"
    slot={tslot}
    workout={{ id: session.workout.id, weekId: session.workout.weekId }}
    onSaved={() => handleTestRecorded(tslot.id)}
    onClose={() => { loggingSlotId = null; seedFor = null; }}
  />
{:else if loggingSlot}
  {#key sheetKey}
    <svelte:boundary onerror={handleSheetError}>
      <ExerciseLogSheet
        slot={loggingSlot}
        seed={intervalSeed}
        lastTime={lastTimeFor(loggingSlot)}
        onSave={handleLogged}
        onCancel={() => { loggingSlotId = null; seedFor = null; }}
        onEditFull={openFullEditor}
      />
    </svelte:boundary>
  {/key}
{/if}

{#if isAddingExercise || editingSlot}
  <div class="fixed inset-0 z-[120] safe-y bg-app-bg overflow-y-auto no-scrollbar">
    <div class="max-w-lg mx-auto w-full px-4 pb-12 space-y-4">
      <div class="sticky top-0 z-10 -mx-4 px-4 py-1 bg-app-bg">
        <button
          onclick={() => { isAddingExercise = false; editingSlotId = null; addToGroupId = null; startingCircuit = false; }}
          class="btn-quiet -ml-2 px-2 text-label text-content-subtle hover:text-content flex items-center gap-2"
        >
          <Icon icon="ic:baseline-arrow-back" class="text-lg" />
          Back to session
        </button>
      </div>
      {#if isAddingExercise && !startingCircuit && !addToGroupId}
        <button onclick={() => (isAddingTest = true)} class="btn-quiet px-1 text-label text-primary hover:underline flex items-center gap-1.5">
          <Icon icon="ic:baseline-flag" class="text-sm" /> Add a benchmark test instead
        </button>
      {/if}
      {#if isAddingExercise}
        <!-- The setting is changed here rather than linked to. This screen
             is a `fixed inset-0` overlay above the session modal, so the
             old "Change" link navigated to Settings *behind* it - the view
             really did change, you just couldn't see it. Bouncing someone
             out to Settings mid-session would be the wrong answer even if
             it had worked; this writes the same preference in place. -->
        {#if startingCircuit}
          <p class="px-1 text-caption text-content-subtle">First exercise of a new circuit, added to do next. Give it a time or some reps; add the others, rounds and rests afterwards.</p>
        {:else}
        <div class="px-1 space-y-2">
          <Segmented
            label="Is it done or still to do"
            variant="setting"
            full
            value={addAsTodo ? 'todo' : 'done'}
            onChange={(v) => (addAsTodo = v === 'todo')}
            options={[{ value: 'done', label: 'Already done' }, { value: 'todo', label: 'Still to do' }]}
          />
          <p class="text-caption text-content-subtle">
            {addAsTodo ? 'Added right after the current exercise, as the target for you to do next. Once done, it counts as:' : 'Logged as done, with what you enter below. This one counts as:'}
          </p>
          <Segmented
            label="What it counts as"
            variant="setting"
            full
            value={trainingState.addedExerciseTarget === 'none' ? 'none' : 'mirror'}
            onChange={(v) => trainingState.setAddedExerciseTarget(v)}
            options={[{ value: 'none', label: 'Extra work' }, { value: 'mirror', label: 'Part of the plan' }]}
          />
          <p class="text-caption text-content-subtle">
            {#if trainingState.addedExerciseTarget === 'none'}
              No target is recorded, so it adds nothing to planned load and adherence still measures the original plan.
            {:else}
              What you did is copied in as the target too, so it counts toward planned load and the session reports full adherence.
            {/if}
          </p>
        </div>
        {/if}
      {/if}
      {#if editingSlot}
        <p class="px-1 text-caption text-content-subtle">Saved as what you did, and counted as done. The plan stays as it was.</p>
      {/if}
      <svelte:boundary onerror={handleEditorError}>
        <!-- A to-do exercise is a target (plan notes); a done one is a log (how it went). Only labels differ for a new one, so no remount. -->
        <ExerciseForm initialSlot={editingSlot} mode={isAddingExercise && addAsTodo ? 'prescribed' : 'logged'} inGroup={!!editingSlot?.groupId || (isAddingExercise && (!!addToGroupId || startingCircuit))} onSave={handleFormSave} />
      </svelte:boundary>
    </div>
  </div>
{/if}

{#if isAddingTest}
  <TestSheet mode="plan" onSave={handleTestPlanned} onClose={() => (isAddingTest = false)} />
{/if}

{#if isAddingSavedCircuit}
  <CircuitPickerSheet
    onClose={() => (isAddingSavedCircuit = false)}
    onNew={(name) => { isAddingSavedCircuit = false; building = { from: null, name }; }}
    onPick={(c) => { isAddingSavedCircuit = false; building = { from: c, name: '' }; }}
  >
    {#snippet extra()}
      {#if exercises.length > 0}
        <button onclick={() => { isAddingSavedCircuit = false; isPickingCircuit = true; }} class="w-full p-3 rounded-card border border-border bg-surface/60 hover:border-border-strong text-left">
          <p class="text-body font-bold text-content">From exercises already here</p>
          <p class="text-caption text-content-subtle">Pick some of this session's exercises to do in rounds.</p>
        </button>
      {/if}
    {/snippet}
  </CircuitPickerSheet>
{/if}

{#if building}
  <CircuitBuilder initial={building.from} startName={building.name} onAdd={addBuilt} onClose={() => (building = null)} />
{/if}

{#if showNotes && session}
  <SessionNotesSheet onClose={() => showNotes = false} />
{/if}

{#if showPace && session && store.isModalOpen}
  <SessionPaceSheet onClose={() => (showPace = false)} />
{/if}

{#if isExiting && session}
  <SessionExitModal
    {progress}
    elapsedLabel={formatMinutes(elapsed)}
    circuit={circuitGroupId && circuitHud.active ? { name: circuitHud.name || 'the circuit', sets: circuitHud.sets } : null}
    onSave={handleSaveAndFinish}
    onDiscard={handleDiscard}
    onCancel={() => isExiting = false}
  />
{/if}

{#if skipAsk}
  <ChoiceSheet
    title="Skip {slotTypeName(skipAsk.slot, trainingState.exerciseTypes)}?"
    message="It is part of {skipAsk.circuit}."
    choices={[
      { id: 'one', label: 'Just ' + slotTypeName(skipAsk.slot, trainingState.exerciseTypes), description: 'The circuit goes on without it: ' + skipAsk.others.map((o) => slotTypeName(o, trainingState.exerciseTypes)).join(', ') + ', with the rounds and rests as set.', icon: 'ic:baseline-skip-next' },
      { id: 'all', label: 'The whole circuit', description: 'All of its exercises are skipped - nothing left to run or rest for.', icon: 'ic:baseline-repeat', tone: 'neutral' },
    ]}
    onChoose={answerSkip}
    onCancel={() => (skipAsk = null)}
  />
{/if}

{#if switchingTo}
  <ChoiceSheet
    title="{circuitHud.name || 'A timer'} is still running"
    message="Only one circuit or timer can run at a time."
    choices={[
      { id: 'back', label: 'Back to ' + (circuitHud.name || 'it'), description: 'Carry on where it is.', icon: 'ic:baseline-play-arrow' },
      { id: 'drop', label: 'Drop it and start this one', description: circuitHud.sets > 0 ? `The ${circuitHud.sets} ${circuitHud.sets === 1 ? 'set' : 'sets'} it recorded are not logged.` : 'Nothing it recorded is logged.', icon: 'ic:baseline-delete-outline', tone: 'danger' },
    ]}
    onChoose={(id) => { const to = switchingTo; switchingTo = null; if (id === 'drop' && to) replaceRun(to); else circuitVisible = true; }}
    onCancel={() => (switchingTo = null)}
  />
{/if}

<style>
  /* fitLine levels for the header's time line: 1 drops the difference to the plan, 2 the break, 3 the words. */
  :global(.fit-stats:is([data-fit='1'], [data-fit='2'], [data-fit='3']) .fit-delta),
  :global(.fit-stats:is([data-fit='2'], [data-fit='3']) .fit-break),
  :global(.fit-stats[data-fit='3'] .fit-word) {
    display: none;
  }
</style>
