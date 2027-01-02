import { describe, it, expect } from "vitest";
import type { TrainingBlock, Workout } from "../types";
import { DAY_MS } from "../planning/calendarEvents";
import { toUtcDayIndex } from "../dateUtils";
import { NO_LEARNED } from "../planning/sessionDuration";
import {
  ALL_WEEKS, DEFAULT_SYNC_OPTIONS, desiredEvents, localMidnight, moveTarget, planSpan, readMarker, reconcile, syncWindow,
  type CalendarSyncOptions, type DesiredEvent, type ExistingEvent,
} from "./events";

const workout = (over: Partial<Workout>): Workout =>
  ({ id: "w1", notes: "Limit boulders", weekId: "2026-W46", dayOfWeek: "Tuesday", exercises: [], plannedDuration: 90, status: "planned", date: null, loadFactor: 0, ...over }) as Workout;

const TUE = toUtcDayIndex("2026-11-10");
const desired = (workouts: Workout[], options: Partial<CalendarSyncOptions> = {}, blocks: TrainingBlock[] = []) =>
  desiredEvents({ learned: NO_LEARNED, workouts, blocks, exerciseTypes: [], options: { ...DEFAULT_SYNC_OPTIONS, ...options }, fromDay: TUE - 28, toDay: TUE + 7, today: TUE - 3 });

/** The events in the calendar after the app wrote `list`. */
const written = (list: DesiredEvent[]): ExistingEvent[] =>
  list.map((d, i) => ({ eventId: String(100 + i), begin: d.begin, end: d.end, allDay: d.allDay, title: d.title, location: d.location, description: d.description }));

describe("desiredEvents", () => {
  it("writes a timed session at its local time, as long as planned", () => {
    const [e] = desired([workout({ startTime: "18:30" })]);
    expect(e.allDay).toBe(false);
    expect(new Date(e.begin)).toEqual(new Date(2026, 10, 10, 18, 30));
    expect(new Date(e.end)).toEqual(new Date(2026, 10, 10, 20, 0));
    expect(e.title).toBe("Limit boulders");
  });

  it("writes a session with no time as an all-day event on UTC midnights", () => {
    const [e] = desired([workout({})]);
    expect(e.allDay).toBe(true);
    expect(e.begin).toBe(Date.UTC(2026, 10, 10));
    expect(e.end - e.begin).toBe(DAY_MS);
  });

  it("marks a done session and keeps it at the day it happened, or leaves it out when asked", () => {
    const done = workout({ status: "completed", date: "2026-11-11T19:00:00.000Z", startTime: "18:00", actualDuration: 120 });
    const [e] = desired([done]);
    expect(e.title).toBe("✓ Limit boulders");
    expect(new Date(e.begin)).toEqual(new Date(2026, 10, 11, 18, 0));
    expect(e.end - e.begin).toBe(120 * 60_000);
    expect(e.description).toContain("Status: done");
    expect(desired([done], { includeDone: false })).toEqual([]);
  });

  it("leaves out sessions outside the window, without a day, or listed twice", () => {
    expect(desired([workout({ weekId: "2026-W30" }), workout({ id: "x", dayOfWeek: undefined })])).toEqual([]);
    expect(desired([workout({}), workout({})])).toHaveLength(1);
  });

  it("describes phase, place, exercises and notes by the options", () => {
    const block = { id: "b", name: "Power", phaseId: "p", startDate: "2026-11-01", endDate: "2026-11-30" } as TrainingBlock;
    const w = workout({ location: "Gym", description: "Fresh fingers", logNotes: "Felt strong", status: "completed", date: "2026-11-10T18:00:00.000Z" });
    const [e] = desired([w], {}, [block]);
    expect(e.location).toBe("Gym");
    expect(e.description).toMatch(/^Phase: Power\nStatus: done\nDuration: 1h 30m\n/);
    expect(e.description).toContain("Fresh fingers");
    expect(e.description).not.toContain("Felt strong");
    const [f] = desired([w], { planNotes: false, howItWent: true }, [block]);
    expect(f.description).not.toContain("Fresh fingers");
    expect(f.description).toContain("How it went: Felt strong");
  });

  it("ends with a marker that names the session and changes with the content", () => {
    const [a] = desired([workout({ id: "prov:2026-W46:t1", startTime: "18:00" })]);
    const [b] = desired([workout({ id: "prov:2026-W46:t1", startTime: "19:00" })]);
    expect(readMarker(a.description)?.sessionId).toBe("prov:2026-W46:t1");
    expect(readMarker(a.description)?.written).not.toEqual(readMarker(b.description)?.written);
    const [c] = desired([workout({ id: "prov:2026-W46:t1", startTime: "18:00", location: "Gym" })]);
    expect(readMarker(a.description)?.hash).not.toBe(readMarker(c.description)?.hash);
  });
});

describe("readMarker", () => {
  it("ignores events the app did not write", () => {
    expect(readMarker(null)).toBeNull();
    expect(readMarker("Dentist")).toBeNull();
  });
});

describe("syncWindow", () => {
  it("runs from weeks back to weeks ahead of today", () => {
    expect(syncWindow(100, { weeksBack: 4, weeksAhead: 1 })).toEqual({ fromDay: 72, toDay: 107 });
  });

  it("reaches the whole plan for All, never closer than today", () => {
    expect(syncWindow(100, { weeksBack: ALL_WEEKS, weeksAhead: ALL_WEEKS }, { firstDay: 10, lastDay: 300 })).toEqual({ fromDay: 10, toDay: 300 });
    expect(syncWindow(100, { weeksBack: ALL_WEEKS, weeksAhead: ALL_WEEKS }, { firstDay: 120, lastDay: 90 })).toEqual({ fromDay: 100, toDay: 100 });
    expect(syncWindow(100, { weeksBack: ALL_WEEKS, weeksAhead: 1 }, null)).toEqual({ fromDay: 100, toDay: 107 });
  });
});

describe("planSpan", () => {
  it("covers stored sessions and phases", () => {
    const block = { startDate: "2026-12-01", endDate: "2027-02-28" };
    const done = workout({ status: "completed", date: "2025-03-04T18:00:00.000Z" });
    expect(planSpan([done], [block])).toEqual({ firstDay: toUtcDayIndex("2025-03-04"), lastDay: toUtcDayIndex("2027-02-28") });
    expect(planSpan([], [])).toBeNull();
  });
});

describe("reconcile", () => {
  const start = localMidnight(TUE - 28);

  it("inserts what is missing and leaves an up-to-date calendar alone", () => {
    const want = desired([workout({ startTime: "18:00" }), workout({ id: "w2", dayOfWeek: "Thursday" })]);
    expect(reconcile(want, [], start).inserts).toHaveLength(2);
    expect(reconcile(want, written(want), start)).toEqual({ inserts: [], updates: [], deletes: [], moves: [], conflicts: [] });
  });

  it("updates a changed session and puts back an event moved in the calendar app", () => {
    const before = desired([workout({ startTime: "18:00" })]);
    const after = desired([workout({ startTime: "19:00" })]);
    expect(reconcile(after, written(before), start).updates.map((u) => u.eventId)).toEqual(["100"]);
    const moved = written(before).map((e) => ({ ...e, begin: e.begin + 3_600_000, end: e.end + 3_600_000 }));
    expect(reconcile(before, moved, start).updates).toHaveLength(1);
  });

  it("deletes a removed session's event in or after the window, keeps older ones and never touches other events", () => {
    const old = { eventId: "1", begin: start - DAY_MS * 3, end: start - DAY_MS * 3 + 1, allDay: false, title: "x", location: null, description: "…\nBoulder Tracker session gone1 · abc" };
    const later = { ...old, eventId: "2", begin: start + DAY_MS * 50, description: "…\nBoulder Tracker session gone2 · abc" };
    const dentist = { ...old, eventId: "3", begin: start + DAY_MS, description: "Dentist" };
    expect(reconcile([], [old, later, dentist], start).deletes).toEqual(["2"]);
  });

  it("judges an all-day event by its day, not its UTC midnight", () => {
    const e = { eventId: "4", begin: (TUE - 28) * DAY_MS, end: (TUE - 27) * DAY_MS, allDay: true, title: "x", location: null, description: "Boulder Tracker session g · a" };
    expect(reconcile([], [e], start).deletes).toEqual(["4"]);
  });

  it("keeps one event when two were written for the same session", () => {
    const want = desired([workout({ startTime: "18:00" })]);
    const twice = [...written(want), { ...written(want)[0], eventId: "205" }];
    expect(reconcile(want, twice, start)).toEqual({ inserts: [], updates: [], deletes: ["205"], moves: [], conflicts: [] });
  });
});

describe("missed sessions", () => {
  const at = (today: number, options: Partial<CalendarSyncOptions> = {}) =>
    desiredEvents({ learned: NO_LEARNED, workouts: [workout({ startTime: "18:00" })], blocks: [], exerciseTypes: [], options: { ...DEFAULT_SYNC_OPTIONS, ...options }, fromDay: TUE - 28, toDay: TUE + 7, today });

  it("go once their day is over, unless kept", () => {
    expect(at(TUE)).toHaveLength(1);
    expect(at(TUE + 1)).toEqual([]);
    expect(at(TUE + 1, { keepMissed: true })).toHaveLength(1);
  });
});

describe("moves in the calendar", () => {
  const start = localMidnight(TUE - 28);
  const HOUR = 3_600_000;
  const [planned] = desired([workout({ startTime: "18:00" })]);
  const movedEvent = { ...written([planned])[0], begin: planned.begin + HOUR, end: planned.end + 2 * HOUR };

  it("records the written times in the marker", () => {
    expect(readMarker(planned.description)?.written).toEqual({ begin: planned.begin, end: planned.end, allDay: false });
  });

  it("are taken into the app when the session hasn't moved there", () => {
    const c = reconcile([planned], [movedEvent], start, true);
    expect(c.moves).toEqual([{ sessionId: "w1", begin: movedEvent.begin, end: movedEvent.end, allDay: false }]);
    expect(c.updates).toEqual([]);
    // Off: the event is put back.
    expect(reconcile([planned], [movedEvent], start, false).updates).toHaveLength(1);
  });

  it("lose to a move made in the app too", () => {
    const [movedInApp] = desired([workout({ startTime: "08:00" })]);
    const c = reconcile([movedInApp], [movedEvent], start, true);
    expect(c.moves).toEqual([]);
    expect(c.conflicts).toEqual(["w1"]);
    expect(c.updates[0].begin).toBe(movedInApp.begin);
  });

  it("refresh the marker once the app has the new time", () => {
    const [after] = desired([workout({ startTime: "19:00", plannedDuration: 120 })]);
    const c = reconcile([after], [movedEvent], start, true);
    expect(c.moves).toEqual([]);
    expect(c.updates).toHaveLength(1);
    expect(reconcile([after], written([after]), start, true)).toMatchObject({ updates: [], moves: [], inserts: [] });
  });

  it("put back a done session, and treat an event from before the times were recorded as unmoved", () => {
    const [done] = desired([workout({ status: "completed", date: "2026-11-10T18:00:00.000Z", startTime: "18:00" })]);
    expect(reconcile([done], [{ ...written([done])[0], begin: done.begin + HOUR }], start, true).updates).toHaveLength(1);
    const old = { ...movedEvent, description: "x\nBoulder Tracker session w1 · abc" };
    expect(reconcile([planned], [old], start, true)).toMatchObject({ moves: [], conflicts: [] });
  });

  it("work for an all-day event moved to another day", () => {
    const [allDay] = desired([workout({})]);
    const ev = { ...written([allDay])[0], begin: allDay.begin + DAY_MS, end: allDay.end + DAY_MS };
    expect(reconcile([allDay], [ev], start, true).moves).toEqual([{ sessionId: "w1", begin: ev.begin, end: ev.end, allDay: true }]);
    expect(reconcile([allDay], written([allDay]), start, true)).toMatchObject({ updates: [], moves: [] });
  });

  it("give the session's new day, time and length", () => {
    expect(moveTarget({ sessionId: "w1", begin: new Date(2026, 10, 12, 7, 30).getTime(), end: new Date(2026, 10, 12, 9, 0).getTime(), allDay: false }))
      .toEqual({ day: toUtcDayIndex("2026-11-12"), startMin: 450, minutes: 90 });
    expect(moveTarget({ sessionId: "w1", begin: Date.UTC(2026, 10, 13), end: Date.UTC(2026, 10, 14), allDay: true })).toEqual({ day: toUtcDayIndex("2026-11-13") });
  });
});

describe("updating from the first version (old markers, missed sessions in the calendar)", () => {
  it("removes past missed sessions, rewrites the rest once, and moves nothing", () => {
    const today = TUE + 2; // Thursday
    const missed = workout({ id: "m", startTime: "18:00" }); // Tuesday, not done
    const done = workout({ id: "d", status: "completed", date: "2026-11-09T18:00:00.000Z", startTime: "18:00", dayOfWeek: "Monday" });
    const ahead = workout({ id: "a", startTime: "18:00", dayOfWeek: "Saturday" });
    const args = { blocks: [], exerciseTypes: [], options: DEFAULT_SYNC_OPTIONS, fromDay: TUE - 28, toDay: TUE + 7 };
    // What the first version wrote: every session, markers without times.
    const before = desiredEvents({ learned: NO_LEARNED, ...args, workouts: [missed, done, ahead], today: TUE - 3, options: { ...DEFAULT_SYNC_OPTIONS, keepMissed: true } });
    const oldEvents = written(before).map((e) => ({ ...e, description: e.description!.replace(/ · [0-9a-z]+-[0-9a-z]+(\/a)?$/, "") }));
    const now = desiredEvents({ learned: NO_LEARNED, ...args, workouts: [missed, done, ahead], today });
    expect(now.map((e) => e.sessionId).sort()).toEqual(["a", "d"]);
    const c = reconcile(now, oldEvents, localMidnight(TUE - 28), true);
    const idOf = (sessionId: string) => oldEvents.find((e) => readMarker(e.description)?.sessionId === sessionId)!.eventId;
    expect(c.deletes).toEqual([idOf("m")]);
    expect(c.updates.map((u) => u.sessionId).sort()).toEqual(["a", "d"]);
    expect(c.moves).toEqual([]);
    expect(c.inserts).toEqual([]);
  });
});
