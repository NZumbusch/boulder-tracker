/**
 * A window too small for the full live session: a pop-up window over an audiobook, a split-screen half, a watch-sized
 * screen. The session and its timers then show only what is needed to keep going - the clock and the buttons to go on
 * (`MiniSession`, the circuit runner's mini layout). Tracked live, so resizing a pop-up window switches back and forth.
 *
 * A phone on its side (about 850 x 390) is not mini: it has the width for the full side-by-side layout.
 */
export const MINI_MAX_HEIGHT = 400;
export const MINI_MAX_WIDTH = 700;
/** Below this on either side a window is mini whatever the other side is (a narrow strip, a watch). */
export const MINI_ANY_SIDE = 300;

export function isMiniWindow(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false; // not laid out yet
  if (width < MINI_ANY_SIDE || height < MINI_ANY_SIDE) return true;
  return height < MINI_MAX_HEIGHT && width < MINI_MAX_WIDTH;
}

class MiniWindow {
  /** The full screens asked for anyway (the "full view" button in the compact view), while the window stays small. */
  showFull = $state(false);
  #small = $state(typeof window === "undefined" ? false : isMiniWindow(window.innerWidth, window.innerHeight));

  constructor() {
    if (typeof window === "undefined") return;
    const update = () => {
      this.#small = isMiniWindow(window.innerWidth, window.innerHeight);
      if (!this.#small) this.showFull = false; // the choice is for this small window; a big one starts afresh
    };
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
  }

  /** The window is small (whether or not the mini view is switched on - see `trainingState.miniSession`). */
  get small() {
    return this.#small;
  }
}

export const miniWindow = new MiniWindow();

/** Whether the compact view is on now: a small window, the setting on, and the full view not asked for. */
export function miniViewOn(settingOn: boolean): boolean {
  return settingOn && miniWindow.small && !miniWindow.showFull;
}
