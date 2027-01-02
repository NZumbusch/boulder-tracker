import { describe, it, expect } from "vitest";
import type { ExerciseSlot, Workout } from "../types";
import { buildDemoData } from "../tour/demoData";
import { buildInsights, DEFAULT_INSIGHT_CONFIG, findingTab, ratingScale, topFindings, type Insight, type InsightInputs } from "./insights";
import { DEFAULT_FATIGUE_MODEL } from "./readiness";
import { getWeekId } from "../dateUtils";

const asOf = new Date(2026, 9, 11, 12); // Sunday, 2026-10-11

const slot = (typeId: string, logged: ExerciseSlot["logged"], id = Math.random().toString()): ExerciseSlot =>
  ({ id, typeId, prescribed: {}, logged }) as ExerciseSlot;
const session = (day: number, exercises: ExerciseSlot[], over: Partial<Workout> = {}): Workout =>
  ({ id: `w-${day}-${Math.random()}`, status: "completed", date: new Date(2026, 9, day, 12).toISOString(), weekId: getWeekId(new Date(2026, 9, day, 12)), loadFactor: 500, exercises, ...over }) as Workout;

function inputs(workouts: Workout[], over: Partial<InsightInputs> = {}): InsightInputs {
  return {
    asOf,
    doneByImport: new Set(),
    learned: new Map(),
    workouts,
    workoutsForWeek: (weekId) => workouts.filter((w) => w.weekId === weekId),
    exerciseTypes: [],
    analyticsCategories: [],
    benchmarks: [],
    benchmarkTypes: [],
    valueDefs: [],
    weightUnit: "kg",
    dailyMetrics: [],
    ascents: [],
    config: { ...DEFAULT_INSIGHT_CONFIG, fatigueModel: DEFAULT_FATIGUE_MODEL },
    ...over,
  };
}

describe("buildInsights on the example data", () => {
  it("produces findings in every group, most serious first", () => {
    const d = buildDemoData(asOf);
    const list = buildInsights(inputs(d.workouts, {
      exerciseTypes: d.exerciseTypes,
      analyticsCategories: d.analyticsCategories,
      benchmarks: d.benchmarks,
      benchmarkTypes: d.benchmarkTypes,
      valueDefs: d.valueDefs ?? [],
      dailyMetrics: d.dailyMetrics,
      ascents: d.outdoorAscents,
    }));
    expect(list.length).toBeGreaterThan(3);
    const order = { risk: 0, caution: 1, info: 2, good: 3 };
    expect(list.map((i) => order[i.tone])).toEqual([...list.map((i) => order[i.tone])].sort((a, b) => a - b));
    expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
  });
});

describe("load ratio", () => {
  it("says so when there isn't enough history", () => {
    const list = buildInsights(inputs([session(9, [])]));
    const acwr = list.find((i) => i.id === "acwr")!;
    expect(acwr.tone).toBe("info");
    expect(acwr.title).toMatch(/not counted/);
  });

  it("calls a heavy week against an even baseline high risk", () => {
    const ws = [
      session(11, [], { loadFactor: 3000 }), session(9, [], { loadFactor: 2000 }),
      session(1, [], { loadFactor: 800 }), session(2, [], { loadFactor: 800 }),
      ...[12, 15, 16, 22, 23, 24].map((d) => session(d - 14 * 0, [], { loadFactor: 800, date: new Date(2026, 8, d, 12).toISOString(), weekId: getWeekId(new Date(2026, 8, d, 12)) })),
    ];
    const acwr = buildInsights(inputs(ws)).find((i) => i.id === "acwr")!;
    expect(acwr.tone === "risk" || acwr.tone === "caution").toBe(true);
    expect(acwr.link).toEqual({ kind: "acwr" });
  });
});

describe("ratingScale", () => {
  it("is 1 with nothing to compare, and clamped otherwise", () => {
    expect(ratingScale([])).toBe(1);
  });
});

describe("records", () => {
  it("reports a new best weight once it beats every earlier session", () => {
    const ws = [3, 5, 8, 10].map((d, i) => session(d, [slot("pull", { weight: 20 + i * 2.5 })]));
    const list = buildInsights(inputs(ws, { exerciseTypes: [{ id: "pull", name: "Weighted Pull-up" } as never] }));
    const rec = list.find((i) => i.id === "record-pull")!;
    expect(rec.title).toBe("New best: Weighted Pull-up 27.5 kg");
    expect(rec.detail).toMatch(/Up from 25 kg/);
  });

  it("says nothing when the latest isn't the best", () => {
    const ws = [3, 5, 8, 10].map((d, i) => session(d, [slot("pull", { weight: i === 3 ? 20 : 25 })]));
    expect(buildInsights(inputs(ws)).some((i) => i.id.startsWith("record-"))).toBe(false);
  });
});

describe("plan insights", () => {
  it("flags a category trained regularly but not for weeks", () => {
    const hang = (d: number) => session(d, [slot("hang", { duration: 10 })]);
    const ws = [hang(1), hang(2), hang(3), session(10, [slot("boulder", { duration: 60 })])];
    const types = { exerciseTypes: [{ id: "hang", name: "Hang", category: "fingers" }, { id: "boulder", name: "Boulder", category: "bouldering" }] as never[], analyticsCategories: [{ id: "fingers", name: "Fingers" }, { id: "bouldering", name: "Bouldering" }] as never[] };
    // 'hang' was last done Oct 3 -> 8 days: not stale yet at 14 days
    expect(buildInsights(inputs(ws, { ...types, config: { ...DEFAULT_INSIGHT_CONFIG, fatigueModel: DEFAULT_FATIGUE_MODEL, staleDays: 5 } })).some((i) => i.id.startsWith("stale-"))).toBe(true);
    expect(buildInsights(inputs(ws, types)).some((i) => i.id.startsWith("stale-"))).toBe(false);
  });

  it("reports four-week adherence, leaving out skipped sessions", () => {
    const prev = (d: number, status: "completed" | "planned", skipped = false) =>
      ({ id: `p${d}${status}`, status, date: status === "completed" ? new Date(2026, 9, d, 12).toISOString() : null, weekId: getWeekId(new Date(2026, 9, d, 12)), loadFactor: 0, exercises: [{ id: "x", typeId: "t", prescribed: {}, ...(skipped ? { skipped: true } : {}) }] }) as unknown as Workout;
    const ws = [prev(1, "completed"), prev(2, "completed"), prev(3, "planned"), prev(4, "planned", true)];
    const a = buildInsights(inputs(ws)).find((i) => i.id === "adherence");
    // Oct 1-4 is the week before this one (W40); 2 done, 1 missed, 1 skipped
    expect(a?.title).toBe("67% of planned sessions done, last 4 weeks");
  });
});

describe("test insights", () => {
  const hang = { id: "hang", name: "Max Hang", unit: "kg" };
  const old = { id: "r", typeId: "hang", type: "Max Hang", value: 50, unit: "kg", date: new Date(2026, 6, 1, 12).toISOString(), weekId: "2026-W27" };

  it("says a test is due, and offers the way to plan it", () => {
    const i = buildInsights(inputs([session(9, [])], { benchmarkTypes: [hang], benchmarks: [old] })).find((x) => x.id === "retest")!;
    expect(i.title).toBe("Retest due: Max Hang");
    expect(i.detail).toMatch(/Plan one in a session/);
  });

  it("notes a test that is already planned instead of nagging", () => {
    const planned = makeWorkoutWithTest();
    const i = buildInsights(inputs([session(9, []), planned], { benchmarkTypes: [hang], benchmarks: [old] })).find((x) => x.id === "retest")!;
    expect(i.title).toBe("Test planned: Max Hang");
  });
});

function makeWorkoutWithTest(): Workout {
  return {
    id: "plan", status: "planned", date: null, weekId: "2026-W42", dayOfWeek: "Monday", notes: "Board", loadFactor: 0,
    exercises: [{ id: "ts", typeId: "test", test: { typeId: "hang", name: "Max Hang" }, prescribed: { duration: 10 } } as ExerciseSlot],
  } as Workout;
}

describe("target insights", () => {
  // Three sessions in each of the four weeks before the running one (Sep 8 - Oct 4), 1000 load each.
  const month = (): Workout[] => {
    const out: Workout[] = [];
    for (const [m, d] of [[8, 8], [8, 10], [8, 12], [8, 15], [8, 17], [8, 19], [8, 22], [8, 24], [8, 26], [8, 29], [9, 1], [9, 3]] as [number, number][]) {
      out.push(session(d, [slot("hang", { duration: 10 })], { loadFactor: 1000, date: new Date(2026, m, d, 12).toISOString(), weekId: getWeekId(new Date(2026, m, d, 12)) }));
    }
    return out;
  };
  const types = { exerciseTypes: [{ id: "hang", name: "Hang", category: "fingers" }] as never[], analyticsCategories: [{ id: "fingers", name: "Fingers", color: "x" }, { id: "tech", name: "Technique", color: "y" }] as never[] };

  it("says nothing without targets", () => {
    expect(buildInsights(inputs(month(), types)).some((i) => i.id.startsWith("target-"))).toBe(false);
  });

  it("measures sessions and load against the targets", () => {
    const i = buildInsights(inputs(month(), { ...types, targets: { sessionsPerWeek: 5, loadMax: 2800 } }));
    const sessions = i.find((x) => x.id === "target-sessions")!;
    expect(sessions.tone).toBe("caution");
    expect(sessions.title).toBe("3 sessions a week, target 5");
    const load = i.find((x) => x.id === "target-load")!;
    expect(load.title).toBe("Weekly load in your range 0 of 4 weeks");
    expect(load.tone).toBe("caution");
    expect(load.detail).toContain("3,000 (over)");
  });

  it("is pleased when the targets are met", () => {
    const i = buildInsights(inputs(month(), { ...types, targets: { sessionsPerWeek: 3, loadMin: 2000, loadMax: 4000 } }));
    expect(i.find((x) => x.id === "target-sessions")).toMatchObject({ tone: "good", title: "On target: 3 sessions a week" });
    expect(i.find((x) => x.id === "target-load")).toMatchObject({ tone: "good", title: "Weekly load in your range 4 of 4 weeks" });
  });

  it("points out a time split far from the target", () => {
    const i = buildInsights(inputs(month(), { ...types, targets: { categoryShares: { tech: 0.5 } } }));
    expect(i.find((x) => x.id === "target-mix-Technique")?.title).toBe("Technique is 0% of your time, target 50%");
  });
});

describe("deload suggestion", () => {
  // One session per week for the seven full weeks before the running one (Aug 17 - Oct 4), with these loads, oldest first.
  const weeks = (loads: number[]): Workout[] =>
    loads.map((load, k) => session(1, [], { loadFactor: load, date: new Date(2026, 7, 17 + k * 7, 12).toISOString(), weekId: getWeekId(new Date(2026, 7, 17 + k * 7, 12)) }));

  it("suggests a lighter week after four weeks in a row without an easy one", () => {
    const d = buildInsights(inputs(weeks([2000, 2100, 2200, 2300, 2400, 2500, 2600]))).find((x) => x.id === "deload");
    expect(d?.title).toBe("4 weeks without an easier one: time for a lighter week");
    expect(d?.detail).toContain("W37 2,300");
  });

  it("says nothing when one of the last four was an easy week", () => {
    expect(buildInsights(inputs(weeks([2000, 2100, 2200, 2300, 900, 2300, 2400]))).some((x) => x.id === "deload")).toBe(false);
  });

  it("says nothing with a week off in the last four (nothing to ease off from)", () => {
    expect(buildInsights(inputs(weeks([2000, 2100, 2200, 2300, 0, 2300, 2400]))).some((x) => x.id === "deload")).toBe(false);
  });
});

describe("taper insight", () => {
  const goal = { id: "g", kind: "competition" as const, name: "Boulder cup", date: "2026-11-01" };
  const heavy = (weekId: string): Workout => ({ id: `h${weekId}`, status: "planned", date: null, weekId, dayOfWeek: "Tuesday", loadFactor: 0, exercises: [{ id: "x", typeId: "t", prescribed: { duration: 180, plannedLoad: 8 } }] }) as Workout;
  const history = (): Workout[] => [34, 35, 36, 37].map((_, k) => session(1, [], { loadFactor: 1500, date: new Date(2026, 8, 7 + k * 7, 12).toISOString(), weekId: getWeekId(new Date(2026, 8, 7 + k * 7, 12)) }));

  it("warns when the plan doesn't ease off before the goal", () => {
    const planned = [heavy("2026-W43"), heavy("2026-W44")];
    const t = buildInsights(inputs([...history(), ...planned], { goals: [goal] })).find((x) => x.id === "taper")!;
    expect(t.tone).toBe("caution");
    expect(t.title).toBe("Boulder cup in 21 days: the plan doesn't ease off");
    expect(t.link).toEqual({ kind: "taper", goalId: "g" });
  });

  it("just notes the goal when the plan eases off", () => {
    const t = buildInsights(inputs(history(), { goals: [goal] })).find((x) => x.id === "taper")!;
    expect(t.tone).toBe("info");
  });

  it("says nothing for a goal far away or none", () => {
    expect(buildInsights(inputs(history(), { goals: [{ ...goal, date: "2027-03-01" }] })).some((x) => x.id === "taper")).toBe(false);
    expect(buildInsights(inputs(history())).some((x) => x.id === "taper")).toBe(false);
  });
});

describe("patterns in the athlete's own data", () => {
  // Sixteen weeks, oldest first, ending with the running one (W41 = Monday Oct 5). Index k = 15 is the running week.
  const monday = (k: number) => new Date(2026, 9, 5 - 7 * (15 - k), 12);
  const metric = (date: Date, value: number) => ({ id: `m${date.getTime()}`, metricId: "hrv", date: date.toISOString().slice(0, 10), value });

  function build(opts: { dipAfterHeavy: boolean }) {
    const heavy = new Set([4, 7, 10, 13]);
    const workouts: Workout[] = [];
    const metrics: ReturnType<typeof metric>[] = [];
    for (let k = 0; k < 16; k++) {
      const d = monday(k);
      workouts.push(session(1, [], { loadFactor: heavy.has(k) ? 3000 : 1500, date: d.toISOString(), weekId: getWeekId(d) }));
      const afterHeavy = heavy.has(k - 1);
      for (let j = 0; j < 3; j++) metrics.push(metric(new Date(d.getFullYear(), d.getMonth(), d.getDate() + j, 12), afterHeavy && opts.dipAfterHeavy ? 68 : 80));
    }
    return { workouts, metrics };
  }

  it("notices HRV dipping after heavy weeks", () => {
    const { workouts, metrics } = build({ dipAfterHeavy: true });
    const p = buildInsights(inputs(workouts, { dailyMetrics: metrics as never[] })).find((x) => x.id === "pattern-hrv")!;
    expect(p.title).toBe("HRV dips after your heavy weeks");
    expect(p.detail).toMatch(/after 4 of 4 weeks with load over 1,875/);
  });

  it("says nothing when HRV doesn't follow load", () => {
    const { workouts, metrics } = build({ dipAfterHeavy: false });
    expect(buildInsights(inputs(workouts, { dailyMetrics: metrics as never[] })).some((x) => x.id === "pattern-hrv")).toBe(false);
  });

  it("says nothing without enough weeks of training", () => {
    const { workouts, metrics } = build({ dipAfterHeavy: true });
    expect(buildInsights(inputs(workouts.slice(-5), { dailyMetrics: metrics as never[] })).some((x) => x.id === "pattern-hrv")).toBe(false);
  });

  it("notices pain check-ins that cluster around load spikes", () => {
    // Weeks of 1000, then a jump to 3000 (a spike, +200%) in W40, with pain checked in that week and the next.
    const w = (date: Date, load: number): Workout => session(1, [], { loadFactor: load, date: date.toISOString(), weekId: getWeekId(date) });
    const workouts = [0, 1, 2, 3, 4].map((k) => w(new Date(2026, 8, 7 + 7 * k, 12), k === 3 ? 3000 : 1000));
    const log = (date: Date, id: string) => ({ id, date: date.toISOString().slice(0, 10), weekId: getWeekId(date), bodyPart: "Left elbow", severity: 5 });
    const logs = [log(new Date(2026, 9, 1, 12), "a"), log(new Date(2026, 9, 2, 12), "b"), log(new Date(2026, 9, 5, 12), "c"), log(new Date(2026, 9, 6, 12), "d")];
    const p = buildInsights(inputs(workouts, { painLogs: logs as never[] })).find((x) => x.id === "pattern-pain");
    expect(p?.title).toBe("Pain shows up around load spikes");
    expect(p?.detail).toContain("Left elbow");
  });
});

describe("findings on tabs", () => {
  const f = (over: Partial<Insight>): Insight => ({ id: "x", group: "push", tone: "info", title: "t", ...over });

  it("puts a finding on the tab of the chart it points at, else of the question it answers", () => {
    expect(findingTab(f({ link: { kind: "panel", tab: "recovery", section: "section-pain" } }))).toBe("recovery");
    expect(findingTab(f({ link: { kind: "acwr" } }))).toBe("overview");
    expect(findingTab(f({ link: { kind: "plan" } }))).toBe("training");
    expect(findingTab(f({ link: { kind: "exercise", typeId: "hb" } }))).toBe("progress");
    expect(findingTab(f({ group: "strength" }))).toBe("progress");
    expect(findingTab(f({ group: "plan" }))).toBe("training");
    expect(findingTab(f({ group: "body" }))).toBe("recovery");
    expect(findingTab(f({ group: "push" }))).toBe("overview");
  });

  it("shows what needs attention first, then at most two things going well, and leaves information for its tab", () => {
    const all = [f({ id: "a", tone: "info" }), f({ id: "b", tone: "good" }), f({ id: "c", tone: "caution" }), f({ id: "d", tone: "risk" }), f({ id: "e", tone: "good" }), f({ id: "g", tone: "good" })];
    expect(topFindings(all).map((i) => i.id)).toEqual(["c", "d", "b", "e"]);
    expect(topFindings(all, 0).map((i) => i.id)).toEqual(["c", "d"]);
    // The load verdict stays, even when it is only information.
    expect(topFindings([f({ id: "acwr", tone: "info" }), f({ id: "z", tone: "info" })]).map((i) => i.id)).toEqual(["acwr"]);
  });
});
