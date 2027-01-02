import { describe, it, expect } from "vitest";
import { learnedDurationsFrom } from "./learnedDurations";
import { countedRepsMinutes, estimateSlotDuration, estimateExerciseDuration } from "./sessionDuration";
import type { ExerciseSlot, Workout } from "../types";
import { NO_LEARNED } from "./sessionDuration";

const done = (date: string, slots: Partial<ExerciseSlot>[]): Workout => ({
  id: date, status: "completed", date: `${date}T18:00:00.000Z`, weekId: "2026-W10", loadFactor: 0,
  exercises: slots.map((s, i) => ({ id: `${date}-${i}`, typeId: "drill", ...s })),
});

describe("learnedDurationsFrom", () => {
  it("is the median of the latest times, once there are two", () => {
    expect(learnedDurationsFrom([done("2026-03-01", [{ minutesSpent: 4 }])]).has("drill")).toBe(false);
    const m = learnedDurationsFrom([done("2026-03-01", [{ minutesSpent: 4 }]), done("2026-03-03", [{ minutesSpent: 6 }]), done("2026-03-05", [{ minutesSpent: 5 }])]);
    expect(m.get("drill")).toBe(5);
  });

  it("leaves out skipped exercises, circuit members and planned sessions", () => {
    const w = [done("2026-03-01", [{ minutesSpent: 4, skipped: true }, { minutesSpent: 9, groupId: "g" }]), { ...done("2026-03-02", [{ minutesSpent: 3 }]), status: "planned" as const }];
    expect(learnedDurationsFrom(w).size).toBe(0);
  });

  it("only the newest eight count", () => {
    const old = Array.from({ length: 5 }, (_, i) => done(`2026-01-0${i + 1}`, [{ minutesSpent: 30 }]));
    const recent = Array.from({ length: 8 }, (_, i) => done(`2026-03-0${i + 1}`, [{ minutesSpent: 3 }]));
    expect(learnedDurationsFrom([...old, ...recent]).get("drill")).toBe(3);
  });
});

describe("estimateSlotDuration", () => {
  it("counted reps: a few seconds a rep, rests between sets, a minute to set up", () => {
    expect(countedRepsMinutes({ reps: 10 })).toBe(2); // 40 s + 60 s
    expect(countedRepsMinutes({ sets: 3, reps: 8 })).toBe(5); // 96 s + 2 x 60 s + 60 s = 4.6 min
    expect(countedRepsMinutes({ sets: 3, reps: 8, timeBetweenSets: 180 })).toBe(9);
    expect(countedRepsMinutes({ duration: 10 })).toBeUndefined();
    expect(countedRepsMinutes({ sets: 4, timeBetweenSets: 180 })).toBeUndefined(); // no reps named
  });

  it("own time first, then a timed structure, then what you took before, then the reps", () => {
    const slot = (prescribed: ExerciseSlot["prescribed"]): ExerciseSlot => ({ id: "s", typeId: "drill", prescribed });
    expect(estimateSlotDuration(slot({ duration: 20 }), NO_LEARNED)).toBe(20);
    expect(estimateSlotDuration(slot({ reps: 10 }), NO_LEARNED)).toBe(2);
    const learned = learnedDurationsFrom([done("2026-03-01", [{ minutesSpent: 6 }]), done("2026-03-02", [{ minutesSpent: 6 }])]);
    expect(estimateSlotDuration(slot({ reps: 10 }), learned)).toBe(6);
    expect(estimateSlotDuration(slot({ duration: 20 }), learned)).toBe(20);
    expect(estimateSlotDuration(slot({ sets: 3, reps: 1, timeOn: 10, timeBetweenSets: 60 }), learned)).toBe(3);
  });

  it("load's estimate is unchanged: counted reps without a time stay undefined there", () => {
    expect(estimateExerciseDuration({ reps: 10 })).toBeUndefined();
  });
});

describe("a done exercise's measured time", () => {
  it("is used for that exercise once it is logged; a named duration still wins, the plan never reads it", () => {
    const done: ExerciseSlot = { id: "s", typeId: "drill", prescribed: { reps: 10 }, logged: { reps: 10 }, minutesSpent: 4.5 };
    expect(estimateSlotDuration(done, NO_LEARNED)).toBe(4.5);
    expect(estimateSlotDuration(done, NO_LEARNED, done.prescribed)).toBe(2);
    expect(estimateSlotDuration({ ...done, logged: { duration: 6 } }, NO_LEARNED)).toBe(6);
    expect(estimateSlotDuration({ ...done, logged: undefined }, NO_LEARNED)).toBe(2);
  });
});
