import { describe, expect, it } from "vitest";
import { compactDetails, detailParts } from "./slotDetails";

describe("compactDetails", () => {
  it("joins a few short values into one line", () => {
    expect(compactDetails([{ label: "Duration", value: "60 min" }, { label: "Grades", value: "6A–7A" }])).toBe("60 min · 6A–7A");
  });
  it("keeps the label of a bare number", () => {
    expect(compactDetails([{ key: "sets", label: "Sets", value: "3" }, { key: "reps", label: "Reps", value: "12" }])).toBe("3 sets · 12 reps");
    expect(compactDetails([{ key: "sets", label: "Sets", value: "1" }])).toBe("1 set");
  });
  it("leaves many or long values to the grid", () => {
    expect(compactDetails([])).toBeNull();
    expect(compactDetails(Array.from({ length: 5 }, (_, i) => ({ label: `L${i}`, value: "x" })))).toBeNull();
    expect(compactDetails([{ label: "Style", value: "Coordination, Power, Endurance, Technique, Footwork" }])).toBeNull();
  });
});

describe("detailParts: values that read without their labels (2.4)", () => {
  it("uses the short form where the value alone would not say what it is", () => {
    expect(detailParts([{ key: "difficulty", label: "RPE", value: "6", short: "RPE 6" }])).toEqual(["RPE 6"]);
    expect(detailParts([{ key: "cadence", label: "Pace", value: "a problem every 4m" }])).toEqual(["a problem every 4m"]);
    expect(detailParts([{ key: "timeOff", label: "Time Off", value: "30 s", short: "30 s off" }])).toEqual(["30 s off"]);
  });
  it("reads a timed hold's count and time as one: 2 × 20 s", () => {
    const time = { key: "timeOn", label: "Time On", value: "20 s", short: "20 s on" };
    expect(detailParts([{ key: "reps", label: "Reps", value: "2" }, time])).toEqual(["2 × 20 s"]);
    expect(detailParts([{ key: "sets", label: "Sets", value: "3" }, time])).toEqual(["3 × 20 s"]);
    expect(detailParts([{ key: "sets", label: "Sets", value: "3" }, { key: "reps", label: "Reps", value: "2" }, time])).toEqual(["3 sets", "2 × 20 s"]);
    expect(detailParts([time])).toEqual(["20 s on"]);
  });
  it("leaves per-set lists as they are", () => {
    expect(detailParts([{ key: "reps", label: "Reps", value: "8 / 6 / 5" }, { key: "timeOn", label: "Time On", value: "20 s", short: "20 s on" }])).toEqual(["8 / 6 / 5", "20 s on"]);
  });
});
