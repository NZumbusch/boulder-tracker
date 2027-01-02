import { describe, expect, it } from "vitest";
import { blankPlannedSession } from "./newSession";

describe("a blank session for the plan", () => {
  it("sits on the week and day it was added to, planned and empty", () => {
    expect(blankPlannedSession("x", "2027-W01", "Friday")).toMatchObject({ id: "x", weekId: "2027-W01", dayOfWeek: "Friday", status: "planned", date: null, exercises: [], loadFactor: 0 });
  });
  it("has a start time only when one was picked (a tap on the calendar's hours)", () => {
    expect(blankPlannedSession("x", "2027-W01", "Friday")).not.toHaveProperty("startTime");
    expect(blankPlannedSession("x", "2027-W01", "Friday", "18:30").startTime).toBe("18:30");
  });
});
