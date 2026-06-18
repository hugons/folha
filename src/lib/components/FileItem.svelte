<script>
  import { relativeDate } from '$lib/utils/dates.js';
  import { Menu, MenuItem } from '@tauri-apps/api/menu';

  /**
   * @typedef {{ name: string, path: string, mtime: Date | null }} FileEntry
   * @typedef {{
   *   file: FileEntry,
   *   active: boolean,
   *   editing: boolean,
   *   onSelect: (file: FileEntry) => void,
   *   onStartRename: (file: FileEntry) => void,
   *   onCommitRename: (file: FileEntry, newName: string) => void,
   *   onCancelRename: () => void,
   *   onRequestDelete: (file: FileEntry) => void
   * }} Props
   */

  /** @type {Props} */
  let {
    file,
    active,
    editing,
    onSelect,
    onStartRename,
    onCommitRename,
    onCancelRename,
    onRequestDelete,
  } = $props();

  let draftName = $state('');
  /** @type {HTMLInputElement | undefined} */
  let inputEl = $state();

  const displayName = $derived(file.name.replace(/\.(md|html?)$/i, ''));

  $effect(() => {
    if (editing) {
      draftName = displayName;
      queueMicrotask(() => inputEl?.select());
    }
  });

  async function handleContextMenu(/** @type {MouseEvent} */ ev) {
    ev.preventDefault();
    const renameItem = await MenuItem.new({
      text: 'Renomear',
      action: () => onStartRename(file),
    });
    const deleteItem = await MenuItem.new({
      text: 'Apagar',
      action: () => onRequestDelete(file),
    });
    const menu = await Menu.new({ items: [renameItem, deleteItem] });
    await menu.popup();
  }

  function handleKeydown(/** @type {KeyboardEvent} */ ev) {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      onCommitRename(file, draftName);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      onCancelRename();
    }
  }
</script>

<li
  class="file-item"
  class:is-active={active}
  oncontextmenu={handleContextMenu}
>
  {#if editing}
    <input
      bind:this={inputEl}
      bind:value={draftName}
      onkeydown={handleKeydown}
      onblur={() => onCommitRename(file, draftName)}
    />
  {:else}
    <button
      type="button"
      class="row"
      onclick={() => onSelect(file)}
      ondblclick={() => onStartRename(file)}
    >
      <span class="name">{displayName}</span>
      <span class="date">{relativeDate(file.mtime)}</span>
    </button>
  {/if}
</li>

<style>
  .file-item {
    list-style: none;
    padding: 0;
    margin: 0 8px;
    border-radius: 6px;
  }
  .file-item.is-active {
    background: #dad887;
    color: #36656b;
  }
  .file-item.is-active .date {
    color: #36656b;
    opacity: 0.72;
  }
  .row {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 7px 10px;
    background: transparent;
    border: 0;
    border-radius: 6px;
    text-align: left;
    font-family: inherit;
    color: inherit;
    cursor: default;
    transition: background 0.12s ease;
  }
  .row:hover:not(.is-active *) {
    background: #ebeeeb;
  }
  .name {
    font-size: 13px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .date {
    font-size: 11px;
    color: var(--text-secondary, #888);
  }
  input {
    width: calc(100% - 20px);
    margin: 4px 10px;
    padding: 4px 6px;
    font-size: 13px;
    font-family: inherit;
    border: 1px solid var(--accent-color, AccentColor);
    border-radius: 4px;
    outline: none;
  }
</style>
