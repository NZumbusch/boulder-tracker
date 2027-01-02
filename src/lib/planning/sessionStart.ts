import type { Workout } from "../types";

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * When a session started, "HH:mm": a done live session's first recorded stretch (its real start, local time - its
 * `startTime` keeps the planned time so the plan stays comparable), otherwise the time the session has.
 */
export function startTimeOf(w: Pick<Workout, "status" | "segments" | "startTime">): string | undefined {
  const first = w.status === "completed" ? w.segments?.[0]?.start : undefined;
  const at = first ? new Date(first) : undefined;
  if (at && !Number.isNaN(at.getTime())) return `${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  return w.startTime || undefined;
}
