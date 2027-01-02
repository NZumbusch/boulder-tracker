import { describe, it, expect } from "vitest";
import type { PhaseDef, TrainingBlock } from "../types";
import { phaseWeekOf } from "./phaseWeek";

const blocks: TrainingBlock[] = [{ id: "b", name: "Winter block", phaseId: "power", startDate: "2026-11-30", endDate: "2026-12-27" }];
const defs = [{ id: "power", name: "Power" }] as PhaseDef[];

describe("phaseWeekOf", () => {
  it("numbers the week inside its phase, named by the phase's kind", () => {
    expect(phaseWeekOf(blocks, defs, "2026-W49")).toEqual({ name: "Power", week: 1, of: 4 });
    expect(phaseWeekOf(blocks, defs, "2026-W52")).toEqual({ name: "Power", week: 4, of: 4 });
  });
  it("falls back to the block's name, and is null outside a phase", () => {
    expect(phaseWeekOf(blocks, [], "2026-W50")?.name).toBe("Winter block");
    expect(phaseWeekOf(blocks, defs, "2026-W53")).toBeNull();
  });
});
