/**
 * The screen's one + (D7): the floating button and the bottom bar's middle button share what a tap does, and the small
 * menu a hold opens above them (log · add to the plan · record a test · timer). What a tap does per screen is
 * `fabFor`; the menu itself is drawn once, by `PlusMenu.svelte`.
 */
import { longPress } from "../ui/longPress";
import { trainingState } from "../state.svelte";
import { openQuickTimerSheet } from "../timer/quickTimer.svelte";
import { openWorkout } from "../workoutModal.svelte";
import { blankPlannedSession } from "../planning/newSession";
import { dayNameOf } from "../planning/calendarEvents";
import { toUtcDayIndex, weekIdOfIso } from "../dateUtils";
import { generateId } from "../utils";
import { fabActions } from "./fabActions.svelte";
import { fabFor, plusMenu, type PlusRow } from "./navItems";

class Plus {
  /** The button the menu stands above, while it is open. */
  anchor = $state<DOMRect | null>(null);
  /** The row under a finger that is still down from the hold: lifting there picks it. */
  hot = $state<PlusRow["id"] | null>(null);
  /** The "Record a test" sheet the menu opens. */
  testOpen = $state(false);

  readonly action = $derived(fabFor(trainingState.view, { sessionRunning: trainingState.isSessionActive, inEditor: !!trainingState.planBEditing }));
  readonly rows = $derived(plusMenu({ sessionRunning: trainingState.isSessionActive, inEditor: !!trainingState.planBEditing }));
  /** What a tap does, for the button's name. */
  readonly label = $derived(this.action === "add-to-plan" ? (fabActions.planLabel ?? "Add a session to the plan") : "Log");

  tap() {
    // The finger that opened the menu is still on the button when it lifts: that is not a tap on it.
    if (this.anchor) return;
    if (this.action === "add-to-plan" && fabActions.addToPlan) fabActions.addToPlan();
    else trainingState.navigate("add");
  }

  close() {
    this.anchor = null;
    this.hot = null;
  }

  choose(id: PlusRow["id"]) {
    this.close();
    if (id === "log") trainingState.navigate("add");
    else if (id === "timer") openQuickTimerSheet();
    else if (id === "test") this.testOpen = true;
    else if (fabActions.addToPlan) fabActions.addToPlan();
    else {
      // From any other screen: today. The editor can move it.
      const today = trainingState.todayIso;
      openWorkout(blankPlannedSession(generateId(), weekIdOfIso(today), dayNameOf(toUtcDayIndex(today))), "edit", true);
    }
  }
}

export const plus = new Plus();

const rowAt = (t: Touch): PlusRow["id"] | null =>
  ((document.elementFromPoint(t.clientX, t.clientY)?.closest<HTMLElement>("[data-plus-row]")?.dataset.plusRow as PlusRow["id"] | undefined) ?? null);

/**
 * Hold (or right-click, or the Menu key) on a + for its menu. The finger may stay down: slide to a row and lift to pick
 * it. Lifting on the button leaves the menu open for a tap.
 */
export function holdForMenu(node: HTMLElement) {
  let touching = false;
  const open = () => {
    if (plus.rows.length === 0) return;
    plus.hot = null;
    plus.anchor = node.getBoundingClientRect();
  };
  const start = () => (touching = true);
  const move = (e: TouchEvent) => {
    if (touching && plus.anchor && e.touches.length) plus.hot = rowAt(e.touches[0]);
  };
  const end = (e: TouchEvent) => {
    if (touching && plus.anchor && e.type === "touchend" && plus.hot) plus.choose(plus.hot);
    touching = false;
    plus.hot = null;
  };
  const press = longPress(node, open);
  node.addEventListener("touchstart", start, { passive: true });
  node.addEventListener("touchmove", move, { passive: true });
  node.addEventListener("touchend", end, { passive: true });
  node.addEventListener("touchcancel", end, { passive: true });
  return {
    destroy() {
      press.destroy();
      node.removeEventListener("touchstart", start);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", end);
    },
  };
}
