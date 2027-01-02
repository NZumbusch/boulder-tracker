/**
 * Back navigation: the phone's back key (Android) and the browser's back
 * button both close whatever is on top - a sheet, a modal, a settings
 * page - and from any tab but Home, go to Home.
 *
 * The app has no router: screens and overlays are plain state. So each
 * thing that "back" should undo registers itself here while it is open,
 * and gets one browser-history entry for it. Back pops that entry, which
 * fires `popstate`, which calls the top registration's `close`. Closing
 * something from its own UI (an X, a Cancel) releases its registration and
 * steps history back by one to match, so history never fills with dead
 * entries.
 *
 * Entries are counted, not identified: what must stay true is "history
 * has exactly as many entries above the base as there are registrations".
 * A release's `history.back()` is asynchronous, and a `pushState` made
 * before it lands can cancel it (Chrome does), leaving history one entry
 * too high - or the back runs past the app's first entry later. So history
 * is only touched one operation at a time: a push or back waits for the
 * `popstate` of the back before it.
 *
 * On Android, history is not used at all. The hardware back key arrives
 * through `@capacitor/app`, and closes the top registration directly
 * (`installAndroidBack`); with nothing registered, back minimises the app
 * instead of closing it, so a running session survives. (The first version
 * routed the key into the WebView's history too - if the two ever fell
 * out of step, every press asked for a "back" the WebView didn't have and
 * the key did nothing at all, which is what a Samsung phone showed.)
 */
import { tick } from "svelte";
import { Capacitor } from "@capacitor/core";

interface Entry {
  close: () => unknown;
  /** Still open after its close ran (e.g. "discard changes?" answered No) - then it re-arms. */
  alive: () => boolean;
}

const stack: Entry[] = [];
/** popstate events we caused ourselves (releases), to be ignored. */
let ignorePops = 0;
let installed = false;
/** Native app: the back key closes entries directly, and history is left alone. */
let nativeMode = Capacitor.isNativePlatform();

function hasWindow(): boolean {
  return typeof window !== "undefined" && typeof window.history !== "undefined";
}

/** Longest to wait for the `popstate` of a back we asked for, in case the browser never sends one. */
const BACK_TIMEOUT_MS = 400;
/** History operations still to run, in order; `running` while one is in flight. */
const queue: (() => Promise<void> | void)[] = [];
let running = false;
/** Resolves the back in flight when its `popstate` arrives. */
let backArrived: (() => void) | null = null;

function enqueue(op: () => Promise<void> | void) {
  queue.push(op);
  if (!running) drain();
}

/** Runs the queue; a push is done at once, a back holds the rest until its popstate. */
function drain() {
  running = true;
  while (queue.length > 0) {
    const pending = queue.shift()!();
    if (pending) {
      void pending.then(drain);
      return;
    }
  }
  running = false;
}

function stepBack(): Promise<void> {
  return new Promise((resolve) => {
    ignorePops++;
    const timer = setTimeout(() => {
      if (backArrived === finish) {
        backArrived = null;
        ignorePops = Math.max(0, ignorePops - 1);
        resolve();
      }
    }, BACK_TIMEOUT_MS);
    const finish = () => {
      clearTimeout(timer);
      backArrived = null;
      resolve();
    };
    backArrived = finish;
    window.history.back();
  });
}

function pushEntry(entry: Entry) {
  stack.push(entry);
  if (!nativeMode) enqueue(() => window.history.pushState({ backDepth: stack.length }, ""));
}

async function onPopState() {
  if (ignorePops > 0) {
    ignorePops--;
    backArrived?.();
    return;
  }
  const entry = stack.pop();
  if (!entry) return;
  await entry.close();
  await tick();
  if (entry.alive()) pushEntry(entry);
}

function install() {
  if (installed || !hasWindow() || nativeMode) return;
  installed = true;
  window.addEventListener("popstate", () => void onPopState());
}

/** How many things back can still close. */
export function backDepth(): number {
  return stack.length;
}

/**
 * Registers something back should close. Returns its release: call it when
 * the thing closes by other means (it is a no-op once back has closed it).
 */
export function registerBack(close: () => unknown, alive: () => boolean = () => false): () => void {
  if (!hasWindow()) return () => {};
  install();
  const entry: Entry = { close, alive };
  pushEntry(entry);
  return () => {
    const i = stack.indexOf(entry);
    if (i === -1) return;
    stack.splice(i, 1);
    if (nativeMode) return;
    enqueue(stepBack);
  };
}

/**
 * Component helper: while `active()` is true, back runs `close`. Call it
 * from a component's script. For an overlay that only exists while open,
 * `active` is simply `() => true` - unmounting releases it.
 *
 * `active` should read a stable boolean (a `$derived` flag, not an object):
 * the registration is renewed whenever what it reads changes.
 */
export function backWhile(active: () => boolean, close: () => unknown) {
  $effect(() => {
    if (!active()) return;
    let mounted = true;
    const release = registerBack(close, () => mounted && active());
    return () => {
      mounted = false;
      release();
    };
  });
}

/**
 * Closes the top registration, as the back key does in the native app.
 * Returns false when there was nothing to close.
 */
export async function closeTop(): Promise<boolean> {
  const entry = stack.pop();
  if (!entry) return false;
  await entry.close();
  await tick();
  if (entry.alive()) pushEntry(entry);
  return true;
}

/**
 * Steps back once, as the back key or the browser's back button would: on the web through history (so the entry and
 * the registration go together, and `popstate` closes the top), in the native app by closing the top directly.
 * Returns false when there was nothing to close. Escape uses this (`lib/ui/dialogLayer`).
 */
export async function goBack(): Promise<boolean> {
  if (stack.length === 0) return false;
  if (nativeMode) return closeTop();
  window.history.back();
  return true;
}

let closing = false;

/**
 * Android: the hardware back key closes the top registration directly. At
 * the root (nothing open, on Home) it minimises rather than exits, so the
 * app - and a live session - keep running in the background, as Android
 * apps do. Presses while a close is still running are ignored, so a double
 * tap can't skip past a "discard changes?" question.
 */
export async function installAndroidBack() {
  if (!Capacitor.isNativePlatform()) return;
  const { App } = await import("@capacitor/app");
  await App.addListener("backButton", async () => {
    if (closing) return;
    closing = true;
    try {
      if (!(await closeTop())) void App.minimizeApp();
    } finally {
      closing = false;
    }
  });
}

/** Test hook: forget everything (the module is a singleton). */
export function _resetBackStackForTests(native = false) {
  stack.length = 0;
  ignorePops = 0;
  queue.length = 0;
  running = false;
  backArrived = null;
  installed = false;
  nativeMode = native;
  closing = false;
}
