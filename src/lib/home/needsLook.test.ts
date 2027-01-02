import { describe, it, expect } from "vitest";
import { needsLook, NEEDS_LOOK_MAX } from "./needsLook";
import type { HomeAlert } from "../alerts/alerts";

const a = (id: string, severity: HomeAlert["severity"]) => ({ id, severity, text: `text ${id}` }) as HomeAlert;

describe("needsLook", () => {
  it("is empty when nothing does", () => {
    expect(needsLook([], false)).toEqual({ shown: [], all: [], more: 0 });
  });
  it("orders warnings, the weekly review, notes, housekeeping", () => {
    const r = needsLook([a("recovery-1", "risk"), a("trip-x", "caution"), a("unrated-1", "info"), a("backup", "info")], true);
    expect(r.all.map((i) => i.id)).toEqual(["recovery-1", "trip-x", "review", "unrated-1", "housekeeping"]);
  });
  it("shows three at most and says how many more", () => {
    const r = needsLook([a("recovery-1", "risk"), a("pain-1", "risk"), a("trip-x", "caution"), a("unrated-1", "info"), a("gap-hrv", "info")], false);
    expect(r.shown).toHaveLength(NEEDS_LOOK_MAX);
    expect(r.more).toBe(2);
  });
  it("makes one row of all housekeeping, in words when it is a single thing", () => {
    expect(needsLook([a("backup", "info")], false).all).toEqual([{ kind: "housekeeping", id: "housekeeping", text: "text backup" }]);
    expect(needsLook([a("backup", "info"), a("gap-hrv", "info")], false).all).toMatchObject([{ text: "2 things" }]);
  });
});
