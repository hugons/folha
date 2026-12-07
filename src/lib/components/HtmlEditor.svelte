<script>
  import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
  import { openUrl } from '@tauri-apps/plugin-opener';
  import { debounce } from '$lib/utils/debounce.js';
  import { mtimeOf, askConflict, saveConflictCopy } from '$lib/utils/conflict.js';
  import { registerDoc } from '$lib/utils/openDocs.js';
  import { appState } from '$lib/stores/appState.svelte.js';
  import {
    Pencil,
    Check,
    Save,
    Bold,
    Italic,
    Underline,
    CopyPlus,
    ClipboardType,
  } from 'lucide-svelte';

  /** @type {{ filePath: string | null }} */
  let { filePath } = $props();

  /** @type {HTMLIFrameElement | undefined} */
  let iframeEl = $state();
  let editMode = $state(false);
  let isLoading = false;
  /** @type {string | null} */
  let loadedPath = null;
  /** @type {MutationObserver | null} */
  let mutationObserver = null;

  let toastText = $state('');
  /** @type {ReturnType<typeof setTimeout> | null} */
  let toastTimer = null;

  const CSP_META =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'self\' data:; img-src \'self\' data:; style-src \'unsafe-inline\'; font-src \'self\' data:; script-src \'none\';">';

  /** @param {string} html */
  function injectCsp(html) {
    if (/<head[^>]*>/i.test(html)) {
      return html.replace(/<head([^>]*)>/i, `<head$1>${CSP_META}`);
    }
    return `<!doctype html><html><head>${CSP_META}</head><body>${html}</body></html>`;
  }

  /** @param {string} html */
  function stripCsp(html) {
    return html.replace(CSP_META, '');
  }

  /** @param {string} text */
  function showToast(text) {
    toastText = text;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastText = '';
    }, 1800);
  }

  /** mtime (ms) do ficheiro na última leitura/gravação nossa. */
  /** @type {number | null} */
  let knownMtime = null;
  let writing = false;
  let conflictOpen = false;

  /**
   * Escreve o ficheiro, mas só se não tiver mudado no disco desde a última
   * leitura/gravação. Se mudou, abre o diálogo de conflito.
   * @param {string} path
   * @param {string} content
   * @param {boolean} [force]
   * @returns {Promise<boolean>} true se gravou
   */
  async function writeGuarded(path, content, force = false) {
    writing = true;
    try {
      if (!force && path === loadedPath) {
        const current = await mtimeOf(path);
        if (current !== null && knownMtime !== null && current !== knownMtime) {
          writing = false;
          await resolveConflict();
          return false;
        }
      }
      await writeTextFile(path, content);
      if (path === loadedPath) knownMtime = await mtimeOf(path);
      return true;
    } finally {
      writing = false;
    }
  }

  async function resolveConflict() {
    const path = loadedPath;
    if (conflictOpen || !path) return;
    conflictOpen = true;
    try {
      const choice = await askConflict(path);
      if (path !== loadedPath) return;
      const mine = serializeHtml();
      if (choice === 'disk') {
        if (mine != null && !(await saveConflictCopy(path, mine))) return;
        saveDebounced.cancel();
        if (iframeEl) await loadFile(path, iframeEl);
      } else {
        const disk = await readTextFile(path).catch(() => null);
        if (disk !== null && !(await saveConflictCopy(path, disk))) return;
        saveDebounced.cancel();
        if (mine != null && (await writeGuarded(path, mine, true))) {
          appState.dirty = false;
        }
      }
    } finally {
      conflictOpen = false;
    }
  }

  /**
   * @param {string} path
   * @param {string} content
   */
  async function save(path, content) {
    try {
      const ok = await writeGuarded(path, content);
      if (ok && loadedPath === path && !saveDebounced.pending()) {
        appState.dirty = false;
      }
    } catch (err) {
      console.error('Falha ao gravar:', err);
      showToast('Falha a gravar');
    }
  }

  const saveDebounced = debounce(save, 800);

  function serializeHtml() {
    const doc = iframeEl?.contentDocument;
    if (!doc) return null;
    let html = doc.documentElement.outerHTML;
    html = stripCsp(html);
    // Remover atributos injetados pelo edit mode — senão ficam persistidos
    // no ficheiro e abrem sempre em estado editável.
    html = html.replace(/\s+contenteditable="(?:true|false)"/gi, '');
    html = html.replace(/\s+spellcheck="(?:true|false)"/gi, '');
    return '<!doctype html>\n' + html;
  }

  /**
   * Grava imediatamente, sem esperar pelo debounce.
   * @returns {Promise<boolean>} true se gravou com sucesso
   */
  async function saveNow() {
    saveDebounced.cancel();
    if (!loadedPath) return false;
    const html = serializeHtml();
    if (html == null) {
      showToast('Sem conteúdo para gravar');
      return false;
    }
    try {
      if (!(await writeGuarded(loadedPath, html))) return false;
      appState.dirty = false;
      return true;
    } catch (err) {
      console.error('Falha ao gravar:', err);
      showToast('Falha a gravar');
      return false;
    }
  }

  async function handleSaveClick() {
    const ok = await saveNow();
    if (ok) showToast('Gravado');
  }

  function handleChange() {
    if (isLoading || !loadedPath) return;
    appState.dirty = true;
    const html = serializeHtml();
    if (html != null) saveDebounced(loadedPath, html);
  }

  /** @param {string} cmd */
  function exec(cmd) {
    const doc = iframeEl?.contentDocument;
    if (!doc) return;
    doc.execCommand(cmd, false);
    doc.body.focus();
    handleChange();
  }

  // Tags que NÃO contam como "bloco duplicável" — sobem mais um nível
  const SKIP_TAGS = new Set([
    'P',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'TD',
    'TH',
    'SPAN',
    'A',
    'STRONG',
    'EM',
    'B',
    'I',
    'U',
    'CODE',
    'BR',
  ]);

  function duplicateBlock() {
    const doc = iframeEl?.contentDocument;
    if (!doc) return;
    const sel = doc.getSelection();
    if (!sel || sel.rangeCount === 0) {
      showToast('Posiciona o cursor num bloco primeiro');
      return;
    }
    let node = /** @type {Node | null} */ (sel.getRangeAt(0).commonAncestorContainer);
    if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement;

    while (node && node !== doc.body) {
      const el = /** @type {Element} */ (node);
      if (!SKIP_TAGS.has(el.tagName)) break;
      node = node.parentElement;
    }
    if (!node || node === doc.body) {
      showToast('Não foi possível identificar o bloco');
      return;
    }
    const el = /** @type {Element} */ (node);
    const clone = el.cloneNode(true);
    el.parentNode?.insertBefore(clone, el.nextSibling);

    const cls = el.className ? `.${String(el.className).split(' ')[0]}` : '';
    showToast(`Duplicado: <${el.tagName.toLowerCase()}${cls}>`);
    handleChange();
  }

  async function pasteAsText() {
    const doc = iframeEl?.contentDocument;
    if (!doc) return;
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      doc.body.focus();
      doc.execCommand('insertText', false, text);
      handleChange();
    } catch (err) {
      console.error('Falha a colar:', err);
      showToast('Não foi possível colar');
    }
  }

  function detachObserver() {
    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }
  }

  /**
   * Intercepta cliques em âncoras internas (href="#id") para fazer scroll
   * manual — o sandbox do iframe bloqueia a navegação nativa. Em edit mode,
   * deixa passar para o cursor poder ser posicionado.
   * @param {MouseEvent} ev
   */
  function handleAnchorClick(ev) {
    if (editMode) return;
    const start = /** @type {HTMLElement} */ (ev.target);
    const anchor = /** @type {HTMLAnchorElement | null} */ (
      start.closest('a[href]')
    );
    if (!anchor) return;
    const href = anchor.getAttribute('href') || '';
    if (href.startsWith('#') && href !== '#') {
      ev.preventDefault();
      const id = href.substring(1);
      const doc = iframeEl?.contentDocument;
      if (!doc) return;
      const dest =
        doc.getElementById(id) ||
        doc.querySelector(`a[name="${CSS.escape(id)}"]`);
      if (dest) dest.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    // links externos http/https/mailto/tel — o sandbox bloqueia a navegação
    // dentro do iframe; abrimos no browser/cliente default do sistema.
    if (/^(https?:|mailto:|tel:)/i.test(href)) {
      ev.preventDefault();
      openUrl(href).catch((err) =>
        console.error('Falha a abrir URL externa:', err)
      );
    }
  }

  function attachListeners() {
    const doc = iframeEl?.contentDocument;
    if (!doc) return;
    doc.body.addEventListener('input', handleChange);
    doc.body.addEventListener('click', handleAnchorClick);
    // O paste é deixado ao comportamento default do browser (preserva
    // formatação do clipboard). Para colar texto puro, o utilizador usa
    // o botão "Colar limpo" da toolbar.

    // Catch-all: alguns cenários em contenteditable (drag-drop, certos
    // browsers, IME) não emitem `input`. MutationObserver apanha tudo.
    detachObserver();
    mutationObserver = new MutationObserver(handleChange);
    mutationObserver.observe(doc.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  /** @param {boolean} on */
  async function setEditMode(on) {
    const doc = iframeEl?.contentDocument;
    if (!doc) return;
    doc.body.setAttribute('contenteditable', on ? 'true' : 'false');
    doc.body.spellcheck = on;
    editMode = on;
    if (on) {
      // Forçar tags semânticas (<b>, <i>, <u>) em vez de inline styles
      // gerados pelo execCommand.
      try {
        doc.execCommand('styleWithCSS', false, 'false');
      } catch {}
      doc.body.focus();
    } else {
      // Ao sair do edit mode, forçar gravação imediata
      const ok = await saveNow();
      if (ok) showToast('Gravado');
    }
  }

  function toggleEdit() {
    setEditMode(!editMode);
  }

  /**
   * @param {string} path
   * @param {HTMLIFrameElement} iframe
   */
  async function loadFile(path, iframe) {
    isLoading = true;
    editMode = false;
    detachObserver();
    try {
      const content = await readTextFile(path);
      const mtime = await mtimeOf(path);
      // Limpar atributos de edit mode que possam ter ficado em saves anteriores
      // (antes de termos corrigido o serializeHtml).
      const cleaned = content
        .replace(/\s+contenteditable="(?:true|false)"/gi, '')
        .replace(/\s+spellcheck="(?:true|false)"/gi, '');
      const withCsp = injectCsp(cleaned);

      await new Promise((resolve) => {
        iframe.addEventListener('load', resolve, { once: true });
        iframe.srcdoc = withCsp;
      });

      attachListeners();
      loadedPath = path;
      knownMtime = mtime;
      appState.dirty = false;
    } catch (err) {
      console.error('Falha ao ler ficheiro:', err);
    } finally {
      isLoading = false;
    }
  }

  /** Chamado pelo watcher da pasta e quando a janela ganha foco. */
  async function checkExternal() {
    const path = loadedPath;
    if (!path || !iframeEl || writing || conflictOpen || isLoading) return;
    const current = await mtimeOf(path);
    if (current === null || knownMtime === null || current === knownMtime) return;
    if (path !== loadedPath || writing) return;
    if (saveDebounced.pending() || appState.dirty) {
      await resolveConflict();
    } else {
      await loadFile(path, iframeEl);
    }
  }

  $effect(() =>
    registerDoc({
      getPath: () => loadedPath,
      flush: async () => {
        await saveDebounced.flush();
      },
      cancel: () => saveDebounced.cancel(),
      checkExternal,
    })
  );

  // Carregar ficheiro quando filePath muda
  $effect(() => {
    const path = filePath;
    const iframe = iframeEl;
    if (!iframe || !path) return;

    (async () => {
      await saveDebounced.flush();
      await loadFile(path, iframe);
    })();

    return () => {
      saveDebounced.flush();
      detachObserver();
    };
  });
</script>

<div class="html-host">
  <iframe
    bind:this={iframeEl}
    sandbox="allow-same-origin"
    title="HTML preview"
  ></iframe>

  {#if editMode}
    <div class="edit-bar" aria-hidden="true"></div>

    <div class="fmt-toolbar">
      <button type="button" title="Negrito (⌘B)" onclick={() => exec('bold')} aria-label="Negrito" aria-keyshortcuts="Meta+B">
        <Bold size={14} />
      </button>
      <button type="button" title="Itálico (⌘I)" onclick={() => exec('italic')} aria-label="Itálico" aria-keyshortcuts="Meta+I">
        <Italic size={14} />
      </button>
      <button
        type="button"
        title="Sublinhado (⌘U)"
        onclick={() => exec('underline')}
        aria-label="Sublinhado"
        aria-keyshortcuts="Meta+U"
      >
        <Underline size={14} />
      </button>
      <div class="sep"></div>
      <button type="button" title="Duplicar bloco" onclick={duplicateBlock} aria-label="Duplicar bloco">
        <CopyPlus size={14} />
      </button>
      <div class="sep"></div>
      <button
        type="button"
        title="Colar texto sem formatação"
        onclick={pasteAsText}
        aria-label="Colar texto sem formatação"
      >
        <ClipboardType size={14} />
      </button>
    </div>
  {/if}

  <div class="action-cluster">
    {#if editMode}
      <button
        type="button"
        class="action-btn"
        onclick={handleSaveClick}
        title="Guardar"
        aria-label="Guardar"
      >
        <Save size={14} />
        <span>Guardar</span>
      </button>
    {/if}
    <button
      type="button"
      class="action-btn"
      onclick={toggleEdit}
      title={editMode ? 'Concluir edição' : 'Editar'}
      aria-label="Editar"
      aria-pressed={editMode}
    >
      {#if editMode}
        <Check size={14} />
        <span>Concluir</span>
      {:else}
        <Pencil size={14} />
        <span>Editar</span>
      {/if}
    </button>
  </div>

  {#if toastText}
    <div class="toast" role="status" aria-live="polite">{toastText}</div>
  {/if}
</div>

<style>
  .html-host {
    position: relative;
    width: 100%;
    height: 100%;
    background: var(--bg-editor);
  }

  iframe {
    width: 100%;
    height: 100%;
    border: 0;
    background: white;
    display: block;
  }

  .edit-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 3px;
    background: #36656b;
    z-index: 10;
    pointer-events: none;
  }

  .action-cluster {
    position: absolute;
    bottom: 22px;
    right: 22px;
    display: flex;
    gap: 8px;
    z-index: 11;
  }

  /* Toolbar de formatação — pill flutuante no bottom-center, só em edit mode */
  .fmt-toolbar {
    position: absolute;
    bottom: 22px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 2px;
    height: 36px;
    padding: 0 8px;
    background: var(--bg-toolbar);
    backdrop-filter: saturate(180%) blur(14px);
    -webkit-backdrop-filter: saturate(180%) blur(14px);
    border: 1px solid var(--border-color);
    border-radius: 999px;
    box-shadow: var(--shadow-floating);
    font-family: var(--font-ui);
    user-select: none;
    z-index: 11;
  }

  .fmt-toolbar button {
    min-width: 28px;
    height: 26px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-primary);
    background: transparent;
    border: 0;
    border-radius: 6px;
    cursor: default;
    transition: background 0.12s ease;
  }

  .fmt-toolbar button:hover {
    background: var(--bg-hover);
  }

  .fmt-toolbar .sep {
    width: 1px;
    height: 18px;
    margin: 0 6px;
    background: var(--border-color);
  }

  .action-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 34px;
    padding: 0 14px;
    background: var(--bg-toolbar);
    border: 1px solid var(--border-color);
    border-radius: 999px;
    color: var(--text-primary);
    cursor: default;
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    box-shadow: var(--shadow-floating);
    backdrop-filter: saturate(180%) blur(14px);
    -webkit-backdrop-filter: saturate(180%) blur(14px);
    transition: background 0.12s ease;
  }

  .action-btn:hover {
    background: var(--bg-hover);
  }

  .toast {
    position: absolute;
    bottom: 76px;
    left: 50%;
    transform: translateX(-50%);
    padding: 8px 18px;
    background: rgba(30, 31, 39, 0.92);
    color: #fff;
    border-radius: 20px;
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    z-index: 12;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    animation: toast-in 0.18s ease-out;
    pointer-events: none;
  }

  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateX(-50%) translateY(6px);
    }
    to {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
  }
</style>
