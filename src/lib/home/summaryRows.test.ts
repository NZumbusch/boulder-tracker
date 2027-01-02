import { describe, it, expect } from "vitest";
import { recapLine, phaseLine, goalLine, progressLine, recentLine, weatherLine } from "./summaryRows";
import type { GoalEvent } from "../types";

describe("summary rows", () => {
  it("recap: sessions and load, or the sends of a week without a plan", () => {
    expect(recapLine({ done: 2, total: 3, load: 1499.6, sends: 1 })).toBe("2 of 3 done · load 1500");
    expect(recapLine({ done: 0, total: 3, load: 0, sends: 0 })).toBe("0 of 3 done");
    expect(recapLine({ done: 0, total: 0, load: 0, sends: 2 })).toBe("2 sends");
    expect(recapLine({ done: 0, total: 0, load: 0, sends: 0 })).toBe("nothing logged");
  });
  it("phase: this one and its week, or the next", () => {
    expect(phaseLine({ name: "Strength", week: { week: 1, of: 4 } }, { name: "Deload", days: 3 })).toBe("Strength · week 1 of 4");
    expect(phaseLine({ name: "Strength" }, undefined)).toBe("Strength");
    expect(phaseLine(undefined, { name: "Deload", days: 5 })).toBe("Deload in 5 days");
    expect(phaseLine(undefined, { name: "Deload", days: 1 })).toBe("Deload tomorrow");
    expect(phaseLine(undefined, undefined)).toBe("none planned");
  });
  it("goal: its name and the countdown", () => {
    const goal = { id: "g", name: "Trip", kind: "trip", date: "2027-04-01", endDate: "2027-04-05" } as GoalEvent;
    expect(goalLine(goal, "2027-03-20")).toBe("Trip · in 12 days");
    expect(goalLine(goal, "2027-04-02")).toBe("Trip · day 2 of 5");
    expect(goalLine(undefined, "2027-04-02")).toBe("none planned");
  });
  it("progress: adherence, then the streak, then the last send", () => {
    expect(progressLine({ done: 7, due: 8, weeks: 4, streak: 9 })).toBe("7 of 8 done in 4 weeks");
    expect(progressLine({ done: 0, due: 0, weeks: 4, streak: 3, lastSend: "7A" })).toBe("3 weeks in a row");
    expect(progressLine({ done: 0, due: 0, weeks: 4, streak: 1, lastSend: "7A" })).toBe("last send 7A");
    expect(progressLine({ done: 0, due: 0, weeks: 4, streak: 0 })).toBe("nothing yet");
  });
  it("recent: the newest thing and its day", () => {
    expect(recentLine({ name: "Limit", dayIso: "2027-03-17" })).toMatch(/17.* · Limit$/);
    expect(recentLine({ name: "Limit" })).toBe("Limit");
    expect(recentLine(undefined)).toBe("nothing yet");
  });
  it("weather: home first, a crag by name without one, one word when offline", () => {
    const home = { name: "Home", temp: "12°", friction: "Good", offline: false };
    expect(weatherLine(home, [])).toBe("12° · Good");
    expect(weatherLine(undefined, [{ name: "Crag", offline: true }, { name: "Roof", temp: "8°", friction: "Prime", offline: false }])).toBe("Roof 8° · Prime");
    expect(weatherLine({ name: "Home", offline: true }, [{ name: "Crag", offline: true }])).toBe("offline");
    expect(weatherLine({ name: "Home", offline: false }, [])).toBe("loading…");
    expect(weatherLine(undefined, [])).toBe("no place set");
  });
});
