import { describe, it, expect } from "vitest";
import { summarizeWorkout } from "./context";
import { buildOtherTrainingContext } from "./wellnessContext";
import type { ExternalActivity, Workout } from "../types";

describe("session times in the AI prompt", () => {
  it("a completed session carries how long it took and the time measured per exercise", () => {
    const w: Workout = {
      id: "w", status: "completed", date: "2026-11-25T14:00:00.000Z", weekId: "2026-W48", loadFactor: 900, plannedDuration: 230, actualDuration: 170,
      exercises: [{ id: "a", typeId: "t", prescribed: { reps: 12 }, logged: { reps: 12 }, minutesSpent: 4.5 }, { id: "b", typeId: "t", prescribed: { reps: 6 }, logged: { reps: 6 } }],
    };
    const s = summarizeWorkout(w, []);
    expect(s).toMatchObject({ plannedDuration: 230, actualMinutes: 170 });
    expect(s.exercises[0].minutesSpent).toBe(4.5);
    expect(s.exercises[1]).not.toHaveProperty("minutesSpent");
  });

  it("a planned session has no actual length", () => {
    const s = summarizeWorkout({ id: "p", status: "planned", date: null, weekId: "2026-W50", loadFactor: 0, plannedDuration: 90, exercises: [] }, []);
    expect(s).not.toHaveProperty("actualMinutes");
  });
});

describe("other training when the imports have stopped", () => {
  const run = (date: string): ExternalActivity => ({ id: date, source: "strava", sourceId: date, date, start: `${date}T07:00:00Z`, name: "Run", type: "Run", durationSec: 2400, avgHr: 150 } as ExternalActivity);
  const window = { fullWeeks: 2, summaryWeeks: 8 };

  it("says where they stop, and leaves the weeks after out instead of reporting them empty", () => {
    const ctx = buildOtherTrainingContext([run("2026-10-27"), run("2026-10-31")], new Date("2026-11-30T12:00:00Z"), "summary", window)!;
    expect(ctx.importedUpTo).toBe("2026-10-31");
    expect(ctx.note).toMatch(/Nothing imported after 2026-10-31/);
    expect(ctx.weekly.every((w) => w.week <= "2026-W44")).toBe(true);
  });

  it("says nothing while they are current", () => {
    const ctx = buildOtherTrainingContext([run("2026-11-27")], new Date("2026-11-30T12:00:00Z"), "summary", window)!;
    expect(ctx.importedUpTo).toBeUndefined();
    expect(ctx.note).toBeUndefined();
  });
});
