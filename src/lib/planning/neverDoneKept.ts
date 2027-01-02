/**
 * "Keep as it is" on a never-done session (`neverDone.ts`): how long its run was when you said so, per session. The
 * line stays away until it has been missed four more times. Remembered on this device only.
 */
export const NEVER_DONE_KEPT_KEY = "bt.neverDoneKept";

type Store = Pick<Storage, "getItem" | "setItem">;
function browserStore(): Store | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function loadNeverDoneKept(store: Store | undefined = browserStore()): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(store?.getItem(NEVER_DONE_KEPT_KEY) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter((e): e is [string, number] => typeof e[1] === "number"));
  } catch {
    return {};
  }
}

export function saveNeverDoneKept(kept: Record<string, number>, store: Store | undefined = browserStore()): void {
  try {
    store?.setItem(NEVER_DONE_KEPT_KEY, JSON.stringify(kept));
  } catch {
    /* it just shows again */
  }
}
