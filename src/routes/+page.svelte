<script>
  import { onMount } from 'svelte';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { getCurrentWebview } from '@tauri-apps/api/webview';
  import { invoke } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import { watch } from '@tauri-apps/plugin-fs';
  import Welcome from '$lib/components/Welcome.svelte';
  import Sidebar from '$lib/components/Sidebar.svelte';
  import Editor from '$lib/components/Editor.svelte';
  import HtmlEditor from '$lib/components/HtmlEditor.svelte';
  import Toolbar from '$lib/components/Toolbar.svelte';
  import FindBar from '$lib/components/FindBar.svelte';
  import TopBar from '$lib/components/TopBar.svelte';
  import {
    appState,
    ZOOM_MIN,
    ZOOM_MAX,
    ZOOM_STEP,
  } from '$lib/stores/appState.svelte.js';
  import { fileList } from '$lib/stores/fileList.svelte.js';
  import { pickFolder } from '$lib/utils/files.js';
  import { installAppMenu } from '$lib/utils/appMenu.js';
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

  /** @type {import('@tauri-apps/api/menu').CheckMenuItem | null} */
  let toolbarMenuItem = null;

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

      try {
        toolbarMenuItem = await installAppMenu({
          checked: appState.toolbarFixed,
          onToggle: (checked) => appState.setToolbarFixed(checked),
        });
      } catch (err) {
        console.error('Falha a criar o menu:', err);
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

  // Manter o visto do menu alinhado com o estado (ex.: preferência carregada).
  $effect(() => {
    const fixed = appState.toolbarFixed;
    toolbarMenuItem?.setChecked(fixed).catch(() => {});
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

  /** @param {string | null | undefined} p */
  function baseName(p) {
    return p ? (p.split('/').filter(Boolean).pop() ?? p) : null;
  }

  function openFind() {
    if (appState.activeFile || appState.externalFile) findOpen = true;
  }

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

{#snippet findBar()}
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
{/snippet}

{#if appState.externalFile}
  <div class="desk standalone">
    <section class="sheet">
      <TopBar
        fileName={baseName(appState.externalFile)}
        dirty={appState.dirty}
        onBack={handleBackFromExternal}
        onFind={openFind}
        rawMode={appState.rawMode}
        onToggleRaw={isHtmlFile(appState.externalFile)
          ? undefined
          : () => (appState.rawMode = !appState.rawMode)}
        onDragStart={handleDragStart}
        onToggleMaximize={handleToggleMaximize}
      />
      {@render findBar()}
      {#if isHtmlFile(appState.externalFile)}
        <div class="html-area"><HtmlEditor filePath={appState.externalFile} /></div>
      {:else}
        <main class="editor-area" class:toolbar-fixed={appState.toolbarFixed}>
          <div class="editor-scroll">
            <Editor
              filePath={appState.externalFile}
              rawMode={appState.rawMode}
              onEditorReady={(e) => (editor = e)}
            />
          </div>
          <Toolbar {editor} rawMode={appState.rawMode} fixed={appState.toolbarFixed} />
        </main>
      {/if}
    </section>
  </div>
{:else if !appState.folderPath}
  <Welcome onOpen={handleFolderOpen} />
{:else}
  <div class="desk" class:collapsed={appState.sidebarCollapsed}>
    <div class="sidebar-wrap" inert={appState.sidebarCollapsed}>
      <Sidebar />
    </div>
    <section class="sheet">
      <TopBar
        fileName={baseName(appState.activeFile)}
        folderName={baseName(appState.folderPath)}
        dirty={appState.dirty}
        sidebarCollapsed={appState.sidebarCollapsed}
        onToggleSidebar={() => appState.toggleSidebar()}
        onFind={appState.activeFile ? openFind : undefined}
        rawMode={appState.rawMode}
        onToggleRaw={appState.activeFile && !isHtmlFile(appState.activeFile)
          ? () => (appState.rawMode = !appState.rawMode)
          : undefined}
        onDragStart={handleDragStart}
        onToggleMaximize={handleToggleMaximize}
      />
      {@render findBar()}
      {#if appState.activeFile && isHtmlFile(appState.activeFile)}
        <div class="html-area"><HtmlEditor filePath={appState.activeFile} /></div>
      {:else}
        <main class="editor-area" class:toolbar-fixed={appState.toolbarFixed}>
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
            <Toolbar {editor} rawMode={appState.rawMode} fixed={appState.toolbarFixed} />
          {/if}
        </main>
      {/if}
    </section>
  </div>
{/if}

<style>
  /* A "mesa": toda a janela, translúcida (vibrancy nativa por baixo).
     A sidebar vive aqui; a folha (documento) flutua por cima. */
  .desk {
    position: relative;
    display: flex;
    height: 100vh;
    /* Grão muito leve por cima da luz (camada de fundo, e não um ::after,
       para não criar camadas que tapem a barra de topo). */
    background:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='.06'/%3E%3C/svg%3E"),
      var(--bg-desk);
    overflow: hidden;
  }

  .sidebar-wrap {
    flex-shrink: 0;
    width: var(--sidebar-width);
    height: 100vh;
    box-sizing: border-box;
    transition: margin-left 0.32s cubic-bezier(0.3, 0.7, 0.2, 1), opacity 0.25s ease;
  }
  .desk.collapsed .sidebar-wrap {
    margin-left: calc(-1 * var(--sidebar-width));
    opacity: 0;
  }

  .sheet {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    margin: 8px 8px 8px 0;
    background: var(--bg-editor);
    border-radius: 10px;
    box-shadow: var(--shadow-sheet);
    overflow: hidden;
    transition: margin 0.32s cubic-bezier(0.3, 0.7, 0.2, 1);
  }
  .desk.collapsed .sheet,
  .desk.standalone .sheet {
    margin-left: 8px;
  }

  @media (prefers-reduced-motion: reduce) {
    .sidebar-wrap,
    .sheet {
      transition: none;
    }
  }

  .editor-area,
  .html-area {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .editor-scroll {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    padding-bottom: 48px;
  }
  /* Barra fixa: a área de texto acaba antes dela, nunca fica tapada. */
  .editor-area.toolbar-fixed .editor-scroll {
    bottom: 60px;
    padding-bottom: 16px;
  }

  /* Zona de drag no topo da janela (por cima da mesa/sidebar). A barra de
     topo da folha fica acima desta zona e trata do seu próprio drag.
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

  .placeholder {
    padding: 48px 32px;
    color: var(--text-secondary);
    font-size: 14px;
    font-family: var(--font-ui);
  }
</style>
