import { describe, it, expect } from "vitest";
import { sessionOutcome, countOutcomes } from "../analytics/adherence";
import { missedWorkouts, weekDayStrip, isMissedSession } from "./weekStatus";
import type { Workout } from "../types";

const day = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86400000);
const run: Workout = { id: "run", status: "planned", date: null, weekId: "2026-W48", dayOfWeek: "Tuesday", loadFactor: 0, notes: "Zone 2 Run", exercises: [{ id: "r", typeId: "t", prescribed: { duration: 40 } }] };
const core: Workout = { ...run, id: "core", notes: "Home core", dayOfWeek: "Wednesday" };

describe("a planned session an imported activity took the place of", () => {
  it("counts as done, not missed, everywhere sessions are counted", () => {
    const today = day("2026-11-30");
    const none: ReadonlySet<string> = new Set();
    const byImport: ReadonlySet<string> = new Set(["run"]);
    expect(sessionOutcome(run, { today, doneByImport: none })).toBe("missed");
    expect(sessionOutcome(run, { today, doneByImport: byImport })).toBe("done");
    expect(countOutcomes([run, core], { today, doneByImport: byImport })).toMatchObject({ done: 1, missed: 1 });
    expect(missedWorkouts([run, core], "Sunday", byImport).map((w) => w.id)).toEqual(["core"]);
    expect(weekDayStrip([run, core], "Sunday", byImport).find((c) => c.day === "Tuesday")?.status).toBe("done");
    expect(isMissedSession(run, "2026-W49", "Monday", byImport)).toBe(false);
    expect(isMissedSession(core, "2026-W49", "Monday", byImport)).toBe(true);
  });
});
