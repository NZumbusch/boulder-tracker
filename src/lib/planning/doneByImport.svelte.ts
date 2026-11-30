/**
 * Planned sessions that an imported activity took the place of: a Run imported on the day of a planned "Zone 2 Run",
 * or an activity at the planned time (`importedOnCalendar`'s matching, `lib/activity/overlap`). They count as done
 * - not missed - wherever sessions are counted (`sessionOutcome`, `missedWorkouts`, the week recap, the Home day
 * strip, the Plan list). The plan itself is untouched, and nothing counts twice: the load is the activity's.
 *
 * Set by the app from its activities and sessions (`setDoneByImport`), empty until then (and in tests unless set).
 */
let ids = $state.raw<ReadonlySet<string>>(new Set());

export function isDoneByImport(id: string): boolean {
  return ids.has(id);
}

export function setDoneByImport(next: ReadonlySet<string>): void {
  if (next.size === ids.size && [...next].every((id) => ids.has(id))) return;
  ids = next;
}
