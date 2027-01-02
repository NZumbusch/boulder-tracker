import { describe, expect, it } from "vitest";
import { checkInButtonClass } from "./checkInStyle";
import type { PainTrend } from "../types";

const ALL: PainTrend[] = ["gone", "better", "same", "worse"];

describe("pain check-in buttons (2.10)", () => {
  it("look alike while nothing is chosen: no answer reads as picked", () => {
    const idle = ALL.map((t) => checkInButtonClass(t, null));
    expect(new Set(idle).size).toBe(1);
    expect(idle[0]).not.toMatch(/bg-success|bg-danger|ring-/);
  });
  it("fill and ring only the chosen one", () => {
    for (const chosen of ALL) {
      for (const t of ALL) {
        const cls = checkInButtonClass(t, chosen);
        expect(/ring-2/.test(cls)).toBe(t === chosen);
      }
    }
    expect(checkInButtonClass("worse", "worse")).toMatch(/danger/);
    expect(checkInButtonClass("gone", "gone")).toMatch(/success/);
  });
});
