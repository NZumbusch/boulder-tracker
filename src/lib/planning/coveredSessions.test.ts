import { describe, it, expect } from "vitest";
import { coverCandidates, markCovered } from "./coveredSessions";
import { isSkippedWorkout } from "./weekStatus";
import { sessionOutcome } from "../analytics/adherence";

/** No planned session was replaced by an imported activity. */
const NONE: ReadonlySet<string> = new Set();
import type { Workout } from "../types";

// 2026-W48: Mon 23 - Sun 29 Nov 2026.
const day = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86400000);
const s = (id: string, dayOfWeek: Workout["dayOfWeek"], extra: Partial<Workout> = {}): Workout => ({
  id, status: "planned", date: null, weekId: "2026-W48", dayOfWeek, loadFactor: 0, notes: id,
  exercises: [{ id: `${id}-1`, typeId: "t", prescribed: { duration: 30 } }], ...extra,
});

describe("coverCandidates", () => {
  const sunday = s("long", "Sunday", { status: "completed", date: "2026-11-29T13:00:00.000Z" });
  const week = [
    s("mon", "Monday", { status: "completed", date: "2026-11-23T18:00:00.000Z" }),
    s("fri", "Friday"),
    s("thu", "Thursday", { exercises: [{ id: "x", typeId: "t", skipped: true }] }),
    s("tue-next", "Tuesday", { weekId: "2026-W49" }),
    sunday,
  ];

  it("offers the week's missed sessions only", () => {
    expect(coverCandidates(week, sunday, day("2026-11-30"), NONE).map((w) => w.id)).toEqual(["fri"]);
  });

  it("not a session still to come", () => {
    expect(coverCandidates(week, sunday, day("2026-11-27"), NONE).map((w) => w.id)).toEqual([]); // Friday is today
  });
});

describe("markCovered", () => {
  it("marks it skipped with a note where it was done, so it no longer counts as missed", () => {
    const by = s("Long Day", "Sunday", { status: "completed" });
    const covered = markCovered(s("fri", "Friday", { logNotes: "Felt off" }), by);
    expect(isSkippedWorkout(covered)).toBe(true);
    expect(sessionOutcome(covered, { today: day("2026-11-30"), doneByImport: NONE })).toBe("skipped");
    expect(covered.logNotes).toBe('Felt off\nDone in "Long Day" on Sunday.');
    expect(covered.status).toBe("planned");
  });
});
