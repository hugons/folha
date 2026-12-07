<script>
  import { appState } from '$lib/stores/appState.svelte.js';
  import { fileList } from '$lib/stores/fileList.svelte.js';
  import { pickFolder } from '$lib/utils/files.js';
  import { invoke } from '@tauri-apps/api/core';
  import { tick } from 'svelte';
  import { toast } from '$lib/stores/toast.svelte.js';
  import { Folder, FolderPlus, Check, ChevronDown } from 'lucide-svelte';

  let open = $state(false);
  let menuStyle = $state('');
  /** @type {HTMLDivElement | undefined} */
  let rootEl = $state();
  /** @type {HTMLDivElement | undefined} */
  let menuEl = $state();

  /** @param {string | null} path */
  function folderName(path) {
    if (!path) return '';
    return path.split('/').filter(Boolean).pop() ?? path;
  }

  const currentName = $derived(folderName(appState.folderPath));
  const others = $derived(
    appState.recentFolders.filter((p) => p !== appState.folderPath).slice(0, 5)
  );

  function updateMenuPos() {
    if (!rootEl) return;
    const r = rootEl.getBoundingClientRect();
    const minWidth = Math.max(r.width, 300);
    menuStyle = `top: ${r.bottom + 6}px; left: ${r.left}px; min-width: ${minWidth}px;`;
  }

  /** @type {HTMLButtonElement | undefined} */
  let triggerEl = $state();

  function menuItems() {
    return /** @type {HTMLElement[]} */ ([...(menuEl?.querySelectorAll('[role="menuitem"]') ?? [])]);
  }

  /** @param {number} i */
  function focusItem(i) {
    const items = menuItems();
    if (items.length === 0) return;
    items[(i + items.length) % items.length].focus();
  }

  /** @param {'first' | 'last'} [where] */
  async function openMenu(where = 'first') {
    updateMenuPos();
    open = true;
    await tick();
    focusItem(where === 'first' ? 0 : -1);
  }

  function toggle() {
    if (open) close(true);
    else openMenu();
  }

  /** @param {boolean} [returnFocus] devolver o foco ao botão (teclado/Esc) */
  function close(returnFocus = false) {
    open = false;
    if (returnFocus) triggerEl?.focus();
  }

  /** @param {KeyboardEvent} ev */
  function handleTriggerKey(ev) {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      openMenu('first');
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      openMenu('last');
    }
  }

  /**
   * Navegação no menu (padrão ARIA menu button): ↑/↓, Home/End, Tab fecha.
   * @param {KeyboardEvent} ev
   */
  function handleMenuKey(ev) {
    const items = menuItems();
    const i = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      focusItem(i + 1);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      focusItem(i - 1);
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      focusItem(0);
    } else if (ev.key === 'End') {
      ev.preventDefault();
      focusItem(-1);
    } else if (ev.key === 'Tab') {
      close();
    }
  }

  /** @param {string} path */
  async function selectRecent(path) {
    close(true);
    if (path === appState.folderPath) return;
    try {
      await invoke('allow_folder_scope', { path });
      await appState.setFolder(path);
      await fileList.refresh(path);
    } catch (err) {
      console.error('Falha a abrir pasta recente:', err);
      toast.error(`A pasta "${folderName(path)}" já não está disponível. Saiu das recentes.`);
      await appState.removeRecent(path);
    }
  }

  async function chooseNew() {
    close(true);
    const path = await pickFolder();
    if (!path) return;
    await appState.setFolder(path);
    await fileList.refresh(path);
  }

  /** @param {MouseEvent} ev */
  function handleOutsideClick(ev) {
    if (!open) return;
    const target = /** @type {Node} */ (ev.target);
    if (rootEl?.contains(target)) return;
    if (menuEl?.contains(target)) return;
    close();
  }

  /** @param {KeyboardEvent} ev */
  function handleKey(ev) {
    if (open && ev.key === 'Escape') {
      ev.preventDefault();
      close(true);
    }
  }

  function handleResize() {
    if (open) updateMenuPos();
  }
</script>

<svelte:window
  onmousedown={handleOutsideClick}
  onkeydown={handleKey}
  onresize={handleResize}
  onscroll={handleResize}
/>

<div class="picker" bind:this={rootEl}>
  <button
    type="button"
    class="trigger"
    bind:this={triggerEl}
    onclick={toggle}
    onkeydown={handleTriggerKey}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-controls={open ? 'folder-menu' : undefined}
    aria-label={`Pasta: ${currentName || 'nenhuma'}. Mudar de pasta`}
    class:open
  >
    <span class="name">{currentName || 'Nenhuma pasta'}</span>
    <span class="chev"><ChevronDown size={14} /></span>
  </button>
</div>

{#if open}
  <div
    class="menu"
    id="folder-menu"
    role="menu"
    aria-label="Pastas"
    tabindex="-1"
    bind:this={menuEl}
    style={menuStyle}
    onkeydown={handleMenuKey}
  >
    {#if appState.folderPath}
      <button
        type="button"
        class="item current"
        role="menuitem"
        tabindex="-1"
        aria-current="true"
        onclick={() => close(true)}
      >
        <span class="icon"><Folder size={15} strokeWidth={1.6} /></span>
        <span class="label">
          <span class="n">{currentName}</span>
          <span class="p">{appState.folderPath}</span>
        </span>
        <span class="check"><Check size={14} strokeWidth={2} /></span>
      </button>
    {/if}

    {#if others.length > 0}
      <div class="sep-label" id="folder-menu-recent" aria-hidden="true">Recentes</div>
      {#each others as p (p)}
        <button
          type="button"
          class="item"
          role="menuitem"
          tabindex="-1"
          aria-describedby="folder-menu-recent"
          onclick={() => selectRecent(p)}
        >
          <span class="icon"><Folder size={15} strokeWidth={1.6} /></span>
          <span class="label">
            <span class="n">{folderName(p)}</span>
            <span class="p">{p}</span>
          </span>
        </button>
      {/each}
    {/if}

    <div class="sep" role="separator"></div>
    <button type="button" class="item action" role="menuitem" tabindex="-1" onclick={chooseNew}>
      <span class="icon"><FolderPlus size={15} strokeWidth={1.6} /></span>
      <span class="label">
        <span class="n">Escolher outra pasta…</span>
      </span>
    </button>
  </div>
{/if}

<style>
  .picker {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .trigger {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    background: var(--bg-desk-hover);
    border: 0;
    border-radius: var(--radius-md);
    font-family: inherit;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
    cursor: default;
    transition: background 0.12s ease;
  }
  .trigger:hover,
  .trigger.open {
    background: var(--bg-selected);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
    font-weight: 500;
  }

  .chev {
    flex-shrink: 0;
    display: inline-flex;
    opacity: 0.6;
  }

  .menu {
    position: fixed;
    background: var(--bg-dropdown);
    border: 1px solid var(--border-color);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-floating);
    padding: 6px;
    z-index: 200;
    font-size: 12px;
    max-width: calc(100vw - 16px);
  }

  .sep-label {
    padding: 8px 8px 4px;
    font-size: 10.5px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
  }

  .sep {
    height: 1px;
    margin: 4px 0;
    background: var(--border-color);
  }

  .item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    background: transparent;
    border: 0;
    border-radius: 6px;
    font-family: inherit;
    color: var(--text-primary);
    cursor: default;
    text-align: left;
    transition: background 0.1s ease;
  }
  .item:hover {
    background: var(--bg-hover);
  }

  .icon {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .label {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .n {
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .p {
    font-size: 11px;
    color: var(--text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .check {
    flex-shrink: 0;
    color: var(--text-primary);
  }

  .action .n {
    font-weight: 400;
    font-size: 14px;
  }
</style>
