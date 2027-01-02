import type { PhaseDef, TrainingBlock } from "../types";
import type { PhaseWeek } from "../format";
import { blockWeekIds, getDominantBlockForWeek } from "./trainingBlocks";

/**
 * Where a week sits in the phase that counts for it (D22): the phase's name (its kind, else the block's own name),
 * the week's number in it and how many weeks it has - "Power wk 2/4" in `formatWeekLabel`. Null outside any phase.
 */
export function phaseWeekOf(blocks: TrainingBlock[], phaseDefs: readonly PhaseDef[], weekId: string): PhaseWeek | null {
  const block = getDominantBlockForWeek(blocks, weekId);
  if (!block) return null;
  const weeks = blockWeekIds(block);
  const index = weeks.indexOf(weekId);
  if (index < 0) return null;
  const name = phaseDefs.find((p) => p.id === block.phaseId)?.name || block.name;
  return { name, week: index + 1, of: weeks.length };
}
