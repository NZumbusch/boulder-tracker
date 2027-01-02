<script lang="ts">
  /**
   * Export the plan as a PDF: pick a week range and what to include; the
   * document is laid out by `lib/export/planPdf.ts` (pdfmake - real text,
   * no screenshots) and saved or shared like every other export.
   */
  import { formatClockText } from '../../lib/timeFormat';
  import { saveFile } from '../../lib/share/saveFile';
  import Sheet from '../ui/Sheet.svelte';
  import WeekPicker from '../common/WeekPicker.svelte';
  import Toggle from '../ui/Toggle.svelte';
  import { trainingState } from '../../lib/state.svelte';
  import { getWeekId, getWeekIdRange, localIsoDate, weekMondayIso, weekSundayIso, addDaysIso } from '../../lib/dateUtils';
  import { showAlert } from '../../lib/utils';
  import { slotTypeName, planNote, logNote } from '../../lib/exerciseSlot';
  import { getDominantBlockForWeek } from '../../lib/planning/trainingBlocks';
  import { sortWorkoutsBySchedule } from '../../lib/planning/sortWorkouts';
  import { summarizeSession } from '../../lib/planning/sessionSummary';
  import { planShare } from '../../lib/metrics';
  import { detailPairs } from '../../lib/session/slotDetails';
  import { groupSummary } from '../../lib/exercise/groups';
  import { buildPlanPdf, type PlanPdfWeek, type PlanPdfExercise } from '../../lib/export/planPdf';
  import { breaksAtPosition, breakInWords } from '../../lib/session/breaks';
  import type { DayOfWeek, Workout } from '../../lib/types';
  import Icon from '@iconify/svelte';
  import { formatDay, formatDayRange, formatMinutes, formatWeek, formatWeekRange } from '../../lib/format';

  let { onClose }: { onClose: () => void } = $props();

  let startWeek = $state(trainingState.currentWeekId);
  let endWeek = $state(trainingState.currentWeekId);
  let includeExercises = $state(true);
  let includeNotes = $state(true);
  let isGenerating = $state(false);

  const weekOptions = $derived.by(() => {
    const opts = [];
    for (let i = -24; i <= 24; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i * 7);
      const id = getWeekId(d);
      const phase = trainingState.phaseWeek(id);
      opts.push({ id, label: formatWeekRange(id, { year: true }), detail: [formatWeek(id, 'short'), phase && `${phase.name} wk ${phase.week}/${phase.of}`, i === 0 && 'this week'].filter(Boolean).join(' · ') });
    }
    return opts;
  });
  const weekIds = $derived(getWeekIdRange(startWeek, endWeek));

  const DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  /**
   * What an exercise asks for, as briefly as reads clearly: "75 min ·
   * Slab, Coordination · 6A–6C+ · 4 sets · 6 reps · Rest 180 s". A value
   * that explains itself (a unit, a grade, a style) goes without its label;
   * a bare number gets it after ("4 sets"); timings keep it in front.
   */
  function exerciseDetail(pairs: { label: string; value: string }[]): string | undefined {
    const parts = pairs.map(({ label, value }) => {
      if (/time|rest/i.test(label)) return `${label} ${value}`;
      if (/^-?\d+(\.\d+)?$/.test(value)) return `${value} ${label.toLowerCase()}`;
      return value;
    });
    return parts.join(' · ') || undefined;
  }

  /** A printout is kept, so its dates always carry the year: "Sep 21 – Sep 27, 2026". */
  const weekDates = (weekId: string) => formatWeekRange(weekId, { year: true }) || weekId;

  function dayLabel(w: Workout): string | undefined {
    const monday = weekMondayIso(w.weekId);
    if (!w.dayOfWeek || !monday) return undefined;
    return formatDay(addDaysIso(monday, DAYS.indexOf(w.dayOfWeek)), { weekday: 'short', year: false });
  }

  /** A session's rows in order: the warm-up, then its exercises with the breaks in their places, as the app shows them. */
  function rowsOf(w: Workout, done: boolean): PlanPdfExercise[] {
    const rows: PlanPdfExercise[] = [];
    const warm = w.warmup;
    if (warm && (warm.minutes || warm.notes?.trim())) {
      rows.push({ aside: true, name: warm.minutes ? `Warm-up · ${formatMinutes(warm.minutes)}` : 'Warm-up', ...(warm.notes?.trim() ? { notes: warm.notes.trim() } : {}) });
    }
    const breaksAt = (at: number) => {
      for (const b of breaksAtPosition(w, at)) {
        const { title, detail } = breakInWords(b, done);
        rows.push({ aside: true, name: title, ...(detail ? { detail } : {}) });
      }
    };
    let at = 0;
    w.exercises.forEach((slot, i) => {
      const values = done ? slot.logged ?? slot.prescribed : slot.prescribed;
      const group = slot.groupId ? w.groups?.find((g) => g.id === slot.groupId) : undefined;
      const first = !!group && w.exercises[i - 1]?.groupId !== slot.groupId;
      // A circuit is one item: its breaks go before its first member.
      if (!group || first) breaksAt(at++);
      rows.push({
        ...(group ? { member: true } : {}),
        ...(group && first ? { circuit: [group.name || 'Circuit', groupSummary(group)].join(' · ') } : {}),
        name: slotTypeName(slot, trainingState.exerciseTypes),
        detail: exerciseDetail(detailPairs(slot, values)),
        notes: (done ? [planNote(slot), logNote(slot) && `How it went: ${logNote(slot)}`].filter(Boolean).join('\n') : values?.notes?.trim()) || undefined,
      });
    });
    breaksAt(at);
    return rows;
  }

  function buildWeek(weekId: string): PlanPdfWeek {
    const workouts = sortWorkoutsBySchedule(trainingState.getWorkoutsForWeek(weekId));
    const block = getDominantBlockForWeek(trainingState.trainingBlocks, weekId);
    const phase = block ? trainingState.phaseDefs.find((p) => p.id === block.phaseId) : undefined;
    let plannedLoad = 0;
    const sessions = workouts.map((w) => {
      const summary = summarizeSession(w, trainingState.exerciseTypes, trainingState.learnedDurations);
      plannedLoad += summary.plannedLoad;
      const done = w.status === 'completed';
      return {
        day: dayLabel(w),
        name: w.notes || 'Session',
        meta: [summary.startTime ? formatClockText(summary.startTime, trainingState.clock12) : undefined, `${summary.estimated ? '~' : ''}${formatMinutes(summary.minutes)}`, !done && summary.plannedLoad > 0 ? `load ${summary.plannedLoad}` : undefined].filter(Boolean).join(' · '),
        // A done session's load is its rating ("Done · load 630"), not the plan's (D2).
        ...(done ? { done: { load: w.loadFactor } } : {}),
        description: w.description,
        exercises: rowsOf(w, done),
      };
    });
    return {
      title: formatWeek(weekId),
      dates: weekDates(weekId),
      ...(phase ? { phase: { name: phase.name, color: phase.color } } : {}),
      note: trainingState.getWeekNote(weekId) || undefined,
      sessions,
      plannedLoad,
      progress: planShare(workouts, trainingState.metricsContext),
    };
  }

  async function handleExport() {
    if (weekIds.length === 0) {
      await showAlert('Check the weeks', 'The start week has to be before the end week.');
      return;
    }
    isGenerating = true;
    try {
      const first = weekMondayIso(weekIds[0]);
      const last = weekSundayIso(weekIds[weekIds.length - 1]);
      const range = first && last ? formatDayRange(first, last, { year: true }) : `${weekIds[0]} – ${weekIds[weekIds.length - 1]}`;
      const doc = buildPlanPdf({
        range,
        generatedOn: formatDay(localIsoDate(), { year: true }),
        weeks: weekIds.map(buildWeek),
        options: { exercises: includeExercises, notes: includeNotes },
      });
      // Loaded on export only.
      const { renderPdf } = await import('../../lib/export/planPdfRender');
      const pdf = await renderPdf(doc);
      const fileName = `training-plan-${startWeek}${weekIds.length > 1 ? `-to-${endWeek}` : ''}.pdf`;
      const outcome = await saveFile({ content: pdf, fileName, mimeType: 'application/pdf', title: 'Training plan (PDF)' });
      if (outcome === 'failed') throw new Error('The PDF could not be saved.');
      onClose();
    } catch (err) {
      console.error(err);
      await showAlert('Export failed', `The PDF couldn't be made: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      isGenerating = false;
    }
  }

</script>

<Sheet title="Training plan as PDF" subtitle="A clean, printable overview ({weekIds.length || 0} week{weekIds.length === 1 ? '' : 's'})" icon="ic:baseline-picture-as-pdf" {onClose}>
  <div class="grid grid-cols-1 gap-3">
    <div class="space-y-1">
      <span class="text-label text-content-subtle" aria-hidden="true">From</span>
      <WeekPicker value={startWeek} options={weekOptions} label="From" onChange={(id) => (startWeek = id)} />
    </div>
    <div class="space-y-1">
      <span class="text-label text-content-subtle" aria-hidden="true">To</span>
      <WeekPicker value={endWeek} options={weekOptions} label="To" onChange={(id) => (endWeek = id)} />
    </div>
  </div>
  {#if weekIds.length === 0}<p class="text-caption text-status-caution" role="alert">"From" has to be before "To".</p>{/if}

  <div class="divide-y divide-border">
    <Toggle checked={includeExercises} onChange={(v) => (includeExercises = v)} label="Exercises" hint="Each session's exercises with sets, reps, weights" />
    <Toggle checked={includeNotes} onChange={(v) => (includeNotes = v)} label="Notes" hint="Week, session and exercise notes" />
  </div>

  {#snippet footer()}
    <button onclick={handleExport} disabled={isGenerating || weekIds.length === 0} class="btn btn-primary flex-1 gap-2">
      {#if isGenerating}
        <span class="w-4 h-4 border-2 border-on-primary border-t-transparent rounded-full animate-spin"></span> Making the PDF…
      {:else}
        <Icon icon="ic:baseline-download" class="text-lg" /> Create PDF
      {/if}
    </button>
    <button onclick={onClose} class="btn btn-secondary">Cancel</button>
  {/snippet}
</Sheet>
