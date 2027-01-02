<script lang="ts">
  import { onMount } from 'svelte';
  import { trainingState } from '../../lib/state.svelte';
  import { type Workout, type PainTrend } from '../../lib/types';
import { sessionLoad, retimedLoad, cr10Label } from '../../lib/analytics/load';
  import { generateId, showConfirm } from '../../lib/utils';
  import { emptySessionWarning } from '../../lib/session/emptySession';
  import RangeSlider from './RangeSlider.svelte';
  import PainCheckInButtons from '../health/PainCheckInButtons.svelte';
  import { openPainReport } from '../../lib/pain/painUi.svelte';
  import { inSentence } from '../../lib/pain/issues';
  import { localIsoDate } from '../../lib/dateUtils';
  import Icon from '@iconify/svelte';
  import { haptic } from '../../lib/native/haptics';
  import { formatMinutes } from '../../lib/format';
  import { durationSource, durationNote, durationReset } from '../../lib/session/durationSource';
  import Dialog from '../ui/Dialog.svelte';
  import { FATIGUE_AXIS_COLORS } from '../../lib/constants';

  // --- Props ---
  let { 
    duration = 0,
    initialData = null,
    onConfirm
  } = $props<{ 
    duration: number,
    initialData?: Partial<Workout> | null,
    onConfirm: (data: Partial<Workout>) => void
  }>();

  // --- State ---
  let fingers = $state(5);
  let arms = $state(5);
  let core = $state(5);
  let systemic = $state(5);
  /** "How hard was the session, overall?" (CR-10) - unset until picked: a default would be a rating nobody gave. */
  let sessionRpe = $state<number | undefined>(undefined);
  /** Tried to save without it: the question says so. */
  let rpeMissing = $state(false);
  let notes = $state('');
  /** "How it went" - separate from the session's name and from its plan note; AI Sharing treats it on its own. */
  let logNotes = $state('');

  /**
   * Where - asked only when the session has no place yet (most logged sessions had none): one tap on a saved place,
   * the ones used most recently first. Not guessed from the weekday or the last session: a wrong place would be
   * worse than none. Changing a place that's set stays in the session editor.
   */
  let location = $state<string | undefined>(undefined);
  const askPlace = $derived(!initialData?.location && trainingState.places.length > 0);
  const placeChoices = $derived.by(() => {
    if (!askPlace) return [];
    const lastUsed = new Map<string, string>();
    for (const w of trainingState.workouts) {
      if (w.status !== 'completed' || !w.location || !w.date) continue;
      if ((lastUsed.get(w.location) ?? '') < w.date) lastUsed.set(w.location, w.date);
    }
    return trainingState.places.map((p) => p.name).sort((a, b) => (lastUsed.get(b) ?? '').localeCompare(lastUsed.get(a) ?? ''));
  });

  // --- Pain check-ins: right after a session is when the user
  // know how the open issues took it. Answers are collected here and saved
  // with the session; they never affect loadFactor/fatigue. A new issue
  // opens the full report (mounted in App).
  let painAnswers = $state<Record<string, PainTrend>>({});
  const openIssues = $derived(trainingState.painCheckIns.session ? trainingState.painIssues.filter((i) => !i.endDate) : []);

  /**
   * The session's length, editable here before it is committed.
   *
   * Seeded from `duration` (a live session's measured running time, or the
   * estimate for a session logged by hand) and written back as
   * `actualDuration`. Editable because a measured time can be wrong in the
   * one way that matters - a session left running while the user drove home -
   * and this number feeds `loadFactor`, so a bad one distorts every load
   * chart downstream rather than just reading oddly in History.
   */
  let durationMinutes = $state(0);
  /** No session lasts longer than this; a forgotten running clock should not skew every load chart. */
  const MAX_SESSION_MINUTES = 12 * 60;
  const tooLong = $derived(durationMinutes > MAX_SESSION_MINUTES);
  /** What the clock (or the saved time, or the estimate) said, kept to show when the number has been corrected. */
  let measuredMinutes = $state(0);
  /** Where that first number came from: "on the clock" is said only when a live session's clock ran. */
  const timeSource = $derived(initialData ? durationSource(initialData) : 'estimate');

  $effect(() => {
    if (trainingState.showFatigue) {
      durationMinutes = Math.max(0, Math.round(duration));
      measuredMinutes = Math.max(0, Math.round(duration));
    }
  });

  $effect(() => {
    if (trainingState.showFatigue && initialData) {
      fingers = initialData.fingers ?? 5;
      arms = initialData.arms ?? 5;
      core = initialData.core ?? 5;
      systemic = initialData.systemic ?? 5;
      sessionRpe = typeof initialData.sessionRpe === 'number' ? initialData.sessionRpe : undefined;
      rpeMissing = false;

      const genericNames = ['New Session', 'New Default Workout'];
      logNotes = initialData.logNotes ?? '';
      location = undefined;
      notes = genericNames.includes(initialData.notes || '') ? '' : (initialData.notes ?? '');
    }
  });

  /**
   * Rated before session RPE existed (it has a load and no `sessionRpe`): its load stays on the old formula unless an
   * overall rating is given now (Nathan's choice, 2027-01-02: past loads keep their numbers).
   */
  const legacyRated = $derived(!!initialData && (initialData.loadFactor ?? 0) > 0 && typeof initialData.sessionRpe !== 'number');
  /** Session RPE x training minutes (`sessionLoad`, Foster et al. 2001); the area ratings feed fatigue and readiness, not this. */
  const loadFactor = $derived(
    sessionRpe !== undefined
      ? sessionLoad(durationMinutes, sessionRpe)
      : legacyRated && initialData
        ? retimedLoad({ loadFactor: initialData.loadFactor ?? 0, fingers, core, systemic }, durationMinutes)
        : 0,
  );
  const RPE_ROWS = [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9, 10]];
  let rpeBox = $state<HTMLElement>();

  async function handleSave() {
    if (sessionRpe === undefined && !legacyRated) {
      rpeMissing = true;
      rpeBox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      haptic('warning');
      return;
    }
    // Nothing logged: ask first (a rating on its own is fine when the session was already saved that way).
    const saved = initialData?.id ? trainingState.getWorkoutById(initialData.id) : undefined;
    const warning = initialData?.exercises ? emptySessionWarning({ status: 'completed', exercises: initialData.exercises }, saved?.status === 'completed') : null;
    if (warning && !(await showConfirm(warning.title, warning.text, { ok: warning.ok, cancel: 'Go back' }))) return;
    // On the session's own day - a session logged late checks in for then.
    const day = (initialData?.date || localIsoDate()).slice(0, 10);
    for (const [issueId, trend] of Object.entries(painAnswers)) {
      await trainingState.checkInPain(issueId, trend, {}, day);
    }
    haptic('success');
    onConfirm({
      fingers,
      arms,
      core,
      systemic,
      ...(sessionRpe !== undefined ? { sessionRpe } : {}),
      ...(askPlace && location ? { location } : {}),
      notes,
      logNotes: logNotes.trim() || undefined,
      loadFactor,
      // Zero means "no meaningful length recorded" - left unset so
      // `sessionDuration` falls back to summing the logged exercises
      // rather than reporting a zero-minute session.
      actualDuration: durationMinutes > 0 ? Math.min(durationMinutes, MAX_SESSION_MINUTES) : undefined,
    });
  }

  // Back (phone key or browser) does what this overlay's own close does - see lib/navigation/backStack.
</script>

{#if trainingState.showFatigue}
  <Dialog onClose={() => trainingState.closeFatigueModal()} class="pb-safe bg-scrim flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-md transition-all duration-300">
    <!-- Scrolls within the screen: the pain questions made it taller than a phone. -->
    <div class="bg-surface w-full max-w-lg max-h-[92vh] max-h-[92dvh] short:max-h-full overflow-y-auto no-scrollbar rounded-t-2xl sm:rounded-card border-t sm:border border-border p-5 short:p-3 shadow-card animate-in slide-in-from-bottom-full duration-300">
      <div class="w-10 h-1 bg-surface-elevated rounded-full mx-auto mb-6 sm:hidden short:hidden"></div>
      
      <div class="flex items-center justify-between mb-6 short:mb-2 px-1">
        <div class="min-w-0 flex-1">
          <h3 class="text-title text-content">How was it?</h3>
          <p class="text-content-subtle text-caption mt-0.5">How hard it was, and what it took out of you</p>
        </div>
        <div class="bg-primary-hover/10 p-2.5 rounded-control flex-shrink-0 ml-4">
          <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        </div>
      </div>

      <div class="space-y-4">
        <div class="space-y-2">
          <label for="session-duration" class="flex justify-between items-baseline text-label text-content-subtle ml-1">
            <span>Training time <span class="text-content-subtle font-normal">· breaks don't count</span></span>
            {#if measuredMinutes > 0 && durationMinutes !== measuredMinutes}
              <button
                type="button"
                onclick={() => durationMinutes = measuredMinutes}
                class="btn-quiet tap text-caption text-content-subtle hover:text-primary tabular-nums min-h-0 px-1"
              >
                {durationReset(timeSource, measuredMinutes)}
              </button>
            {:else if measuredMinutes > 0}
              <span class="text-caption text-content-subtle tabular-nums">{durationNote(timeSource, measuredMinutes)}</span>
            {/if}
          </label>
          <div class="flex items-center gap-2">
            <input
              id="session-duration"
              type="number"
              min="0"
              max={MAX_SESSION_MINUTES}
              step="5"
              inputmode="numeric"
              aria-invalid={tooLong}
              bind:value={durationMinutes}
              class="field flex-1 min-w-0 tabular-nums"
            />
            <span class="text-label text-content-subtle shrink-0">min</span>
          </div>
          {#if tooLong}
            <p class="text-caption text-warning ml-1" role="alert">Sessions are saved as 12 h at most. Was the clock left running?</p>
          {/if}
        </div>

        <div bind:this={rpeBox} class="space-y-2" role="group" aria-labelledby="rpe-label">
          <p id="rpe-label" class="flex justify-between items-baseline gap-2 text-label text-content-subtle ml-1">
            <span>How hard was the session, overall?</span>
            <span class="text-caption tabular-nums shrink-0 {sessionRpe !== undefined ? 'text-primary' : 'text-content-subtle'}">{sessionRpe !== undefined ? `${sessionRpe} · ${cr10Label(sessionRpe)}` : '0-10'}</span>
          </p>
          {#each RPE_ROWS as row}
            <div class="grid grid-cols-6 gap-1.5">
              {#each row as v}
                <button
                  type="button"
                  onclick={() => { sessionRpe = sessionRpe === v ? undefined : v; rpeMissing = false; haptic('tap'); }}
                  aria-pressed={sessionRpe === v}
                  aria-label="{v}, {cr10Label(v)}"
                  class="tap min-h-10 rounded-control text-label tabular-nums transition-colors {sessionRpe === v ? 'bg-primary text-on-primary' : 'bg-surface-elevated text-content-muted hover:text-content'}"
                >{v}</button>
              {/each}
            </div>
          {/each}
          {#if rpeMissing}
            <p class="text-caption text-warning ml-1" role="alert">Pick one: it is what the session's load is worked out from.</p>
          {:else if legacyRated && sessionRpe === undefined}
            <p class="text-caption text-content-subtle ml-1">Rated before this question existed: its load stays as it was unless you pick one.</p>
          {:else}
            <p class="text-caption text-content-subtle ml-1">The whole session, as it feels now: 3 moderate, 5 hard, 7 very hard, 10 maximal.</p>
          {/if}
        </div>

        <p class="text-label text-content-subtle ml-1 pt-1">What it added, per area <span class="font-normal">(1 = barely anything)</span></p>

        <div class="space-y-3">
          <label for="fingers-range" class="flex justify-between text-label text-content-subtle ml-1">
            <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full" style="background: {FATIGUE_AXIS_COLORS.fingers}" aria-hidden="true"></span>Fingers</span>
            <span class="text-primary font-mono text-caption tabular-nums">{fingers}/10</span>
          </label>
          <RangeSlider id="fingers-range" bind:value={fingers} />
        </div>

        <div class="space-y-3">
          <label for="arms-range" class="flex justify-between text-label text-content-subtle ml-1">
            <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full" style="background: {FATIGUE_AXIS_COLORS.arms}" aria-hidden="true"></span>Arms</span>
            <span class="text-primary font-mono text-caption tabular-nums">{arms}/10</span>
          </label>
          <RangeSlider id="arms-range" bind:value={arms} />
        </div>

        <div class="space-y-3">
          <label for="core-range" class="flex justify-between text-label text-content-subtle ml-1">
            <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full" style="background: {FATIGUE_AXIS_COLORS.core}" aria-hidden="true"></span>Core</span>
            <span class="text-primary font-mono text-caption tabular-nums">{core}/10</span>
          </label>
          <RangeSlider id="core-range" bind:value={core} />
        </div>

        <div class="space-y-3">
          <label for="systemic-range" class="flex justify-between text-label text-content-subtle ml-1">
            <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full" style="background: {FATIGUE_AXIS_COLORS.systemic}" aria-hidden="true"></span>Whole body</span>
            <span class="text-primary font-mono text-caption tabular-nums">{systemic}/10</span>
          </label>
          <RangeSlider id="systemic-range" bind:value={systemic} />
        </div>

        <div class="space-y-2">
          <label for="fatigue-log-notes" class="text-label text-content-subtle ml-1">How it went</label>
          <textarea id="fatigue-log-notes" bind:value={logNotes} placeholder="What worked, what didn't, how it felt…" class="field" rows="2"></textarea>
        </div>

        {#if askPlace}
          <div class="space-y-2">
            <p id="fatigue-place" class="text-label text-content-subtle ml-1">Where <span class="text-caption">· optional</span></p>
            <div class="flex flex-wrap gap-1.5" role="group" aria-labelledby="fatigue-place">
              {#each placeChoices as name (name)}
                <button
                  type="button"
                  aria-pressed={location === name}
                  onclick={() => (location = location === name ? undefined : name)}
                  class="px-3 min-h-11 rounded-control text-label border transition-colors {location === name ? 'bg-primary border-primary text-on-primary' : 'bg-surface-elevated/50 border-border-strong text-content-subtle hover:text-content'}"
                >{name}</button>
              {/each}
            </div>
          </div>
        {/if}

        <div class="space-y-2">
          <!-- `notes` is the session's name (see Workout.notes), which is what this field has always edited. -->
          <label for="fatigue-notes" class="text-label text-content-subtle ml-1">Name</label>
          <input id="fatigue-notes" type="text" bind:value={notes} placeholder="Name" class="field" />
        </div>

        <div class="border-t border-border pt-4 space-y-3">
          {#each openIssues as issue (issue.id)}
            <div class="space-y-1.5">
              <p class="text-label text-content-subtle ml-1">How did your <span class="text-content">{inSentence(issue.bodyPart)}</span> take it?</p>
              <PainCheckInButtons chosen={painAnswers[issue.id] ?? null} onPick={(trend) => painAnswers = painAnswers[issue.id] === trend ? Object.fromEntries(Object.entries(painAnswers).filter(([k]) => k !== issue.id)) : { ...painAnswers, [issue.id]: trend }} />
            </div>
          {/each}
          <button type="button" onclick={openPainReport} class="btn-quiet w-full justify-between text-left">
            <span class="text-label text-content-subtle ml-1">Something new hurts?</span>
            <span class="text-caption font-bold text-primary flex items-center gap-1"><Icon icon="ic:baseline-healing" class="text-base" /> Log pain</span>
          </button>
        </div>
      </div>

      <div class="mt-6 p-5 bg-primary-hover/5 rounded-card flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <div class="bg-primary-hover w-1.5 h-1.5 rounded-full animate-pulse"></div>
          <span class="text-label text-content-muted">Load</span>
          {#if sessionRpe !== undefined && durationMinutes > 0}
            <span class="text-caption text-content-subtle tabular-nums">{sessionRpe} × {formatMinutes(durationMinutes)}</span>
          {/if}
        </div>
        <span class="text-metric text-content tabular-nums">{sessionRpe === undefined && !legacyRated ? '–' : Math.round(loadFactor)}</span>
      </div>

      <div class="grid grid-cols-1 gap-3 mt-6">
        <button
          onclick={handleSave}
          class="btn btn-primary w-full min-h-12"
        >
          Save
        </button>
        <button 
          onclick={() => trainingState.closeFatigueModal()}
          class="btn btn-secondary w-full"
        >
          {trainingState.isSessionActive ? 'Back to Session' : 'Cancel'}
        </button>
      </div>
    </div>
  </Dialog>
{/if}

