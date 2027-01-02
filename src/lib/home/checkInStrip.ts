import { checkInsFor, isActive, issueState, TREND_LABELS } from "../pain/issues";
import type { PainIssue, PainLog } from "../types";

/** One open pain issue as a chip in Home's Check in strip. */
export interface PainChip {
  id: string;
  /** The issue's short name when it has one. */
  name: string;
  /** "2/10", "better", "12 days ago"; empty when nothing was ever logged for it. */
  note: string;
  /** Answered today: the chip is ticked and a tap opens the issue instead of asking. */
  answered: boolean;
  /** No check-in for `staleDays` or more: the question becomes "still an issue, or can it be closed?". */
  stale: boolean;
  daysSince: number;
}

/** The open issues, those still to answer first, the worst of them leading. */
export function painChips(issues: PainIssue[], logs: PainLog[], todayIso: string, staleDays: number): PainChip[] {
  return issues
    .filter((i) => isActive(i) && i.startDate <= todayIso)
    .map((issue) => {
      const st = issueState(issue, logs, todayIso);
      const today = checkInsFor(issue.id, logs).filter((l) => l.date.slice(0, 10) === todayIso).pop();
      const stale = !today && st.daysSinceCheckIn >= staleDays;
      const level = st.severity !== undefined ? `${st.severity}/10` : "";
      const chip: PainChip = {
        id: issue.id,
        name: issue.shortName?.trim() || issue.bodyPart,
        note: today ? (today.trend ? TREND_LABELS[today.trend].toLowerCase() : level) : stale ? `${st.daysSinceCheckIn} days ago` : level,
        answered: !!today,
        stale,
        daysSince: st.daysSinceCheckIn,
      };
      return { chip, severity: st.severity ?? 0 };
    })
    .sort((a, b) => Number(a.chip.answered) - Number(b.chip.answered) || b.severity - a.severity)
    .map((x) => x.chip);
}
