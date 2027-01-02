import type { LearnedDurations } from "../planning/sessionDuration";
import { DEFAULT_CHANGEOVER_MIN, type AutoStartMode } from "./phases";

/**
 * What a live session runs by, from Settings -> Live sessions and your past sessions. The session store reads it
 * through the function it is given (`trainingState.sessionSettings`), so it always follows Settings; nothing keeps
 * a copy in step.
 */
export interface SessionSettings {
  /** The planned changeover between exercises when a session doesn't set its own. */
  changeoverMin: number;
  /** Start the next exercise: 0 never (Start by hand), 1 after the changeover, 2 right away. */
  autoStart: AutoStartMode;
  /** End the warm-up by itself once its planned minutes are used up. */
  autoEndWarmup: boolean;
  /** How long each exercise type takes you (`learnedDurationsFrom`), for the time estimates. */
  learned: LearnedDurations;
}

/** Nothing set and nothing learned: the store's settings until it is given its own, and in tests. */
export const DEFAULT_SESSION_SETTINGS: SessionSettings = Object.freeze({
  changeoverMin: DEFAULT_CHANGEOVER_MIN,
  autoStart: 1,
  autoEndWarmup: false,
  learned: new Map<string, number>(),
});

/** The Settings value of "Start the next exercise", as a mode. */
export const autoStartMode = (value: number): AutoStartMode => Math.min(2, Math.max(0, Math.round(value))) as AutoStartMode;
