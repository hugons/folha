<script>
  import { relativeDate } from '$lib/utils/dates.js';
  import { middleTruncate } from '$lib/utils/titles.js';
  import { Menu, MenuItem } from '@tauri-apps/api/menu';

  /**
   * @typedef {{ name: string, path: string, mtime: Date | null, title?: string }} FileEntry
   * @typedef {{
   *   file: FileEntry,
   *   active: boolean,
   *   editing: boolean,
   *   onSelect: (file: FileEntry) => void,
   *   onStartRename: (file: FileEntry) => void,
   *   onCommitRename: (file: FileEntry, newName: string, viaKeyboard?: boolean) => void,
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
  // Mostrar o H1 (distingue ficheiros com nomes parecidos); o nome do ficheiro
  // fica na linha de baixo, truncado ao meio, e completo no tooltip.
  const heading = $derived(file.title || displayName);

  $effect(() => {
    if (editing) {
      draftName = displayName;
      queueMicrotask(() => inputEl?.select());
    }
  });

  async function handleContextMenu(/** @type {Event} */ ev) {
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

  /**
   * Atalhos na linha do ficheiro:
   * F2 renomear, ⌘⌫ apagar, ⇧F10 menu de contexto, ↑/↓ navegar na lista.
   * @param {KeyboardEvent} ev
   */
  function handleRowKeydown(ev) {
    if (ev.key === 'F2') {
      ev.preventDefault();
      onStartRename(file);
    } else if (ev.key === 'Backspace' && ev.metaKey) {
      ev.preventDefault();
      onRequestDelete(file);
    } else if (ev.key === 'F10' && ev.shiftKey) {
      handleContextMenu(ev);
    } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const rows = /** @type {HTMLElement[]} */ ([
        ...document.querySelectorAll('.file-list button.row'),
      ]);
      const i = rows.indexOf(/** @type {HTMLElement} */ (ev.currentTarget));
      rows[ev.key === 'ArrowDown' ? i + 1 : i - 1]?.focus();
    }
  }

  function handleKeydown(/** @type {KeyboardEvent} */ ev) {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      onCommitRename(file, draftName, true);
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
      aria-label={`Novo nome para ${displayName}`}
      onkeydown={handleKeydown}
      onblur={() => onCommitRename(file, draftName)}
    />
  {:else}
    <button
      type="button"
      class="row"
      data-path={file.path}
      aria-current={active ? 'page' : undefined}
      aria-keyshortcuts="F2 Meta+Backspace Shift+F10"
      onclick={() => onSelect(file)}
      ondblclick={() => onStartRename(file)}
      onkeydown={handleRowKeydown}
      title={file.name}
    >
      <span class="name">{heading}</span>
      <span class="date">
        {relativeDate(file.mtime)}{#if file.title}<span class="sep">·</span><span class="fname">{middleTruncate(file.name, 26)}</span>{/if}
      </span>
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
    background: var(--bg-selected);
    box-shadow: var(--shadow-selected);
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
  .file-item:not(.is-active) .row:hover {
    background: var(--bg-hover);
  }
  .name {
    font-size: 13px;
    font-weight: 500;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .date {
    display: flex;
    min-width: 0;
    font-size: 11px;
    color: var(--text-secondary, #888);
    white-space: nowrap;
  }
  .date .sep {
    margin: 0 5px;
  }
  .fname {
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: ui-monospace, Menlo, monospace;
    font-size: 10.5px;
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
