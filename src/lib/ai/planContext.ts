/**
 * The current plan, as the AI needs to see it to edit it - and no more.
 *
 * Every phase's typical week is included in full: phase edits change it
 * and every week following the phase inherits it. For the target weeks, a
 * week that still follows its phase is one line ("phase X, no changes");
 * only a week with its own stored sessions is spelled out. Sessions use the
 * exact shape the change-set contract takes (name, dayOfWeek, notes,
 * exercises[{exerciseTypeName, values}]) so the AI can copy what it sees
 * into an edit. One compact JSON object per line keeps the prompt short.
 */
import { sessionWeek } from "../planning/sessionDay";
import { workoutDay } from "../planning/weekStatus";
import type { BenchmarkTypeDef, ValueDef, Circuit, DayOfWeek, ExerciseGroup, ExerciseSlot, ExerciseTypeDef, PhaseDef, PlanAlternative, TrainingBlock, WeekNote, DismissedSession, Workout, WorkoutTemplate, PlannedBreak } from "../types";
import { plannedBreaksOf } from "../session/breaks";
import { allOccurrenceKeys, describeChanges, occurrenceFirstDay, weekAndDayOf } from "../planning/planB";
import { getDominantBlockForWeek, blockFirstWeekId, blockLastWeekId } from "../planning/trainingBlocks";
import { sortWorkoutsBySchedule } from "../planning/sortWorkouts";
import { weekNoteText } from "../planning/notes";
import { incrementWeekId, weekDatesText, weekMondayIso, weekSundayIso } from "../dateUtils";

function incrementWeeks(weekId: string, n: number): string {
  let id = weekId;
  for (let i = 0; i < n; i++) id = incrementWeekId(id);
  return id;
}
import { slotValues } from "../exerciseSlot";
import { workoutItems } from "../exercise/groups";
import { resolveFields } from "../benchmarks/model";
import { projectWeekWorkouts } from "../planning/weekProjection";

export interface PlanContextInput {
  exerciseTypes: ExerciseTypeDef[];
  phaseDefs: PhaseDef[];
  templates: Record<string, WorkoutTemplate[]>;
  trainingBlocks: TrainingBlock[];
  workouts: Workout[];
  /** Sessions deleted from what their phase gives a week. */
  dismissedSessions: DismissedSession[];
  weekNotes: WeekNote[];
  /** Existing Plan Bs - the ones touching the target weeks are listed. */
  planAlternatives?: PlanAlternative[];
  targetWeekIds: string[];
  /** Days the athlete marked as uncertain in every target week - the AI is asked to give them a Plan B. */
  uncertainDays?: DayOfWeek[];
  /** The saved-circuit library, listed so sessions can use a circuit by name. */
  circuits?: Circuit[];
  /** Shorter: phases the target weeks don't use are listed by their session names only. */
  compact?: boolean;
  /** The tests, so a planned test slot reads as { "test": ..., "conditions": { "Edge depth": 20 } }. */
  benchmarkTypes?: BenchmarkTypeDef[];
  valueDefs?: ValueDef[];
}

type Session = {
  name?: string;
  dayOfWeek?: string;
  startTime?: string;
  place?: string;
  plannedDuration?: number;
  notes?: string;
  exercises: (Exercise | { circuit: Record<string, unknown>; exercises: Exercise[] })[];
  /** Planned breaks, in the change-set shape: after how many entries of "exercises". */
  breaks?: { after: number; minutes: number; kind: string; note?: string }[];
  warmup?: { minutes?: number; notes?: string };
  changeover?: number;
};

/** A session's planned breaks as the change set writes them. */
function breaksOf(w: { exercises: ExerciseSlot[]; groups?: ExerciseGroup[]; plannedBreaks?: PlannedBreak[] }): Session["breaks"] {
  const list = plannedBreaksOf(w);
  return list.length ? list.map((b) => compact({ after: b.at, minutes: b.minutes, kind: b.kind, note: b.note }) as NonNullable<Session["breaks"]>[number]) : undefined;
}
type Exercise = { exerciseTypeName?: string; test?: string; conditions?: Record<string, unknown>; values?: Record<string, unknown> };

/** What a test slot's conditions mean, by the names the test's fields have. */
interface TestLookup { types: BenchmarkTypeDef[]; defs: ValueDef[] }

/** Drops undefined/empty fields so the line stays short. */
function compact<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0))) as T;
}

function exerciseOf(s: ExerciseSlot, types: ExerciseTypeDef[], tests: TestLookup, noNotes = false): Exercise {
  if (s.test) {
    const type = tests.types.find((t) => t.id === s.test!.typeId);
    const fields = type ? resolveFields(type, tests.defs) : [];
    const conditions = Object.fromEntries(
      Object.entries(s.test.conditions ?? {}).map(([id, v]) => [fields.find((f) => f.valueId === id)?.label ?? id, v]),
    );
    const notes = (s.prescribed?.notes ?? "").trim();
    return compact({ test: s.test.name, conditions: Object.keys(conditions).length ? conditions : undefined, values: notes ? { notes } : undefined }) as Exercise;
  }
  const values = compact({ ...(s.prescribed ?? slotValues(s)) } as Record<string, unknown>);
  if (noNotes) delete values.notes;
  return compact({ exerciseTypeName: types.find((t) => t.id === s.typeId)?.name ?? "Unknown", values: Object.keys(values).length ? values : undefined }) as Exercise;
}

/** A session's exercises in the change-set shape - a circuit spelled out the way an edit would give it. */
function exercisesOf(w: { exercises: ExerciseSlot[]; groups?: ExerciseGroup[] }, types: ExerciseTypeDef[], tests: TestLookup, noNotes = false): Session["exercises"] {
  return workoutItems(w).map((item) =>
    item.kind === "slot"
      ? exerciseOf(item.slot, types, tests, noNotes)
      : {
          circuit: compact({ name: item.group.name, rounds: item.group.rounds, transition: item.group.transition, roundRest: item.group.roundRest }),
          exercises: item.members.map((m) => exerciseOf(m.slot, types, tests, noNotes)),
        },
  );
}

function templateSession(t: WorkoutTemplate, types: ExerciseTypeDef[], tests: TestLookup, noNotes = false): Session {
  return compact({ name: t.name, dayOfWeek: t.dayOfWeek, startTime: t.startTime, place: t.location, plannedDuration: t.plannedDuration, notes: t.description, warmup: t.warmup, changeover: t.changeover, exercises: exercisesOf({ exercises: t.exercises ?? [], groups: t.groups }, types, tests, noNotes), breaks: breaksOf({ exercises: t.exercises ?? [], groups: t.groups, plannedBreaks: t.plannedBreaks }) }) as Session;
}

function workoutSession(w: Workout, types: ExerciseTypeDef[], tests: TestLookup): Session {
  return compact({ name: w.notes, dayOfWeek: w.dayOfWeek, startTime: w.startTime, place: w.location, plannedDuration: w.plannedDuration, notes: w.description, warmup: w.warmup, changeover: w.changeover, exercises: exercisesOf(w, types, tests), breaks: breaksOf(w) }) as Session;
}

export function buildPlanContext(input: PlanContextInput): string {
  const { exerciseTypes: types, phaseDefs, templates, trainingBlocks, workouts, dismissedSessions, weekNotes, targetWeekIds } = input;
  const lines: string[] = [];
  const tests: TestLookup = { types: input.benchmarkTypes ?? [], defs: input.valueDefs ?? [] };

  if (input.circuits?.length) {
    lines.push('SAVED CIRCUITS - use one in a session as { "circuit": "<name>" } (add "rounds"/"transition"/"roundRest" to re-time it):');
    for (const c of input.circuits) {
      lines.push(JSON.stringify(compact({
        name: c.name, description: c.description, rounds: c.rounds, transition: c.transition, roundRest: c.roundRest,
        exercises: c.exercises.map((s) => exerciseOf(s, types, tests)),
      })));
    }
    lines.push("");
  }

  // Compact: a phase the target weeks use is given with its values but without the exercise notes (the longest part - a session's cues
  // and detail), and the others by session names only. Edits merge into what is there, so nothing is lost by not seeing a note.
  const inPlay = new Set<string>();
  if (input.compact && targetWeekIds.length) {
    const first = targetWeekIds[0];
    const last = targetWeekIds[targetWeekIds.length - 1];
    for (const b of trainingBlocks) if (blockFirstWeekId(b) <= incrementWeeks(last, 4) && blockLastWeekId(b) >= first) inPlay.add(b.phaseId);
  }
  lines.push("PHASES - each phase's typical week (what every week following that phase gets):");
  if (input.compact) lines.push("(Shortened: exercise notes are left out, and phases not near the target weeks list only their sessions. Change a phase with \"sessionChanges\" - they merge into what is there - not by replacing its whole typical week, or the notes are lost.)");
  for (const phase of phaseDefs.filter((p) => !p.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    if (input.compact && !inPlay.has(phase.id)) {
      const names = (templates[phase.id] ?? []).map((t) => compact({ name: t.name, dayOfWeek: t.dayOfWeek }));
      lines.push(JSON.stringify({ phase: phase.name, typicalWeek: names }));
      continue;
    }
    const week = (templates[phase.id] ?? []).map((t) => templateSession(t, types, tests, !!input.compact));
    lines.push(JSON.stringify({ phase: phase.name, typicalWeek: week }));
  }

  const inRange = trainingBlocks
    .filter((b) => targetWeekIds.length && blockFirstWeekId(b) <= targetWeekIds[targetWeekIds.length - 1] && blockLastWeekId(b) >= targetWeekIds[0])
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (inRange.length) {
    lines.push("", "BLOCKS overlapping the target weeks:");
    for (const b of inRange) {
      const [first, last] = [blockFirstWeekId(b), blockLastWeekId(b)];
      // A block that starts or ends mid-week also gives its exact days; a whole-week one is just its weeks.
      const partial = b.startDate !== weekMondayIso(first) || b.endDate !== weekSundayIso(last);
      lines.push(JSON.stringify(compact({ block: b.name, phase: phaseDefs.find((p) => p.id === b.phaseId)?.name, from: first, to: last, dates: weekDatesText(first, last), ...(partial ? { startDate: b.startDate, endDate: b.endDate } : {}), notes: b.notes })));
    }
  }

  lines.push("", "TARGET WEEKS - current state:");
  for (const weekId of targetWeekIds) {
    const phase = phaseDefs.find((p) => p.id === getDominantBlockForWeek(trainingBlocks, weekId)?.phaseId)?.name;
    const stored = workouts.filter((w) => w.weekId === weekId);
    // What the week shows: the sessions saved in it plus the ones its phases still give it.
    const still = projectWeekWorkouts({ workouts, trainingBlocks, templates, dismissed: dismissedSessions }, weekId);
    const planned = sortWorkoutsBySchedule([...stored.filter((w) => w.status === "planned"), ...still]);
    // Done ones on the day and in the week they happened (D25).
    const completed = workouts.filter((w) => w.status === "completed" && sessionWeek(w) === weekId);
    const note = weekNoteText(weekNotes, weekId) || undefined;
    const edited = dismissedSessions.some((d) => d.weekId === weekId) || stored.some((w) => w.status === "planned");
    if (!edited && completed.length === 0) {
      lines.push(JSON.stringify(compact({ week: weekId, dates: weekDatesText(weekId), phase: phase ?? "none", state: phase ? "follows its phase - no changes" : "empty", note })));
      continue;
    }
    lines.push(JSON.stringify(compact({
      week: weekId,
      dates: weekDatesText(weekId),
      phase: phase ?? "none",
      state: edited ? "custom (edited by hand)" : "follows its phase",
      sessions: planned.map((w) => workoutSession(w, types, tests)),
      completed: completed.map((w) => `${workoutDay(w) ?? ""} ${w.notes ?? "Session"}`.trim()),
      note,
    })));
  }
  const first = targetWeekIds[0];
  const last = targetWeekIds[targetWeekIds.length - 1];
  const planBs = (input.planAlternatives ?? []).filter((alt) => {
    if (!first) return false;
    const keys = allOccurrenceKeys(alt);
    const end = weekAndDayOf(occurrenceFirstDay(alt, keys[keys.length - 1]) + alt.days - 1).weekId;
    return keys[0] <= last && end >= first;
  });
  if (planBs.length) {
    lines.push("", "PLAN B - uncertain stretches already planned (each is what Plan B does differently from Plan A; delete one by its start day):");
    for (const alt of planBs) {
      const firstDay = occurrenceFirstDay(alt, alt.startWeekId);
      const end = weekAndDayOf(firstDay + alt.days - 1);
      lines.push(JSON.stringify(compact({
        label: alt.label,
        start: { week: alt.startWeekId, day: alt.startDay },
        end: alt.days > 1 ? { week: end.weekId, day: end.day } : undefined,
        repeatUntil: alt.repeatUntilWeekId,
        outdoor: alt.outdoor,
        likely: alt.likely,
        planB: describeChanges(alt),
        decided: Object.entries(alt.occurrences ?? {}).filter(([, o]) => o.chosen).map(([week, o]) => `${week}: Plan ${o.chosen}`),
      })));
    }
  }
  if (input.uncertainDays?.length) {
    lines.push("", `UNCERTAIN DAYS: ${input.uncertainDays.join(", ")} in every target week may go either way (outdoor or not, depending on weather and plans). Give them a Plan B ("planB" section) - repeating weekly where the same Plan B fits - and plan the rest of each week so either version works.`);
  }
  return lines.join("\n");
}
