import type { HabitDef } from "../types";

/** One-tap starters for the empty Habits card and the editor: common habits for a climber, already typed. */
export const HABIT_PRESETS: Omit<HabitDef, "id" | "order">[] = [
  { name: "Creatine", kind: "check", group: "Supplements" },
  { name: "Protein", kind: "amount", unit: "g", target: 140, group: "Food" },
  { name: "Water", kind: "count", unit: "glasses", target: 8, group: "Food" },
  { name: "Vegetables", kind: "count", unit: "servings", target: 3, group: "Food" },
  { name: "Stretching", kind: "check", group: "Recovery" },
  { name: "Energy", kind: "scale", group: "How I feel" },
  { name: "Alcohol", kind: "count", unit: "drinks", target: 1, direction: "atMost", group: "Food" },
];
