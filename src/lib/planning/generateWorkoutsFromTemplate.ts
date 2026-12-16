import type { Workout, WorkoutTemplate, ExerciseSlot } from "../types";
import { workoutPlannedLoad } from "../analytics/load";
import { generateId } from "../utils";

/**
 * How ids are minted for the generated workouts and their exercise slots.
 * Defaults to fresh random ids; `weekProjection.ts` passes deterministic
 * ones so a *projected* (not yet saved) session keeps stable identity
 * across re-renders - Svelte's keyed `{#each}`, drag-and-drop and
 * "open this session" all need an id that doesn't change every render.
 */
export interface TemplateIdFactory {
  workoutId: (template: WorkoutTemplate, index: number) => string;
  slotId: (template: WorkoutTemplate, slot: ExerciseSlot, index: number) => string;
}

const RANDOM_IDS: TemplateIdFactory = {
  workoutId: () => generateId(),
  slotId: () => generateId(),
};

/**
 * Builds the set of planned workouts a phase's templates imply for a week.
 * Pure and synchronous - storage only persists the result, it doesn't decide
 * what a phase assignment implies.
 *
 * Regenerates every exercise slot's id (not just reusing the template's):
 * assigning the same phase to multiple weeks would otherwise give every
 * generated workout's exercises the same ids as the template (and as each
 * other) - the same id-collision bug class the plan calls out for
 * duplicateWorkout, hit here too since this is another place exercises are
 * copied rather than created fresh.
 */
export function generateWorkoutsFromTemplate(
  weekId: string,
  templates: WorkoutTemplate[],
  ids: TemplateIdFactory = RANDOM_IDS,
): Workout[] {
  return templates.map((t, index) => ({
    id: ids.workoutId(t, index),
    status: "planned",
    date: null,
    dayOfWeek: t.dayOfWeek,
    startTime: t.startTime,
    ...(t.location ? { location: t.location } : {}),
    plannedDuration: t.plannedDuration,
    weekId,
    notes: t.name || "",
    ...(t.description ? { description: t.description } : {}),
    loadFactor: 0,
    plannedLoad: workoutPlannedLoad(t.exercises ?? [], t.groups),
    exercises: (t.exercises || []).map((e, slotIndex) => ({ ...e, id: ids.slotId(t, e, slotIndex) })),
    ...(t.groups?.length ? { groups: t.groups.map((g) => ({ ...g })) } : {}),
    // Placed by position, so they need no new ids to follow the regenerated slots.
    ...(t.plannedBreaks?.length ? { plannedBreaks: t.plannedBreaks.map((b) => ({ ...b })) } : {}),
    ...(t.warmup && (t.warmup.minutes || t.warmup.notes) ? { warmup: { ...t.warmup } } : {}),
    ...(typeof t.changeover === "number" ? { changeover: t.changeover } : {}),
  })) as Workout[];
}
