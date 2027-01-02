<script lang="ts">
  /**
   * Read/edit sheet for one free-text note - a week's `WeekNote`, a phase's `notes` or a goal's. Shared by Plan and
   * Home so both open the same thing. A note opens to read (paragraphs, lists and headings, see `lib/notes/noteBlocks`)
   * with Edit under it; an empty one opens straight to edit. Editing takes the full sheet height, so a long note is
   * not worked on through a five-line window. Saving blank text deletes the note (the callers' save paths treat blank
   * as "no note"), which is also what "Clear note" in the "…" menu does.
   *
   * Lines an AI import added start with "AI: " (`appendAINote`); they're plain text here, editable like everything
   * else - the prefix is only a marker of where they came from.
   */
  import { tick } from 'svelte';
  import Icon from '@iconify/svelte';
  import Sheet from '../ui/Sheet.svelte';
  import ChoiceSheet from '../workout/ChoiceSheet.svelte';
  import { showConfirm } from '../../lib/utils';
  import { noteBlocks, type Span } from '../../lib/notes/noteBlocks';

  let { title, subtitle, text, placeholder = 'Anything worth remembering about this…', onSave, onClose }: {
    title: string;
    subtitle?: string;
    text: string;
    placeholder?: string;
    onSave: (text: string) => Promise<void> | void;
    onClose: () => void;
  } = $props();

  // Seeded once from the note as it was when the sheet opened.
  // svelte-ignore state_referenced_locally
  let draft = $state(text);
  // svelte-ignore state_referenced_locally
  let mode = $state<'read' | 'edit'>(text.trim() ? 'read' : 'edit');
  let saving = $state(false);
  let menuOpen = $state(false);
  let field: HTMLTextAreaElement | undefined = $state();
  const changed = $derived(draft.trim() !== text.trim());
  const blocks = $derived(noteBlocks(text));

  async function edit() {
    draft = text;
    mode = 'edit';
    await tick();
    field?.focus();
  }

  /** Cancel while editing: back to reading the note (asking first when there is typing to lose), or shut when there is none. */
  async function cancel() {
    if (changed && !(await showConfirm('Discard changes?', 'Your changes will be lost.', { ok: 'Discard', cancel: 'Keep editing' }))) return;
    if (!text.trim()) return onClose();
    draft = text;
    mode = 'read';
  }

  async function save(value: string) {
    saving = true;
    try {
      await onSave(value);
      onClose();
    } finally {
      saving = false;
    }
  }
</script>

{#snippet spans(list: Span[])}{#each list as s}{#if s.bold}<strong class="font-bold text-content">{s.text}</strong>{:else}{s.text}{/if}{/each}{/snippet}

<Sheet {title} {subtitle} icon="ic:outline-sticky-note-2" {onClose} dirty={mode === 'edit' && changed && !saving} tall={mode === 'edit'}>
  {#snippet headerExtra()}
    {#if text.trim()}
      <button type="button" onclick={() => menuOpen = true} class="btn-icon" aria-label="More for this note" aria-haspopup="dialog">
        <Icon icon="ic:baseline-more-horiz" class="text-xl" />
      </button>
    {/if}
  {/snippet}

  {#if mode === 'read'}
    <div class="space-y-3 text-body text-content-muted leading-relaxed break-words">
      {#each blocks as b}
        {#if b.kind === 'h'}
          <p class="text-label font-bold text-content pt-1">{@render spans(b.spans)}</p>
        {:else if b.kind === 'p'}
          <p class="whitespace-pre-wrap">{@render spans(b.spans)}</p>
        {:else if b.kind === 'ul'}
          <ul class="list-disc pl-5 space-y-1 marker:text-content-subtle">
            {#each b.items as item}<li>{@render spans(item)}</li>{/each}
          </ul>
        {:else}
          <ol class="list-decimal pl-5 space-y-1 marker:text-content-subtle">
            {#each b.items as item}<li>{@render spans(item)}</li>{/each}
          </ol>
        {/if}
      {/each}
    </div>
  {:else}
    <!-- Opens ready to type only after Edit (an autofocus on a new, empty note would raise the keyboard uninvited). -->
    <textarea
      bind:this={field}
      bind:value={draft}
      {placeholder}
      rows="7"
      aria-label={title}
      class="field leading-relaxed resize-none flex-1 min-h-40"
    ></textarea>
  {/if}

  {#snippet footer()}
    {#if mode === 'read'}
      <button onclick={edit} class="btn btn-primary flex-1"><Icon icon="ic:baseline-edit" class="text-base" /> Edit</button>
    {:else}
      <button onclick={() => save(draft)} disabled={saving || !changed} class="btn btn-primary flex-1">Save</button>
      <button onclick={cancel} class="btn btn-secondary">Cancel</button>
    {/if}
  {/snippet}
</Sheet>

{#if menuOpen}
  <ChoiceSheet
    {title}
    choices={[{ id: 'clear', label: 'Clear note', description: 'Deletes the text; it cannot be brought back', icon: 'ic:baseline-delete-outline', tone: 'danger' }]}
    onChoose={(id) => { menuOpen = false; if (id === 'clear') void save(''); }}
    onCancel={() => (menuOpen = false)}
  />
{/if}
