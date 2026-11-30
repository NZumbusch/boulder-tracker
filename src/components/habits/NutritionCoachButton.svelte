<script lang="ts">
  /** Opens the AI Coach on its Food mode (habits, goals and meal plans through the usual paste and review). */
  import Icon from '@iconify/svelte';
  let open = $state(false);
</script>

<button type="button" class="btn btn-secondary w-full" onclick={() => (open = true)}>
  <Icon icon="ic:baseline-auto-awesome" class="text-lg" /> Plan it with the AI coach
</button>
{#if open}
  {#await import('../plan/AICoachModal.svelte') then { default: AICoachModal }}
    <AICoachModal initialMode="nutrition" onClose={() => (open = false)} />
  {/await}
{/if}
