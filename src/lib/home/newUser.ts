/**
 * "Is this a new user?" for Home: nothing real logged yet, so what could only say "nothing yet" stays away. Planned sessions
 * don't count (the welcome's starter plan creates those); a completed
 * session, a metric, a benchmark, a pain entry or a send does.
 */
export interface DataCounts {
  workouts: { status?: string }[];
  dailyMetrics: unknown[];
  benchmarks: unknown[];
  painLogs: unknown[];
  outdoorAscents: unknown[];
}

export function hasAnyData(d: DataCounts): boolean {
  return d.workouts.some((w) => w.status === "completed") || d.dailyMetrics.length > 0 || d.benchmarks.length > 0 || d.painLogs.length > 0 || d.outdoorAscents.length > 0;
}
