<script>
  import { onMount } from 'svelte';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { getCurrentWebview } from '@tauri-apps/api/webview';
  import { invoke } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import { watch } from '@tauri-apps/plugin-fs';
  import { PanelLeftClose, PanelLeftOpen, ArrowLeft } from 'lucide-svelte';
  import Welcome from '$lib/components/Welcome.svelte';
  import Sidebar from '$lib/components/Sidebar.svelte';
  import Editor from '$lib/components/Editor.svelte';
  import HtmlEditor from '$lib/components/HtmlEditor.svelte';
  import Toolbar from '$lib/components/Toolbar.svelte';
  import FindBar from '$lib/components/FindBar.svelte';
  import {
    appState,
    ZOOM_MIN,
    ZOOM_MAX,
    ZOOM_STEP,
  } from '$lib/stores/appState.svelte.js';
  import { fileList } from '$lib/stores/fileList.svelte.js';
  import { pickFolder } from '$lib/utils/files.js';
  import { flushAll, checkExternalAll } from '$lib/utils/openDocs.js';
  import { toast } from '$lib/stores/toast.svelte.js';
  import Toast from '$lib/components/Toast.svelte';
  import {
    findInTextarea,
    replaceInTextarea,
    replaceAllInTextarea,
    findInWindow,
    replaceSelection,
    replaceAllInElement,
    replaceAllInEditor,
    findInEditor,
    replaceInEditor,
  } from '$lib/utils/find.js';

  /** @type {import('@tiptap/core').Editor | null} */
  let editor = $state(null);

  let lastExternalPath = '';
  let lastExternalAt = 0;

  /** @param {string | null | undefined} p */
  function isHtmlFile(p) {
    return !!p && /\.html?$/i.test(p);
  }

  /** @param {string} path */
  async function openExternalFile(path) {
    if (!path) return;
    const now = Date.now();
    if (path === lastExternalPath && now - lastExternalAt < 1000) return;
    lastExternalPath = path;
    lastExternalAt = now;
    try {
      await invoke('allow_file_scope', { path });
      appState.externalFile = path;
    } catch (err) {
      console.error('Falha a abrir ficheiro externo:', err);
      toast.error('Não foi possível abrir o ficheiro.');
    }
  }

  function handleBackFromExternal() {
    appState.externalFile = null;
  }

  onMount(() => {
    /** @type {(() => void) | null} */
    let unlistenOpen = null;
    /** @type {(() => void)[]} */
    const unlisteners = [];
    let cancelled = false;

    (async () => {
      // Fechar a janela: gravar o que estiver pendente e sair (é uma app de
      // janela única). O Tauri aguarda este handler antes de fechar.
      const unClose = await getCurrentWindow().onCloseRequested(async () => {
        await flushAll();
        await invoke('exit_app');
      });
      // ⌘Q: o Rust adia a saída, pede-nos para gravar e depois sai.
      const unExit = await listen('app-exit-requested', async () => {
        await flushAll();
        await invoke('exit_app');
      });
      // Ao voltar à janela, ver se o ficheiro aberto mudou fora do Folha.
      const unFocus = await getCurrentWindow().onFocusChanged(({ payload }) => {
        if (payload) checkExternalAll();
      });
      const extra = [unClose, unExit, unFocus];
      if (cancelled) extra.forEach((u) => u());
      else unlisteners.push(...extra);

      try {
        const saved = await appState.loadSavedFolder();
        if (saved) await fileList.refresh(saved);
      } catch (err) {
        console.error('Falha a restaurar a pasta:', err);
        toast.error('Não foi possível abrir a última pasta.');
      }

      const fn = await listen('open-file', async (ev) => {
        await openExternalFile(String(ev.payload));
      });
      if (cancelled) fn();
      else unlistenOpen = fn;

      /** @type {string[]} */
      const pending = await invoke('take_pending_files');
      if (Array.isArray(pending) && pending.length > 0) {
        await openExternalFile(pending[0]);
      }
    })();

    return () => {
      cancelled = true;
      if (unlistenOpen) unlistenOpen();
      unlisteners.forEach((u) => u());
    };
  });

  $effect(() => {
    const title = appState.dirty ? '• Folha' : 'Folha';
    getCurrentWindow().setTitle(title);
  });

  // Aplicar nível de zoom à webview sempre que muda.
  $effect(() => {
    const z = appState.zoom;
    getCurrentWebview()
      .setZoom(z)
      .catch((err) => console.error('Falha a aplicar zoom:', err));
  });

  $effect(() => {
    const path = appState.folderPath;
    if (!path) return;

    /** @type {(() => void) | null} */
    let unwatch = null;
    let cancelled = false;

    (async () => {
      try {
        const fn = await watch(
          path,
          async () => {
            if (appState.folderPath === path) {
              await fileList.refresh(path);
              await checkExternalAll();
            }
          },
          { recursive: false, delayMs: 200 }
        );
        if (cancelled) fn();
        else unwatch = fn;
      } catch (err) {
        console.error('Falha a registar watcher:', err);
      }
    })();

    return () => {
      cancelled = true;
      if (unwatch) unwatch();
    };
  });

  /** @param {string} path */
  async function handleFolderOpen(path) {
    await appState.setFolder(path);
    await fileList.refresh(path);
  }

  // ─── Find / Replace ──────────────────────────────────────────────
  let findOpen = $state(false);
  let findReplaceVisible = $state(false);
  let findMessage = $state('');

  function isActiveHtml() {
    return isHtmlFile(appState.externalFile || appState.activeFile);
  }
  function getIframe() {
    return /** @type {HTMLIFrameElement | null} */ (
      document.querySelector('iframe[title="HTML preview"]')
    );
  }
  function getTextarea() {
    return /** @type {HTMLTextAreaElement | null} */ (
      document.querySelector('textarea.raw-editor')
    );
  }

  /**
   * @param {string} q
   * @param {'forward' | 'backward'} dir
   */
  function doFind(q, dir) {
    if (!q) return;
    findMessage = '';
    let ok = false;
    if (isActiveHtml()) {
      ok = findInWindow(getIframe()?.contentWindow ?? null, q, dir);
    } else if (appState.rawMode) {
      ok = findInTextarea(getTextarea(), q, dir);
    } else {
      // Procurar só no documento: o window.find apanhava texto da sidebar.
      const res = findInEditor(editor, q, dir);
      ok = !!res;
      if (res) findMessage = `${res.index + 1} de ${res.total}`;
    }
    if (!ok) findMessage = 'Sem resultados';
  }

  /**
   * @param {string} q
   * @param {string} r
   */
  function doReplace(q, r) {
    if (!q) return;
    findMessage = '';
    let replaced = false;
    if (isActiveHtml()) {
      const iframe = getIframe();
      replaced = replaceSelection(
        iframe?.contentDocument ?? null,
        q,
        r,
        iframe?.contentDocument?.body ?? null
      );
    } else if (appState.rawMode) {
      replaced = replaceInTextarea(getTextarea(), q, r);
    } else {
      replaced = replaceInEditor(editor, q, r);
    }
    // Avançar para o próximo match (substituiu ou não)
    doFind(q, 'forward');
    if (!replaced) findMessage = findMessage || 'Sem seleção a substituir';
  }

  /**
   * @param {string} q
   * @param {string} r
   */
  function doReplaceAll(q, r) {
    if (!q) return;
    let count = 0;
    if (isActiveHtml()) {
      const doc = getIframe()?.contentDocument;
      if (doc) count = replaceAllInElement(doc.body, q, r);
    } else if (appState.rawMode) {
      count = replaceAllInTextarea(getTextarea(), q, r);
    } else if (editor) {
      count = replaceAllInEditor(editor, q, r);
    }
    findMessage = count > 0 ? `${count} substituições` : 'Sem substituições';
  }

  /** @param {KeyboardEvent} ev */
  function handleKey(ev) {
    if (!ev.metaKey || ev.altKey) return;
    // ⌘\: toggle sidebar
    if (!ev.shiftKey && ev.key === '\\') {
      ev.preventDefault();
      appState.toggleSidebar();
      return;
    }
    // ⌘F: find (com ficheiro aberto)
    if (!ev.shiftKey && ev.key === 'f') {
      if (appState.activeFile || appState.externalFile) {
        ev.preventDefault();
        findOpen = true;
      }
      return;
    }
    // ⌘+ / ⌘= : zoom in
    if (ev.key === '+' || ev.key === '=') {
      ev.preventDefault();
      // arredondar para evitar drift de virgula flutuante (1.1 + 0.1 = 1.2 nem sempre)
      const next = Math.round((appState.zoom + ZOOM_STEP) * 100) / 100;
      appState.setZoom(Math.min(next, ZOOM_MAX));
      return;
    }
    // ⌘- : zoom out
    if (!ev.shiftKey && ev.key === '-') {
      ev.preventDefault();
      const next = Math.round((appState.zoom - ZOOM_STEP) * 100) / 100;
      appState.setZoom(Math.max(next, ZOOM_MIN));
      return;
    }
    // ⌘0 : reset zoom
    if (!ev.shiftKey && ev.key === '0') {
      ev.preventDefault();
      appState.setZoom(1.0);
      return;
    }
  }

  /** @param {MouseEvent} ev */
  async function handleDragStart(ev) {
    if (ev.button !== 0) return;
    const target = /** @type {HTMLElement} */ (ev.target);
    // Não arrastar se o clique começou num elemento interactivo
    if (target.closest('button, input, textarea, a, [data-no-drag]')) return;
    try {
      await getCurrentWindow().startDragging();
    } catch (err) {
      console.error('startDragging failed:', err);
    }
  }

  /** @param {MouseEvent} ev */
  async function handleToggleMaximize(ev) {
    if (ev.button !== 0) return;
    const target = /** @type {HTMLElement} */ (ev.target);
    if (target.closest('button, input, textarea, a, [data-no-drag]')) return;
    try {
      await getCurrentWindow().toggleMaximize();
    } catch (err) {
      console.error('toggleMaximize failed:', err);
    }
  }
</script>

<svelte:window onkeydown={handleKey} />

<!-- Zona única de drag: top 40px da janela, em qualquer modo -->
<div
  class="top-drag"
  role="presentation"
  onmousedown={handleDragStart}
  ondblclick={handleToggleMaximize}
></div>

<Toast />

<FindBar
  open={findOpen}
  replaceVisible={findReplaceVisible}
  message={findMessage}
  onClose={() => {
    findOpen = false;
    findMessage = '';
  }}
  onToggleReplace={() => (findReplaceVisible = !findReplaceVisible)}
  onFindNext={(q) => doFind(q, 'forward')}
  onFindPrev={(q) => doFind(q, 'backward')}
  onReplace={doReplace}
  onReplaceAll={doReplaceAll}
/>

{#if appState.externalFile}
  <section class="content standalone">
    {#if isHtmlFile(appState.externalFile)}
      <button
        type="button"
        class="external-back"
        onclick={handleBackFromExternal}
        title="Voltar"
        aria-label="Voltar"
      >
        <ArrowLeft size={14} />
        <span>Voltar</span>
      </button>
      <HtmlEditor filePath={appState.externalFile} />
    {:else}
      <main class="editor-area">
        <div class="editor-scroll">
          <Editor
            filePath={appState.externalFile}
            rawMode={appState.rawMode}
            onEditorReady={(e) => (editor = e)}
          />
        </div>
        <Toolbar
          {editor}
          onBack={handleBackFromExternal}
          rawMode={appState.rawMode}
          onToggleRaw={() => (appState.rawMode = !appState.rawMode)}
        />
      </main>
    {/if}
  </section>
{:else if !appState.folderPath}
  <Welcome onOpen={handleFolderOpen} />
{:else}
  <button
    type="button"
    class="floating-toggle"
    class:aligned-right={!appState.sidebarCollapsed}
    title={appState.sidebarCollapsed
      ? 'Mostrar sidebar (⌘\\)'
      : 'Esconder sidebar (⌘\\)'}
    onclick={() => appState.toggleSidebar()}
    aria-label={appState.sidebarCollapsed ? 'Mostrar sidebar' : 'Esconder sidebar'}
    aria-keyshortcuts="Meta+\"
    aria-expanded={!appState.sidebarCollapsed}
  >
    {#if appState.sidebarCollapsed}
      <PanelLeftOpen strokeWidth={1.6} />
    {:else}
      <PanelLeftClose strokeWidth={1.6} />
    {/if}
  </button>
  <div class="layout" class:collapsed={appState.sidebarCollapsed}>
    {#if !appState.sidebarCollapsed}
      <div class="sidebar-wrap">
        <Sidebar />
      </div>
    {/if}
    <section class="content">
      {#if appState.activeFile && isHtmlFile(appState.activeFile)}
        <HtmlEditor filePath={appState.activeFile} />
      {:else}
        <main class="editor-area">
          <div class="editor-scroll">
            {#if appState.activeFile}
              <Editor
                filePath={appState.activeFile}
                rawMode={appState.rawMode}
                onEditorReady={(e) => (editor = e)}
              />
            {:else}
              <p class="placeholder">Seleciona um ficheiro na sidebar.</p>
            {/if}
          </div>
          {#if appState.activeFile}
            <Toolbar
              {editor}
              rawMode={appState.rawMode}
              onToggleRaw={() => (appState.rawMode = !appState.rawMode)}
            />
          {/if}
        </main>
      {/if}
    </section>
  </div>
{/if}

<style>
  .layout {
    display: grid;
    grid-template-columns: calc(var(--sidebar-width) + 8px) 1fr;
    height: 100vh;
  }
  .layout.collapsed {
    grid-template-columns: 1fr;
  }

  .sidebar-wrap {
    padding: 8px 0 8px 8px;
    box-sizing: border-box;
    height: 100vh;
  }

  .content {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
    background: var(--bg-editor);
  }

  .editor-area {
    position: relative;
    flex: 1;
    overflow: hidden;
  }

  /* Scroll container separado da toolbar — a pill não "scrolla" com o texto */
  .editor-scroll {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    /* Espaço em baixo para o último texto não ficar tapado pela pill flutuante */
    padding-bottom: 80px;
  }

  /* Zona única de drag — 40px no topo, toda a largura da janela.
     Usa mousedown handler para chamar window.startDragging() directamente
     (mais fiável que data-tauri-drag-region em Tauri 2 no macOS). */
  .top-drag {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 40px;
    z-index: 40;
    cursor: default;
  }

  /* Toggle fixo centrado verticalmente com os semáforos */
  .floating-toggle {
    position: fixed;
    top: 15px;
    left: 84px; /* quando sidebar está colapsada → perto dos semáforos */
    width: 24px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 0;
    border-radius: 5px;
    color: var(--text-secondary);
    cursor: default;
    z-index: 50;
    transition: background 0.12s ease, color 0.12s ease, left 0.12s ease;
  }
  /* quando a sidebar está aberta → alinhado com o fim direito do dropdown
     (sidebar_start=8 + sidebar-width − picker-padding=10 − icon-width=24 = 214) */
  .floating-toggle.aligned-right {
    left: calc(var(--sidebar-width) - 26px);
  }
  .floating-toggle:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  /* Força 14×14 no SVG (o lucide-svelte 1.0.1 é Svelte 4, a prop `size`
     não é aplicada correctamente em Svelte 5 — forçamos via CSS) */
  .floating-toggle :global(svg) {
    width: 14px !important;
    height: 14px !important;
  }

  .placeholder {
    padding: 48px 32px;
    color: var(--text-secondary);
    font-size: 14px;
    font-family: var(--font-ui);
  }

  /* Botão "Voltar" para ficheiros HTML externos (modo standalone).
     Posicionado a seguir aos semáforos, ao mesmo nível que o
     floating-toggle teria se houvesse sidebar. */
  .external-back {
    position: fixed;
    top: 15px;
    left: 84px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 10px;
    background: var(--bg-toolbar);
    border: 1px solid var(--border-color);
    border-radius: 6px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    font-size: 12px;
    cursor: default;
    z-index: 50;
    backdrop-filter: saturate(180%) blur(14px);
    -webkit-backdrop-filter: saturate(180%) blur(14px);
    transition: background 0.12s ease;
  }
  .external-back:hover {
    background: var(--bg-hover);
  }
</style>
