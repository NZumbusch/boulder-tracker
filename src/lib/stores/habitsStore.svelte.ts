import { storage } from '../storage';
import type { FoodNote, GoalSet, HabitDef, HabitEntry, MealPlan } from '../types';

/**
 * Habits, standing goals, food notes and meal plans (data 3.40, `lib/habits/`).
 * Writes go straight to storage and reload only this store - a tap on a habit
 * should not reload the whole app.
 */
export class HabitsStore {
  habitDefs = $state<HabitDef[]>([]);
  /** Raw: a year of ten habits is thousands of rows, replaced whole on every load. */
  habitEntries = $state.raw<HabitEntry[]>([]);
  goalSets = $state<GoalSet[]>([]);
  foodNotes = $state.raw<FoodNote[]>([]);
  mealPlans = $state<MealPlan[]>([]);

  async load() {
    const [defs, entries, goals, food, meals] = await Promise.all([
      storage.getHabitDefs(),
      storage.getHabitEntries(),
      storage.getGoalSets(),
      storage.getFoodNotes(),
      storage.getMealPlans(),
    ]);
    this.habitDefs = defs;
    this.habitEntries = entries.slice();
    this.goalSets = goals;
    this.foodNotes = food.slice();
    this.mealPlans = meals;
  }

  async saveHabitDefs(defs: HabitDef[]) { await storage.saveHabitDefs(defs); await this.load(); }
  async setEntry(habitId: string, date: string, value: number | undefined) { await storage.setHabitEntry(habitId, date, value); await this.load(); }
  async saveGoalSet(set: GoalSet) { await storage.saveGoalSet(set); await this.load(); }
  async deleteGoalSet(id: string) { await storage.deleteGoalSet(id); await this.load(); }
  async saveFoodNote(date: string, text: string) { await storage.saveFoodNote(date, text); await this.load(); }
  async saveMealPlan(plan: MealPlan) { await storage.saveMealPlan(plan); await this.load(); }
  async deleteMealPlan(id: string) { await storage.deleteMealPlan(id); await this.load(); }
}
