import { describe, it, expect } from "vitest";
import { painChips } from "./checkInStrip";
import type { PainIssue, PainLog } from "../types";

const today = "2027-03-20";
const issue = (id: string, over: Partial<PainIssue> = {}) => ({ id, bodyPart: `${id} joint`, startDate: "2027-03-01", ...over }) as PainIssue;
const log = (issueId: string, date: string, severity: number, trend?: PainLog["trend"]) => ({ id: `${issueId}-${date}`, issueId, date, severity, trend, weekId: "2027-W11", bodyPart: issueId }) as PainLog;
const chips = (issues: PainIssue[], logs: PainLog[]) => painChips(issues, logs, today, 10);

describe("painChips", () => {
  it("has one chip per open issue, and none for closed or future ones", () => {
    const r = chips([issue("a"), issue("b", { endDate: "2027-03-10" }), issue("c", { startDate: "2027-04-01" })], [log("a", "2027-03-18", 2)]);
    expect(r).toEqual([{ id: "a", name: "a joint", note: "2/10", answered: false, stale: false, daysSince: 2 }]);
  });
  it("ticks an issue answered today and says the answer", () => {
    const [c] = chips([issue("a")], [log("a", "2027-03-18", 3), log("a", today, 2, "better")]);
    expect(c).toMatchObject({ answered: true, stale: false, note: "better" });
  });
  it("asks differently about one that went quiet", () => {
    expect(chips([issue("a")], [log("a", "2027-03-08", 3)])[0]).toMatchObject({ stale: true, note: "12 days ago" });
  });
  it("uses the short name, and puts what still needs an answer first, worst leading", () => {
    const r = chips([issue("a"), issue("b", { shortName: " Hip " }), issue("c")], [log("a", today, 9, "worse"), log("b", "2027-03-19", 2), log("c", "2027-03-19", 5)]);
    expect(r.map((c) => c.name)).toEqual(["c joint", "Hip", "a joint"]);
  });
});
