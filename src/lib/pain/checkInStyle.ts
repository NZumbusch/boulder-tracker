import type { PainTrend } from "../types";

/**
 * The look of a pain check-in button (Gone / Better / Same / Worse). Idle, all four look alike: a tinted "Gone" read as
 * already chosen (finding #12 of the UX review). Only the chosen one is filled, in its own colour, with a ring.
 */
const IDLE = "text-content-muted border-border-strong hover:bg-surface-elevated/60";
const CHOSEN: Record<PainTrend, string> = {
  gone: "text-success border-success bg-success/15 ring-2 ring-success",
  better: "text-success border-success bg-success/15 ring-2 ring-success",
  same: "text-content border-content-muted bg-surface-elevated ring-2 ring-content-muted",
  worse: "text-danger border-danger bg-danger/10 ring-2 ring-danger",
};

export function checkInButtonClass(trend: PainTrend, chosen: PainTrend | null | undefined): string {
  return chosen === trend ? CHOSEN[trend] : IDLE;
}
