import { describe, it, expect } from "vitest";
import { buildDoc, initLedger, mergeDoc, trackTable, type Ledger } from "./merge";

/** Drive sync on the 3.40 tables: two phones logging habits, food and goals. */
const TABLES = ["habitDefs", "habitEntries", "goalSets", "foodNotes", "mealPlans"] as const;
type Db = Record<string, unknown[]>;

function device(id: string, tables: Db, ledger?: Ledger) {
  return { id, tables: structuredClone(tables), ledger: ledger ?? initLedger(tables, TABLES, id), lastSyncAt: 0, synced: false };
}
type Device = ReturnType<typeof device>;
function edit(dev: Device, now: number, fn: (db: Db) => void) {
  fn(dev.tables);
  for (const t of TABLES) trackTable(dev.ledger, t, dev.tables[t], now, dev.id);
}
function pull(dev: Device, other: Device, now: number) {
  const doc = buildDoc(other.tables, other.ledger, TABLES, { deviceId: other.id, deviceName: other.id, writtenAt: now, exportVersion: "3.40" });
  const r = mergeDoc(dev.tables, dev.ledger, structuredClone(doc), TABLES, { lastSyncAt: dev.lastSyncAt, firstSync: !dev.synced, now });
  dev.lastSyncAt = now;
  dev.synced = true;
  return r;
}

const base: Db = {
  habitDefs: [{ id: "cr", name: "Creatine", kind: "check", order: 0 }, { id: "wa", name: "Water", kind: "count", target: 8, order: 1 }],
  habitEntries: [], goalSets: [], foodNotes: [], mealPlans: [],
};
const entry = (habitId: string, date: string, value: number) => ({ id: `${habitId}:${date}`, habitId, date, value });

describe("syncing habits, goals and food", () => {
  it("joins what two phones logged on different habits and days", () => {
    const phone = device("phone", base);
    const tab = device("tab", base);
    pull(tab, phone, 1); pull(phone, tab, 1);
    edit(phone, 10, (db) => { db.habitEntries.push(entry("cr", "2026-11-30", 1)); db.foodNotes.push({ id: "2026-11-30", date: "2026-11-30", text: "oats" }); });
    edit(tab, 11, (db) => { db.habitEntries.push(entry("wa", "2026-11-30", 5)); db.habitEntries.push(entry("cr", "2026-11-29", 1)); });
    pull(phone, tab, 20);
    pull(tab, phone, 21);
    for (const d of [phone, tab]) {
      expect((d.tables.habitEntries as { id: string }[]).map((e) => e.id).sort()).toEqual(["cr:2026-11-29", "cr:2026-11-30", "wa:2026-11-30"]);
      expect(d.tables.foodNotes).toHaveLength(1);
    }
  });

  it("one habit's day is one record: the later change wins, never two values", () => {
    const phone = device("phone", base);
    const tab = device("tab", base);
    pull(tab, phone, 1); pull(phone, tab, 1);
    edit(phone, 10, (db) => { db.habitEntries.push(entry("wa", "2026-11-30", 3)); });
    pull(tab, phone, 12);
    edit(tab, 15, (db) => { db.habitEntries = db.habitEntries.map((e: any) => (e.id === "wa:2026-11-30" ? { ...e, value: 6 } : e)); });
    pull(phone, tab, 20);
    expect(phone.tables.habitEntries).toEqual([entry("wa", "2026-11-30", 6)]);
  });

  it("a cleared day (an entry removed) stays cleared on the other phone", () => {
    const phone = device("phone", base);
    const tab = device("tab", base);
    pull(tab, phone, 1); pull(phone, tab, 1);
    edit(phone, 10, (db) => { db.habitEntries.push(entry("cr", "2026-11-30", 1)); });
    pull(tab, phone, 12);
    expect(tab.tables.habitEntries).toHaveLength(1);
    edit(tab, 15, (db) => { db.habitEntries = []; });
    pull(phone, tab, 20);
    expect(phone.tables.habitEntries).toEqual([]);
  });

  it("goal sets and meal plans merge by id; an archived habit arrives archived", () => {
    const phone = device("phone", base);
    const tab = device("tab", base);
    pull(tab, phone, 1); pull(phone, tab, 1);
    edit(phone, 10, (db) => { db.goalSets.push({ id: "global", weight: { kind: "rate", kgPerWeek: 0.25 } }); });
    edit(tab, 11, (db) => {
      db.goalSets.push({ id: "phase:hyp", phaseId: "hyp", habitTargets: { wa: 10 } });
      db.mealPlans.push({ id: "global:rest", dayType: "rest", meals: [] });
      db.habitDefs = db.habitDefs.map((h: any) => (h.id === "cr" ? { ...h, archived: true } : h));
    });
    pull(phone, tab, 20);
    expect((phone.tables.goalSets as { id: string }[]).map((g) => g.id).sort()).toEqual(["global", "phase:hyp"]);
    expect(phone.tables.mealPlans).toHaveLength(1);
    expect((phone.tables.habitDefs as any[]).find((h) => h.id === "cr").archived).toBe(true);
  });
});
