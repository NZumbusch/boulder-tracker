# Bodyweight trend, habits, goals and the Nutrition coach

Started 2026-11-30. Goal: make bodyweight useful for long-term goals (e.g. gaining in a hypertrophy phase) and track supplements, food and other daily habits, **without** becoming a calorie-counting app.

## Decisions (Nathan's survey, 2026-11-30)

| Question | Decision |
| --- | --- |
| Habits on Home | Their own compact card ("Today"): tap-to-toggle chips grouped by category, an "n/m done" summary, collapsible. The Metrics card stays for the 3-4 recovery numbers. The whole feature is optional (off until habits exist / the card is hidden). |
| Habit types | Yes/no, counter with target (+1 taps), amount with target (typed number), scale 1-5. **Must feel polished and minimal**: picking a type shows only the fields it needs; saving a value is one tap for yes/no and counters, a small inline field for amounts, five dots for scales. |
| Goals | One global standing goal set (bodyweight rate or target, habit targets) **plus per-phase overrides** (a hypertrophy phase: +0.4 kg/week, 160 g protein). |
| AI | One shared change-set format. A separate **Nutrition coach** entry point (weight trend, phase, adherence, food notes → habits, targets, weight goal, meal plan). The **plan coach can also change nutrition and habit goals**, because it already works with phases. |
| Who edits habits | Settings → Habits (add, reorder, group, archive), the pencil on the Home card (same sheet), **and both AI coaches**. |
| Data | Proper tables, data version 3.39 → **3.40** (every device updates before Drive sync resumes). |
| Meals | A free-text food note per day plus a simple meal plan per day type (training / rest / trip), filled in by the AI or by hand. No food database, no calories unless the user makes a habit of them. |
| Rollout | In steps, each tested and committed on its own; pushed only when Nathan says. |

## Steps

1. **Bodyweight trend + rate** (no data change). A smoothed trend (exponentially smoothed, Hacker's Diet style, alpha 0.1 per day, gaps interpolated by day) under the raw weigh-ins, range chips 4 w / 3 m / 1 y / all, and one line "+0.28 kg/week over the last 4 weeks". Pure logic in `lib/analytics/weightTrend.ts`.
2. **Habits + goals (3.40)**: `HabitDef` (id, name, kind, unit, target, group, order, archived), `HabitEntry` (habitId, date, value), `NutritionGoals` (global; bodyweight rate or target-by-date; per-habit target). Habit card on Home, editor sheet, Settings page, goal band on the weight chart, "on track / a bit fast" line.
3. **Phase overrides + plan coach**: phases carry optional goal overrides; `goalsOnDay(day)` resolves the one that applies; the change set gains habit and goal entries; the plan coach prompt documents them.
4. **Nutrition coach + meals**: food note per day, meal plan per day type, a separate copy-paste prompt sharing the change set and the review/undo flow.

## Judgment calls

- Step 1 smooths with an exponential moving average rather than a 7-day mean: it reacts the same on sparse weigh-ins and is what weight apps (Libra, Happy Scale) use. The rate is a least-squares slope over the trend in the chosen window, so one heavy day can't flip it.
- The rate line needs at least 2 weeks of span and 4 weigh-ins in the window; otherwise it says how many more are needed.

## Progress log

- 2026-11-30: plan written. Step 1 done: `lib/analytics/weightTrend.ts` (tested), the Bodyweight sheet charts raw weigh-ins as dots and the trend as a line with 4 w / 3 m / 1 y / All chips (default 3 m, not remembered) and the rate line; tap or arrow keys read a weigh-in. Checked headless (light and dark, 150 days of seeded weigh-ins); not on a phone.
