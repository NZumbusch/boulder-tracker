import { describe, it, expect } from "vitest";
import { startKind } from "./startable";

// 2026-W51: Monday 14 Dec ... Sunday 20 Dec.
const w = (dayOfWeek: string, extra: Record<string, unknown> = {}) => ({ status: "planned" as const, date: null, weekId: "2026-W51", dayOfWeek: dayOfWeek as any, ...extra });

describe("startKind", () => {
  const today = "2026-12-16"; // Wednesday
  it("start on its day, later, or with no day", () => {
    expect(startKind(w("Wednesday"), today, 1)).toBe("start");
    expect(startKind(w("Friday"), today, 1)).toBe("start");
    expect(startKind({ status: "planned", date: null, weekId: "2026-W51" }, today, 1)).toBe("start");
  });
  it("catch up for the given days after its day, then nothing (missed)", () => {
    expect(startKind(w("Tuesday"), today, 1)).toBe("catchUp");
    expect(startKind(w("Monday"), today, 1)).toBeNull();
    expect(startKind(w("Monday"), today, 2)).toBe("catchUp");
    expect(startKind(w("Tuesday"), today, 0)).toBeNull();
    expect(startKind(w("Monday", { weekId: "2026-W40" }), today, 30)).toBeNull();
  });
  it("never for a done session or the Plan B side not chosen", () => {
    expect(startKind(w("Friday", { status: "completed" }), today, 1)).toBeNull();
    expect(startKind(w("Wednesday", { planB: { side: "A", active: false, decided: true } }), today, 1)).toBeNull();
    // Undecided: both sides can still be started.
    expect(startKind(w("Wednesday", { planB: { side: "A", active: false, decided: false } }), today, 1)).toBe("start");
  });
});
