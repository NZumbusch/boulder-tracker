<script lang="ts">
  /** The latest completed sessions and outdoor sends. */
  import { trainingState } from '../../../../lib/state.svelte';
  import type { Workout } from '../../../../lib/types';
  import { sessionDay } from '../../../../lib/planning/sessionDay';
  import { isoOfDay } from '../../../../lib/planning/planB';
  import { sessionDuration } from '../../../../lib/planning/sessionDuration';
  import { recentActivity as buildRecentActivity } from '../../../../lib/activity/recentActivity';
  import { joinParts, G } from '../format';
  import { RATING_AXES } from '../../../../lib/constants';
  import ListRow from '../../../common/ListRow.svelte';
  import FatigueLetters from '../../../common/FatigueLetters.svelte';
  import { formatDay, formatMinutes } from '../../../../lib/format';

  let { onLeave }: { /** Called before another screen opens, so the sheet closes. */ onLeave: () => void } = $props();

  const ITEMS = 10;
  /** The day it happened (lib/planning/sessionDay), like every other list. */
  const dayOf = (w: Workout) => { const day = sessionDay(w); return day === null ? undefined : formatDay(isoOfDay(day), { weekday: 'short' }); };
  const recentActivity = $derived(
    buildRecentActivity(trainingState.completedWorkouts, trainingState.outdoorAscents, ITEMS, true),
  );
</script>

  <div class="divide-y divide-border">
    {#each recentActivity as item}
      {#if item.kind === 'workout'}
        {@const workout = item.workout}
        {@const rated = RATING_AXES.some((a) => workout[a.key] !== undefined)}
        <ListRow
          title={workout.notes || 'Session'}
          meta={joinParts(
            dayOf(workout),
            formatMinutes(sessionDuration(workout, trainingState.learnedDurations)),
          )}
          value={Math.round(workout.loadFactor || 0)}
          valueHint="load"
          onclick={() => { onLeave(); trainingState.openInHistory(workout.id); }}
        >
          <!-- The area ratings as History shows them: the same letters and colours (F7 A7 C6 W6). -->
          {#snippet detailExtra()}{#if rated}<FatigueLetters ratings={workout} />{/if}{/snippet}
        </ListRow>
      {:else}
        {@const ascent = item.ascent}
        <ListRow
          title={ascent.name || 'Outdoor send'}
          meta={joinParts(formatDay(ascent.date, { weekday: 'short' }), ascent.style, ascent.crag)}
          onclick={() => { onLeave(); trainingState.openSends(); }}
          value={G(ascent.grade)}
          valueHint="send"
        />
      {/if}
    {:else}
      <div class="flex items-center justify-between gap-3 py-2">
        <p class="text-caption text-content-subtle">No completed sessions yet.</p>
        <button onclick={() => { onLeave(); trainingState.navigate('add'); }} class="btn btn-secondary shrink-0">Log a session</button>
      </div>
    {/each}
  </div>
