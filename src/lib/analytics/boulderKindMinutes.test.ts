import { describe, it, expect } from "vitest";
import { boulderKindMinutes } from "./boulderKindMinutes";
import { offersBoulderKind, isBoulderKind } from "../exercise/boulderKind";
import type { Workout, ExerciseSlot } from "../types";
import { NO_LEARNED } from "../planning/sessionDuration";

const slot = (id: string, logged: ExerciseSlot["logged"], extra: Partial<ExerciseSlot> = {}): ExerciseSlot => ({ id, typeId: "free-bouldering", logged, ...extra }) as ExerciseSlot;
const session = (exercises: ExerciseSlot[], extra: Partial<Workout> = {}): Workout =>
  ({ id: "w", status: "completed", date: "2026-12-01", weekId: "2026-W49", loadFactor: 500, actualDuration: 120, exercises, ...extra }) as Workout;

describe("boulderKindMinutes", () => {
  it("splits a session's real minutes by kind, and counts styled blocks without a kind as unset", () => {
    const w = session([
      slot("a", { duration: 60, climbingStyle: ["Power"], boulderKind: "limit" }),
      slot("b", { duration: 30, climbingStyle: ["Slab"] }),
      slot("c", { duration: 30, sets: 5 }), // hangboard-like: not bouldering, not "unset"
    ]);
    const r = boulderKindMinutes([w], NO_LEARNED);
    expect(r.minutes.limit).toBeCloseTo(60, 6);
    expect(r.unset).toBeCloseTo(30, 6);
    expect(r.minutes.flash + r.minutes.volume + r.minutes.social).toBe(0);
  });

  it("scales to the session's length (a 240-min day with two 60-min blocks is 120 each)", () => {
    const w = session([slot("a", { duration: 60, boulderKind: "social" }), slot("b", { duration: 60, boulderKind: "volume" })], { actualDuration: 240 });
    const r = boulderKindMinutes([w], NO_LEARNED);
    expect(r.minutes.social).toBeCloseTo(120, 6);
    expect(r.minutes.volume).toBeCloseTo(120, 6);
  });

  it("leaves out planned sessions, skipped blocks and unknown kinds", () => {
    const r = boulderKindMinutes([
      session([slot("a", { duration: 60, boulderKind: "limit" })], { status: "planned" }),
      session([slot("b", { duration: 60, boulderKind: "flash" }, { skipped: true }), slot("c", { duration: 60, boulderKind: "hard" as never })]),
    ], NO_LEARNED);
    expect(Object.values(r.minutes).every((m) => m === 0)).toBe(true);
  });
});

describe("boulderKind helpers", () => {
  it("offers the kind with the climbing style and knows the four kinds", () => {
    expect(offersBoulderKind(["duration", "climbingStyle"])).toBe(true);
    expect(offersBoulderKind(["duration", "boardAngle"])).toBe(false);
    expect(["limit", "flash", "volume", "social"].every(isBoulderKind)).toBe(true);
    expect(isBoulderKind("Limit")).toBe(false);
  });
});
