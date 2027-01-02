import { describe, it, expect } from "vitest";
import type { GoalEvent, TrainingBlock } from "../types";
import { blockSegments, goalsInWindow, painRows, painIssueRows, FALLBACK_BLOCK_COLOR } from "./timeline";
import { toUtcDayIndex } from "../dateUtils";
import { weekMondayIso, weekSundayIso } from "../dateUtils";

const block = (id: string, start: string, end: string, extra: Partial<TrainingBlock> = {}): TrainingBlock => ({
  id, name: id, phaseId: "p", startDate: weekMondayIso(start), endDate: weekSundayIso(end), ...extra,
});

describe("blockSegments", () => {
  const weeks = ["2026-W30", "2026-W31", "2026-W32", "2026-W33", "2026-W34"];

  it("merges consecutive weeks of one block and leaves gaps where there is none", () => {
    const segs = blockSegments([block("str", "2026-W30", "2026-W31"), block("pow", "2026-W33", "2026-W34")], [], weeks);
    expect(segs.map((s) => s.id)).toEqual(["str", "pow"]);
    expect(segs[0].endDay - segs[0].startDay).toBe(13);
    expect(segs[1].startDay).toBe(toUtcDayIndex("2026-08-10"));
  });

  it("uses the block's colour, then its phase's, then the fallback", () => {
    const phases = [{ id: "p", name: "P", color: "bg-blue-500" }];
    expect(blockSegments([block("a", "2026-W30", "2026-W30", { color: "bg-red-500" })], phases, weeks)[0].colorClass).toBe("bg-phase-fuchsia");
    expect(blockSegments([block("a", "2026-W30", "2026-W30")], phases, weeks)[0].colorClass).toBe("bg-blue-500");
    expect(blockSegments([block("a", "2026-W30", "2026-W30")], [], weeks)[0].colorClass).toBe(FALLBACK_BLOCK_COLOR);
  });

  it("follows priority where blocks overlap", () => {
    const segs = blockSegments([block("base", "2026-W30", "2026-W34"), block("peak", "2026-W32", "2026-W32", { priority: 2 })], [], weeks);
    expect(segs.map((s) => s.id)).toEqual(["base", "peak", "base"]);
  });
});

describe("goalsInWindow", () => {
  const goals: GoalEvent[] = [
    { id: "c", kind: "competition", name: "Nationals", date: "2026-09-12" },
    { id: "t", kind: "trip", name: "Fontainebleau", date: "2026-10-01", endDate: "2026-10-10" },
    { id: "old", kind: "competition", name: "Old", date: "2025-01-01" },
  ];
  it("keeps goals overlapping the window, trips by their whole span", () => {
    const got = goalsInWindow(goals, toUtcDayIndex("2026-09-01"), toUtcDayIndex("2026-10-03"));
    expect(got.map((g) => g.id)).toEqual(["c", "t"]);
    expect(got[1].endDay).toBe(toUtcDayIndex("2026-10-10"));
  });
});

describe("painRows", () => {
  const log = (id: string, date: string, bodyPart: string, severity = 3) => ({ id, date, weekId: "", bodyPart, severity });
  it("groups by body part regardless of case, most-logged first, within the window", () => {
    const rows = painRows(
      [log("a", "2026-09-02", "Left ring finger"), log("b", "2026-09-05", "left ring  finger"), log("c", "2026-09-03", "Elbow"), log("d", "2026-01-01", "Elbow")],
      toUtcDayIndex("2026-09-01"),
      toUtcDayIndex("2026-09-30"),
    );
    expect(rows.map((r) => [r.bodyPart, r.points.length])).toEqual([["Left ring finger", 2], ["Elbow", 1]]);
  });
});

describe("painIssueRows", () => {
  const d = toUtcDayIndex;
  const issues = [
    { id: "old", bodyPart: "Knee", startDate: "2026-08-20", endDate: "2026-09-05", endEstimated: true as const },
    { id: "open", bodyPart: "A2", startDate: "2026-09-20" },
    { id: "gone", bodyPart: "Elbow", startDate: "2026-06-01", endDate: "2026-06-10" },
  ];
  const logs = [
    { id: "1", date: "2026-08-25", weekId: "", bodyPart: "Knee", severity: 5, issueId: "old" },
    { id: "2", date: "2026-09-02", weekId: "", bodyPart: "Knee", severity: 2, issueId: "old" },
    { id: "3", date: "2026-09-21", weekId: "", bodyPart: "A2", severity: 4, issueId: "open" },
  ];
  it("gives each overlapping issue a clipped bar, open ones running to today, open first", () => {
    const rows = painIssueRows(issues, logs, d("2026-09-01"), d("2026-09-30"), d("2026-09-29"));
    expect(rows.map((r) => [r.issueId, r.fromDay - d("2026-09-01"), r.toDay - d("2026-09-01"), r.open, r.estimated, r.points.length])).toEqual([
      ["open", 19, 28, true, false, 1],
      ["old", 0, 4, false, true, 1],
    ]);
  });
  it("names a row by the issue's short name when it has one (2.19)", () => {
    const rows = painIssueRows([{ id: "h", bodyPart: "Hip - During a rock over, left side", shortName: " Hip ", startDate: "2026-09-10" }, issues[1]], logs, d("2026-09-01"), d("2026-09-30"), d("2026-09-29"));
    expect(rows.map((r) => [r.label, r.bodyPart])).toEqual([["A2", "A2"], ["Hip", "Hip - During a rock over, left side"]]);
  });
});
