import { describe, expect, it } from "vitest";
import { compactDetails } from "./slotDetails";

describe("compactDetails", () => {
  it("joins a few short values into one line", () => {
    expect(compactDetails([{ label: "Duration", value: "60 min" }, { label: "Grades", value: "6A–7A" }])).toBe("60 min · 6A–7A");
  });
  it("keeps the label of a bare number", () => {
    expect(compactDetails([{ label: "Sets", value: "3" }, { label: "Reps", value: "12" }])).toBe("3 sets · 12 reps");
  });
  it("leaves many or long values to the grid", () => {
    expect(compactDetails([])).toBeNull();
    expect(compactDetails(Array.from({ length: 5 }, (_, i) => ({ label: `L${i}`, value: "x" })))).toBeNull();
    expect(compactDetails([{ label: "Style", value: "Coordination, Power, Endurance, Technique, Footwork" }])).toBeNull();
  });
});
