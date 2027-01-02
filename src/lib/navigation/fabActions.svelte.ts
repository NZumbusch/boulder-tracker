/**
 * What the + does where it is context-aware. The Plan screen owns "add a session on the selected day" (it knows the
 * day) and registers it here while it is shown, with the name the button then has; the + itself lives in the app shell.
 */
class FabActions {
  addToPlan = $state<(() => void) | null>(null);
  /** "Add a session on Friday". */
  planLabel = $state<string | null>(null);
}

export const fabActions = new FabActions();
