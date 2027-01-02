import { describe, it, expect } from "vitest";
import { calculateLoadFactor, sessionLoad, cr10Label, calculatePlannedLoad, slotPlannedLoad, slotActualLoad, workoutPlannedLoad, weightFactor, retimedLoad } from "./load";
import type { ExerciseSlot } from "../types";

describe("calculatePlannedLoad", () => {
  it("does not return NaN when called the way every real call site calls it (a single exercise-like object)", () => {
    // Regression test: calculatePlannedLoad used to take two positional
    // number args (duration, plannedIntensity), but every real call site in
    // storage.ts and state.svelte.ts already called it with a single
    // exercise object. That mismatch was invisible at runtime (JS doesn't
    // enforce arity) and produced NaN, since `Number(exerciseObject)` is NaN.
    const result = calculatePlannedLoad({ duration: 30, plannedLoad: 7 });
    expect(result).not.toBeNaN();
    expect(Number.isFinite(result)).toBe(true);
  });

  it("computes the documented formula: minutes x intensity, linear like a done session's session-RPE load", () => {
    expect(calculatePlannedLoad({ duration: 30, plannedLoad: 7 })).toBe(210);
    expect(calculatePlannedLoad({ duration: 30, plannedLoad: 7 })).toBe(sessionLoad(30, 7));
  });

  it("defaults duration to 60 and intensity to 5 when omitted", () => {
    expect(calculatePlannedLoad({})).toBe(300);
  });

  it("treats a duration of 0 as an explicit value, not a missing one", () => {
    expect(calculatePlannedLoad({ duration: 0, plannedLoad: 5 })).toBe(0);
  });
});

describe("sessionLoad (session RPE, Foster et al. 2001)", () => {
  it("is the CR-10 rating times the training minutes", () => {
    expect(sessionLoad(90, 6)).toBe(540);
    expect(sessionLoad(45.5, 7)).toBe(319);
  });
  it("is 0 without minutes, and keeps the rating within 0-10", () => {
    expect(sessionLoad(0, 7)).toBe(0);
    expect(sessionLoad(undefined, 7)).toBe(0);
    expect(sessionLoad(60, 12)).toBe(600);
    expect(sessionLoad(60, -1)).toBe(0);
    expect(sessionLoad(60, NaN)).toBe(0);
  });
  it("names every CR-10 value: the anchors, and the ones between as '+'", () => {
    expect(cr10Label(0)).toBe("Rest");
    expect(cr10Label(5)).toBe("Hard");
    expect(cr10Label(6)).toBe("Hard +");
    expect(cr10Label(8)).toBe("Very hard +");
    expect(cr10Label(9)).toBe("Very, very hard");
    // No two values read the same.
    const words = Array.from({ length: 11 }, (_, v) => cr10Label(v));
    expect(new Set(words).size).toBe(11);
    expect(cr10Label(10)).toBe("Maximal");
  });
});

describe("retimedLoad", () => {
  it("re-times a session-RPE session by its rating, a legacy one by the legacy formula, and leaves unrated ones alone", () => {
    expect(retimedLoad({ loadFactor: 300, sessionRpe: 5, fingers: 9 }, 80)).toBe(400);
    expect(retimedLoad({ loadFactor: 700, fingers: 6, core: 4, systemic: 6 }, 100)).toBe(calculateLoadFactor(100, 6, 4, 6));
    expect(retimedLoad({ loadFactor: 0 }, 100)).toBe(0);
  });
});

describe("calculateLoadFactor (legacy, sessions rated before session RPE)", () => {
  it("computes the documented formula: round(duration * weightedFatigue^1.2)", () => {
    const duration = 45;
    const fingers = 8;
    const core = 4;
    const systemic = 6;
    const weighted = fingers * 0.45 + systemic * 0.45 + core * 0.1;
    const expected = Math.round(duration * Math.pow(weighted, 1.2));
    expect(calculateLoadFactor(duration, fingers, core, systemic)).toBe(expected);
  });

  it("defaults duration to 60 when undefined", () => {
    const fingers = 5;
    const core = 5;
    const systemic = 5;
    const weighted = fingers * 0.45 + systemic * 0.45 + core * 0.1;
    const expected = Math.round(60 * Math.pow(weighted, 1.2));
    expect(calculateLoadFactor(undefined, fingers, core, systemic)).toBe(expected);
  });

  it("does not return NaN for a full range of fatigue inputs", () => {
    for (let v = 1; v <= 10; v++) {
      const result = calculateLoadFactor(60, v, v, v);
      expect(result).not.toBeNaN();
    }
  });
});

describe("slotPlannedLoad / workoutPlannedLoad", () => {
  const planned: ExerciseSlot = { id: "a", typeId: "t", prescribed: { duration: 30, plannedLoad: 7 } };
  const unplanned: ExerciseSlot = { id: "b", typeId: "t", logged: { duration: 30, plannedLoad: 7 } };

  it("scores a planned slot from its prescribed values", () => {
    expect(slotPlannedLoad(planned)).toBe(calculatePlannedLoad({ duration: 30, plannedLoad: 7 }));
  });

  it("scores a slot with no prescribed block as zero planned load", () => {
    // Regression test: the old `calculatePlannedLoad(e.prescribed ?? {})`
    // fell through to that function's 60-minute/intensity-5 defaults, so an
    // exercise that was never planned contributed ~414 phantom planned load.
    expect(slotPlannedLoad(unplanned)).toBe(0);
    expect(slotPlannedLoad({ id: "c", typeId: "t" })).toBe(0);
  });

  it("reports no planned load at all for a wholly spontaneous session", () => {
    expect(workoutPlannedLoad([unplanned, { id: "c", typeId: "t", logged: { duration: 45 } }])).toBe(0);
  });

  it("counts only the planned slots when a session mixes planned and added exercises", () => {
    expect(workoutPlannedLoad([planned, unplanned])).toBe(slotPlannedLoad(planned));
  });

  it("treats an empty or missing exercise list as zero", () => {
    expect(workoutPlannedLoad([])).toBe(0);
    expect(workoutPlannedLoad(undefined as unknown as ExerciseSlot[])).toBe(0);
  });
});

describe("slotActualLoad", () => {
  it("prefers the logged values over the prescribed ones", () => {
    const slot: ExerciseSlot = {
      id: "a",
      typeId: "t",
      prescribed: { duration: 30, plannedLoad: 5 },
      logged: { duration: 45, plannedLoad: 8 },
    };
    expect(slotActualLoad(slot)).toBe(calculatePlannedLoad({ duration: 45, plannedLoad: 8 }));
  });

  it("falls back to the plan for a slot that was reached but never logged", () => {
    const slot: ExerciseSlot = { id: "a", typeId: "t", prescribed: { duration: 30, plannedLoad: 5 } };
    expect(slotActualLoad(slot)).toBe(calculatePlannedLoad({ duration: 30, plannedLoad: 5 }));
  });

  it("scores a skipped slot as zero however well it was planned", () => {
    const slot: ExerciseSlot = { id: "a", typeId: "t", prescribed: { duration: 90, plannedLoad: 9 }, skipped: true };
    expect(slotActualLoad(slot)).toBe(0);
  });

  it("scores a slot with neither plan nor log as zero", () => {
    expect(slotActualLoad({ id: "a", typeId: "t" })).toBe(0);
  });
});

describe("load of an exercise without a duration", () => {
  it("uses the estimated time from its sets, reps and rests (not 60 minutes)", () => {
    // 4 sets, no rep time, 180 s between sets -> 3 x 180 s = 9 min
    const slot: ExerciseSlot = { id: "p", typeId: "t", prescribed: { sets: 4, reps: 6, timeOff: 180, plannedLoad: 7 } };
    expect(slotPlannedLoad(slot)).toBe(calculatePlannedLoad({ duration: 9, plannedLoad: 7 }));
    expect(slotActualLoad(slot)).toBe(calculatePlannedLoad({ duration: 9, plannedLoad: 7 }));
  });

  it("keeps an explicit duration, and the 60-minute default when there is nothing to go on", () => {
    expect(slotPlannedLoad({ id: "a", typeId: "t", prescribed: { duration: 20 } })).toBe(calculatePlannedLoad({ duration: 20 }));
    expect(slotPlannedLoad({ id: "b", typeId: "t", prescribed: { weight: 20 } })).toBe(calculatePlannedLoad({}));
  });
});

describe("weight moves an exercise's load", () => {
  const slot = (planned?: number, done?: number) => ({
    id: "a", typeId: "t",
    prescribed: { duration: 30, plannedLoad: 6, ...(planned !== undefined ? { weight: planned } : {}) },
    logged: { duration: 30, plannedLoad: 6, ...(done !== undefined ? { weight: done } : {}) },
  });

  it("is untouched without a planned and a logged weight", () => {
    expect(weightFactor(slot())).toBe(1);
    expect(weightFactor(slot(10))).toBe(1);
    expect(weightFactor(slot(undefined, 10))).toBe(1);
    expect(weightFactor(slot(0, 10))).toBe(1);
  });

  it("scales with how much heavier or lighter it was than planned", () => {
    expect(weightFactor(slot(10, 12.5))).toBeCloseTo(1.25);
    expect(weightFactor(slot(10, 8))).toBeCloseTo(0.8);
  });

  it("is capped either way", () => {
    expect(weightFactor(slot(10, 30))).toBe(1.4);
    expect(weightFactor(slot(10, 2))).toBe(0.7);
  });

  it("raises the exercise's actual load, never its planned load", () => {
    const heavy = slot(10, 15);
    expect(slotActualLoad(heavy)).toBeGreaterThan(slotActualLoad(slot(10, 10)));
    expect(slotPlannedLoad(heavy as never)).toBe(slotPlannedLoad(slot(10, 10) as never));
  });
});

describe("counted reps in the load", () => {
  it("count as the minutes they take, not as a 60-minute exercise", async () => {
    const { workoutPlannedLoad, calculatePlannedLoad } = await import("./load");
    const drill = { id: "d", typeId: "t", prescribed: { reps: 12, plannedLoad: 3 } };
    const hour = calculatePlannedLoad({ duration: 60, plannedLoad: 3 });
    const twoMin = calculatePlannedLoad({ duration: 2, plannedLoad: 3 }); // 12 reps x 4 s + 60 s setup = 108 s -> 2 min
    expect(workoutPlannedLoad([drill])).toBeCloseTo(twoMin);
    expect(workoutPlannedLoad([drill])).toBeLessThan(hour / 10);
    // An exercise with nothing to go on keeps the default.
    expect(workoutPlannedLoad([{ id: "x", typeId: "t", prescribed: { plannedLoad: 3 } }])).toBeCloseTo(hour);
  });
});

describe("retimedLoad", () => {
  it("recalculates a rated session's load for the new length", () => {
    const w = { loadFactor: 500, fingers: 6, core: 4, systemic: 5 };
    expect(retimedLoad(w, 90)).toBe(calculateLoadFactor(90, 6, 4, 5));
    expect(retimedLoad(w, 45)).toBeLessThan(retimedLoad(w, 90));
  });
  it("leaves an unrated session unrated", () => {
    expect(retimedLoad({ loadFactor: 0 }, 90)).toBe(0);
    expect(retimedLoad({ loadFactor: 300 }, 90)).toBe(300);
  });
});
