<script>
  import { PanelLeft, Search, ArrowLeft, Check, FileCode } from 'lucide-svelte';

  /**
   * Barra no topo da folha: mostrar/esconder ficheiros, onde estou
   * (pasta / ficheiro), estado de gravação e ações do documento.
   * @type {{
   *   fileName?: string | null,
   *   folderName?: string | null,
   *   dirty?: boolean,
   *   sidebarCollapsed?: boolean,
   *   onToggleSidebar?: () => void,
   *   onBack?: () => void,
   *   onFind?: () => void,
   *   rawMode?: boolean,
   *   onToggleRaw?: () => void,
   *   onDragStart?: (ev: MouseEvent) => void,
   *   onToggleMaximize?: (ev: MouseEvent) => void,
   * }}
   */
  let {
    fileName = null,
    folderName = null,
    dirty = false,
    sidebarCollapsed = false,
    onToggleSidebar,
    onBack,
    onFind,
    rawMode = false,
    onToggleRaw,
    onDragStart,
    onToggleMaximize,
  } = $props();

  // Ao passar de "a guardar" para "guardado", o ✓ desenha-se uma vez.
  let justSaved = $state(false);
  let wasDirty = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let flashTimer;
  $effect(() => {
    const d = dirty;
    if (wasDirty && !d) {
      justSaved = true;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => (justSaved = false), 700);
    }
    wasDirty = d;
  });
  $effect(() => () => clearTimeout(flashTimer));
</script>

<header
  class="top-bar"
  class:inset={sidebarCollapsed || !onToggleSidebar}
  role="presentation"
  onmousedown={onDragStart}
  ondblclick={onToggleMaximize}
>
  <div class="side left">
    {#if onBack}
      <button type="button" class="ic" title="Voltar" aria-label="Voltar" onclick={onBack}>
        <ArrowLeft />
      </button>
    {/if}
    {#if onToggleSidebar}
      <button
        type="button"
        class="ic"
        title={sidebarCollapsed ? 'Mostrar ficheiros (⌘\\)' : 'Esconder ficheiros (⌘\\)'}
        aria-label={sidebarCollapsed ? 'Mostrar ficheiros' : 'Esconder ficheiros'}
        aria-keyshortcuts="Meta+\"
        aria-expanded={!sidebarCollapsed}
        onclick={onToggleSidebar}
      >
        <PanelLeft />
      </button>
    {/if}
  </div>

  {#if fileName}
    <div class="crumb" title={fileName}>
      {#if folderName}<span class="folder">{folderName}</span><span class="slash">/</span>{/if}
      <span class="file">{fileName}</span>
      <span
        class="save-state"
        class:dirty
        class:just-saved={justSaved}
        role="status"
        aria-live="polite"
      >
        {#if dirty}
          <i class="dot" aria-hidden="true"></i>A guardar…
        {:else}
          <Check />Guardado
        {/if}
      </span>
    </div>
  {:else}
    <div class="crumb"></div>
  {/if}

  <div class="side right">
    {#if onToggleRaw}
      <button
        type="button"
        class="ic"
        class:is-active={rawMode}
        title={rawMode ? 'Vista formatada' : 'Markdown puro'}
        aria-label="Markdown puro"
        aria-pressed={rawMode}
        onclick={onToggleRaw}
      >
        <FileCode />
      </button>
    {/if}
    {#if onFind}
      <button
        type="button"
        class="ic"
        title="Pesquisar (⌘F)"
        aria-label="Pesquisar"
        aria-keyshortcuts="Meta+F"
        onclick={onFind}
      >
        <Search />
      </button>
    {/if}
  </div>
</header>

<style>
  .top-bar {
    position: relative;
    z-index: 45; /* acima da zona de drag global (.top-drag, z 40) */
    flex-shrink: 0;
    height: 44px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    font-family: var(--font-ui);
    user-select: none;
    -webkit-user-select: none;
    transition: padding 0.32s cubic-bezier(0.3, 0.7, 0.2, 1);
  }
  /* Sem sidebar, os semáforos caem dentro da folha: abrir espaço. */
  .top-bar.inset {
    padding-left: 76px;
  }
  .side {
    display: flex;
    gap: 2px;
    min-width: 64px;
  }
  .side.right {
    justify-content: flex-end;
  }
  .crumb {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    font-size: 12.5px;
    color: var(--text-primary);
  }
  .folder,
  .slash {
    color: var(--text-secondary);
    white-space: nowrap;
  }
  .folder {
    max-width: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .file {
    font-weight: 500;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .save-state {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: 4px;
    font-size: 11.5px;
    color: var(--text-secondary);
    white-space: nowrap;
  }
  .save-state :global(svg) {
    width: 13px;
    height: 13px;
    stroke-width: 2.2;
    color: #34c759;
  }
  .dot {
    width: 6px;
    height: 6px;
    margin: 0 3px;
    border-radius: 50%;
    background: #ff9f0a;
  }
  .ic {
    width: 28px;
    height: 28px;
    display: inline-grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--text-secondary);
    cursor: default;
    transition: background 0.12s ease, color 0.12s ease;
  }
  .ic:hover,
  .ic.is-active {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .ic.is-active {
    background: var(--bg-active);
  }
  /* lucide-svelte 1.0.1 não aplica `size` em Svelte 5: forçar por CSS. */
  .ic :global(svg) {
    width: 16px;
    height: 16px;
    stroke-width: 1.75;
  }
</style>
