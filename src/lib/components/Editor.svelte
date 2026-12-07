<script>
  import { Editor } from '@tiptap/core';
  import StarterKit from '@tiptap/starter-kit';
  import Link from '@tiptap/extension-link';
  import Image from '@tiptap/extension-image';
  import TaskList from '@tiptap/extension-task-list';
  import TaskItem from '@tiptap/extension-task-item';
  import { TableKit } from '@tiptap/extension-table';
  import { Markdown } from 'tiptap-markdown';
  import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
  import { convertFileSrc } from '@tauri-apps/api/core';
  import { debounce } from '$lib/utils/debounce.js';
  import { mergePreservingOriginal } from '$lib/utils/merge.js';
  import { mtimeOf, askConflict, saveConflictCopy } from '$lib/utils/conflict.js';
  import { registerDoc } from '$lib/utils/openDocs.js';
  import { toast } from '$lib/stores/toast.svelte.js';
  import { errorText } from '$lib/utils/errors.js';
  import { appState } from '$lib/stores/appState.svelte.js';
  import {
    extractFrontmatter,
    injectFrontmatter,
  } from '$lib/obsidian/frontmatter.js';
  import { preprocessObsidianMarkdown } from '$lib/obsidian/preprocess.js';
  import {
    WikiLink,
    ObsidianEmbed,
    ObsidianHighlight,
    ObsidianTag,
    ObsidianBlockRef,
    ObsidianComment,
    ObsidianCallout,
  } from '$lib/obsidian/extensions.js';

  /**
   * @type {{
   *   filePath: string | null,
   *   onEditorReady?: (e: Editor | null) => void,
   *   rawMode?: boolean,
   * }}
   */
  let { filePath, onEditorReady, rawMode = false } = $props();

  /** @type {HTMLElement | undefined} */
  let hostEl = $state();
  /** @type {Editor | null} */
  let editor = $state(null);

  let isLoading = false;
  /** @type {string | null} */
  let loadedPath = null;
  /** Conteúdo do textarea (raw mode): o ficheiro completo, com frontmatter */
  let rawContent = $state('');
  /** Frontmatter YAML preservado fora do Tiptap (re-injetado ao gravar) */
  /** @type {string | null} */
  let currentFrontmatter = null;

  /** @param {string} p */
  function dirname(p) {
    const i = p.lastIndexOf('/');
    return i >= 0 ? p.substring(0, i) : '';
  }

  /** @param {string} url */
  function isAbsoluteUrl(url) {
    return /^([a-z][a-z0-9+\-.]*:|\/\/)/i.test(url) || url.startsWith('/');
  }

  /** Pasta-mãe do ficheiro carregado, usada para resolver paths relativos das imagens */
  let currentBaseDir = '';

  // Image extension que resolve src relativos contra `currentBaseDir` em
  // tempo de render. O attr.src no estado do ProseMirror permanece o original
  // — portanto getMarkdown serializa o path relativo.
  const FolhaImage = Image.extend({
    renderHTML({ HTMLAttributes }) {
      const attrs = { ...HTMLAttributes };
      const src = /** @type {string | undefined} */ (attrs.src);
      if (src && !isAbsoluteUrl(src) && currentBaseDir) {
        attrs.src = convertFileSrc(`${currentBaseDir}/${src}`);
      }
      return ['img', attrs];
    },
  });

  /** Último conteúdo que sabemos estar no disco (evita gravações inúteis). */
  let diskContent = '';
  /** mtime (ms) do ficheiro na última leitura/gravação nossa. */
  /** @type {number | null} */
  let knownMtime = null;
  /**
   * Para gravar com diff mínimo: o body tal como está no disco e a
   * serialização do Tiptap desse mesmo body (ver utils/merge.js).
   */
  let originalBody = '';
  let baselineBody = '';
  let writing = false;
  let conflictOpen = false;
  let loadSeq = 0;

  /** @param {Editor} ed */
  function serializeBody(ed) {
    const storage = /** @type {any} */ (ed.storage);
    return /** @type {string} */ (storage.markdown.getMarkdown());
  }

  /** Conteúdo a gravar a partir do Tiptap, preservando o texto não tocado. */
  function buildFromEditor() {
    const ed = /** @type {Editor} */ (editor);
    const body = serializeBody(ed);
    const merged = mergePreservingOriginal(originalBody, baselineBody, body);
    return { full: injectFrontmatter(merged, currentFrontmatter), merged, body };
  }

  function buildContent() {
    if (rawMode) return { full: rawContent, merged: null, body: null };
    return buildFromEditor();
  }

  /**
   * O ficheiro mudou no disco e há alterações locais por gravar.
   * O utilizador escolhe que versão fica; a outra vai para uma cópia.
   */
  async function resolveConflict() {
    const path = loadedPath;
    if (conflictOpen || !path) return;
    conflictOpen = true;
    try {
      const reload = (await askConflict(path)) === 'disk';
      if (path !== loadedPath) return;
      if (reload) {
        if (!(await saveConflictCopy(path, buildContent().full))) return;
        saveDebounced.cancel();
        await loadFile(path);
      } else {
        const disk = await readTextFile(path).catch(() => null);
        if (disk !== null && !(await saveConflictCopy(path, disk))) return;
        saveDebounced.cancel();
        conflictOpen = false;
        await doSave(path, true);
      }
    } finally {
      conflictOpen = false;
    }
  }

  /**
   * @param {string} path
   * @param {boolean} [force] grava mesmo que o ficheiro tenha mudado no disco
   */
  async function doSave(path, force = false) {
    if (path !== loadedPath || !editor) return;
    // Calcular o conteúdo já (síncrono), antes de qualquer await: no unmount
    // o editor é destruído logo a seguir.
    const { full, merged, body } = buildContent();
    if (full === diskContent) {
      if (!saveDebounced.pending()) appState.dirty = false;
      return;
    }
    writing = true;
    try {
      if (!force) {
        const current = await mtimeOf(path);
        if (current !== null && knownMtime !== null && current !== knownMtime) {
          writing = false;
          await resolveConflict();
          return;
        }
      }
      await writeTextFile(path, full);
      diskContent = full;
      knownMtime = await mtimeOf(path);
      if (merged !== null && body !== null) {
        originalBody = merged;
        baselineBody = body;
      }
      if (loadedPath === path && !saveDebounced.pending()) appState.dirty = false;
    } catch (err) {
      console.error('Falha ao gravar:', err);
      toast.error(`Não foi possível gravar: ${errorText(err)}`);
    } finally {
      writing = false;
    }
  }

  const saveDebounced = debounce(doSave, 800);

  /** @param {string} path */
  async function loadFile(path) {
    const ed = editor;
    if (!ed) return;
    const seq = ++loadSeq;
    isLoading = true;
    try {
      const content = await readTextFile(path);
      const mtime = await mtimeOf(path);
      if (seq !== loadSeq) return; // entretanto pediu-se outro ficheiro
      currentBaseDir = dirname(path);
      // 1) Extrair frontmatter (preservado fora do Tiptap)
      const { frontmatter, body } = extractFrontmatter(content);
      currentFrontmatter = frontmatter;
      // 2) Converter sintaxe Obsidian (wikilinks, embeds, etc) para HTML
      //    que as extensions reconhecem.
      ed.commands.setContent(preprocessObsidianMarkdown(body));
      originalBody = body;
      baselineBody = serializeBody(ed);
      rawContent = content;
      diskContent = content;
      knownMtime = mtime;
      loadedPath = path;
      appState.dirty = false;
    } catch (err) {
      console.error('Falha ao ler ficheiro:', err);
      toast.error(`Não foi possível abrir o ficheiro: ${errorText(err)}`);
    } finally {
      if (seq === loadSeq) isLoading = false;
    }
  }

  /** Chamado pelo watcher da pasta e quando a janela ganha foco. */
  async function checkExternal() {
    const path = loadedPath;
    if (!path || writing || conflictOpen || isLoading) return;
    const current = await mtimeOf(path);
    if (current === null || knownMtime === null || current === knownMtime) return;
    if (path !== loadedPath || writing) return;
    if (saveDebounced.pending() || appState.dirty) {
      await resolveConflict();
    } else {
      await loadFile(path);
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

  function handleUpdate() {
    if (isLoading || !editor || !loadedPath) return;
    appState.dirty = true;
    saveDebounced(loadedPath);
  }

  /** @param {Event} ev */
  function handleRawInput(ev) {
    const target = /** @type {HTMLTextAreaElement} */ (ev.target);
    rawContent = target.value;
    if (!loadedPath) return;
    appState.dirty = true;
    saveDebounced(loadedPath);
  }

  $effect(() => {
    if (!hostEl) return;
    const instance = new Editor({
      element: hostEl,
      extensions: [
        StarterKit,
        Link.configure({
          openOnClick: false,
          HTMLAttributes: {
            target: '_blank',
            rel: 'noopener noreferrer',
          },
        }),
        FolhaImage,
        TaskList,
        TaskItem.configure({ nested: true }),
        TableKit.configure({ table: { resizable: false } }),
        // Extensions Obsidian
        WikiLink,
        ObsidianEmbed,
        ObsidianHighlight,
        ObsidianTag,
        ObsidianBlockRef,
        ObsidianComment,
        ObsidianCallout,
        Markdown.configure({
          // html: true permite que as tags injetadas pelo preprocessObsidian
          // sejam reconhecidas pelas extensions custom.
          html: true,
          transformPastedText: true,
        }),
      ],
      content: '',
      onUpdate: handleUpdate,
    });
    editor = instance;
    onEditorReady?.(instance);
    return () => {
      saveDebounced.flush();
      onEditorReady?.(null);
      instance.destroy();
      editor = null;
    };
  });

  // Carregar ficheiro quando filePath muda
  $effect(() => {
    const path = filePath;
    const ed = editor;
    if (!ed || !path) return;

    (async () => {
      // Gravar o que estiver pendente do ficheiro anterior antes de trocar.
      await saveDebounced.flush();
      await loadFile(path);
    })();
  });

  // Sincronizar Tiptap e textarea ao alternar entre preview e raw.
  let prevRawMode = false;
  $effect(() => {
    const isRaw = rawMode;
    const ed = editor;
    if (!ed) {
      prevRawMode = isRaw;
      return;
    }
    if (!prevRawMode && isRaw && loadedPath) {
      // preview → raw: o textarea mostra exatamente o que seria gravado.
      rawContent = buildFromEditor().full;
    }
    if (prevRawMode && !isRaw && loadedPath) {
      // raw → preview: se o texto mudou, recarregar o Tiptap a partir dele.
      if (rawContent !== buildFromEditor().full) {
        const { frontmatter, body } = extractFrontmatter(rawContent);
        currentFrontmatter = frontmatter;
        isLoading = true;
        ed.commands.setContent(preprocessObsidianMarkdown(body));
        isLoading = false;
        originalBody = body;
        baselineBody = serializeBody(ed);
      }
    }
    prevRawMode = isRaw;
  });
</script>

<div class="editor-host" bind:this={hostEl} hidden={rawMode}></div>
<textarea
  class="raw-editor"
  hidden={!rawMode}
  value={rawContent}
  oninput={handleRawInput}
  spellcheck="false"
  placeholder="Markdown…"
></textarea>

<style>
  .editor-host,
  .raw-editor {
    max-width: var(--content-max-width, 680px);
    margin: 0 auto;
    padding: 72px 32px 48px;
  }

  .editor-host {
    font-family: var(--font-editor, -apple-system, system-ui, sans-serif);
    font-size: 16px;
    line-height: 1.75;
    color: var(--text-primary, #1a1a1a);
  }

  .raw-editor {
    display: block;
    width: 100%;
    min-height: calc(100vh - 96px);
    box-sizing: border-box;
    font-family: ui-monospace, Menlo, monospace;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text-primary);
    background: var(--bg-editor);
    border: 0;
    outline: none;
    resize: none;
    white-space: pre-wrap;
  }

  [hidden] {
    display: none !important;
  }

  .editor-host :global(.ProseMirror) {
    outline: none;
    min-height: calc(100vh - 96px);
  }

  .editor-host :global(.ProseMirror > *:first-child) {
    margin-top: 0;
  }

  .editor-host :global(.ProseMirror p) {
    margin: 0 0 0.75em;
  }

  .editor-host :global(.ProseMirror h1) {
    font-size: 1.75em;
    font-weight: 600;
    margin: 1em 0 0.5em;
  }

  .editor-host :global(.ProseMirror h2) {
    font-size: 1.4em;
    font-weight: 600;
    margin: 1em 0 0.5em;
  }

  .editor-host :global(.ProseMirror h3) {
    font-size: 1.15em;
    font-weight: 600;
    margin: 1em 0 0.5em;
  }

  .editor-host :global(.ProseMirror ul),
  .editor-host :global(.ProseMirror ol) {
    padding-left: 1.5em;
    margin: 0 0 0.75em;
  }

  .editor-host :global(.ProseMirror blockquote) {
    border-left: 3px solid var(--border-color, rgba(0, 0, 0, 0.15));
    padding-left: 1em;
    color: var(--text-secondary, #666);
    margin: 0 0 0.75em;
  }

  .editor-host :global(.ProseMirror code) {
    background: var(--bg-hover);
    padding: 2px 5px;
    border-radius: 3px;
    font-size: 0.9em;
    font-family: ui-monospace, Menlo, monospace;
  }

  .editor-host :global(.ProseMirror pre) {
    background: var(--bg-hover);
    padding: 12px 14px;
    border-radius: 6px;
    overflow-x: auto;
    font-family: ui-monospace, Menlo, monospace;
    font-size: 0.9em;
    margin: 0 0 0.75em;
  }

  .editor-host :global(.ProseMirror pre code) {
    background: transparent;
    padding: 0;
  }

  .editor-host :global(.ProseMirror hr) {
    border: 0;
    border-top: 1px solid var(--border-color, rgba(0, 0, 0, 0.12));
    margin: 1.5em 0;
  }

  .editor-host :global(.ProseMirror a) {
    color: var(--accent-color, AccentColor);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .editor-host :global(.ProseMirror img) {
    max-width: 100%;
    height: auto;
    border-radius: 6px;
    margin: 0.5em 0;
  }

  /* Task lists (checklists) */
  .editor-host :global(.ProseMirror ul[data-type='taskList']) {
    list-style: none;
    padding-left: 0;
  }
  .editor-host :global(.ProseMirror ul[data-type='taskList'] li) {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    margin-bottom: 2px;
  }
  .editor-host :global(.ProseMirror ul[data-type='taskList'] li > label) {
    flex-shrink: 0;
    margin-top: 6px; /* alinhar com a primeira linha do texto (line-height 1.75) */
    user-select: none;
    display: inline-flex;
  }
  .editor-host :global(.ProseMirror ul[data-type='taskList'] li > div) {
    flex: 1;
    min-width: 0;
  }
  .editor-host
    :global(.ProseMirror ul[data-type='taskList'] input[type='checkbox']) {
    cursor: pointer;
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: #36656b;
  }
  /* texto da tarefa concluída com a cor do check */
  .editor-host
    :global(
      .ProseMirror ul[data-type='taskList'] li[data-checked='true'] > div
    ) {
    color: #36656b;
    text-decoration: line-through;
    text-decoration-color: rgba(54, 101, 107, 0.45);
  }

  /* Tabelas */
  .editor-host :global(.ProseMirror table) {
    border-collapse: collapse;
    table-layout: fixed;
    width: 100%;
    margin: 0 0 1em;
    overflow: hidden;
  }
  .editor-host :global(.ProseMirror table td),
  .editor-host :global(.ProseMirror table th) {
    border: 1px solid var(--border-color);
    padding: 6px 10px;
    vertical-align: top;
    text-align: left;
    min-width: 80px;
    position: relative;
  }
  .editor-host :global(.ProseMirror table th) {
    background: var(--bg-hover);
    font-weight: 600;
  }
  .editor-host :global(.ProseMirror table p) {
    margin: 0;
  }
  .editor-host :global(.ProseMirror table .selectedCell::after) {
    content: '';
    position: absolute;
    inset: 0;
    background: rgba(54, 101, 107, 0.12);
    pointer-events: none;
  }

  /* ─── Obsidian extensions ─────────────────────────────────────────── */

  /* Wikilinks [[X]] */
  .editor-host :global(.ProseMirror a.wiki-link) {
    display: inline-block;
    padding: 1px 6px;
    margin: 0 1px;
    background: rgba(123, 108, 217, 0.12);
    color: #6a4dc4;
    border-radius: 4px;
    text-decoration: none;
    font-size: 0.95em;
    line-height: 1.4;
  }
  .editor-host :global(.ProseMirror a.wiki-link:hover) {
    background: rgba(123, 108, 217, 0.18);
  }

  /* Embed ![[X]] */
  .editor-host :global(.ProseMirror span.obsidian-embed) {
    display: inline-block;
    padding: 1px 6px;
    margin: 0 1px;
    background: rgba(54, 101, 107, 0.1);
    color: #36656b;
    border-radius: 4px;
    font-size: 0.9em;
    line-height: 1.4;
  }

  /* Highlight ==X== */
  .editor-host :global(.ProseMirror mark.obsidian-highlight),
  .editor-host :global(.ProseMirror mark) {
    background: #fff7a8;
    color: inherit;
    padding: 0 2px;
    border-radius: 2px;
  }

  /* Tag #tag */
  .editor-host :global(.ProseMirror span.obsidian-tag) {
    display: inline-block;
    padding: 0 6px;
    background: rgba(0, 0, 0, 0.06);
    color: var(--text-secondary);
    border-radius: 10px;
    font-size: 0.85em;
    line-height: 1.5;
    font-family: ui-monospace, Menlo, monospace;
  }

  /* Block ref ^id */
  .editor-host :global(.ProseMirror span.obsidian-block-ref) {
    color: var(--text-secondary);
    font-family: ui-monospace, Menlo, monospace;
    font-size: 0.8em;
    opacity: 0.7;
  }

  /* Comentário %%X%% */
  .editor-host :global(.ProseMirror span.obsidian-comment) {
    color: var(--text-secondary);
    opacity: 0.5;
    font-style: italic;
  }
  .editor-host :global(.ProseMirror span.obsidian-comment::before) {
    content: '%%';
    opacity: 0.6;
    margin-right: 2px;
  }
  .editor-host :global(.ProseMirror span.obsidian-comment::after) {
    content: '%%';
    opacity: 0.6;
    margin-left: 2px;
  }

  /* Callout > [!type] */
  .editor-host :global(.ProseMirror div.obsidian-callout) {
    border-left: 3px solid var(--callout-color, #6a8fc4);
    background: var(--callout-bg, rgba(106, 143, 196, 0.06));
    border-radius: 0 6px 6px 0;
    padding: 10px 14px;
    margin: 0 0 0.75em;
  }
  .editor-host :global(.ProseMirror div.obsidian-callout > *) {
    margin-bottom: 0.4em;
  }
  .editor-host :global(.ProseMirror div.obsidian-callout > *:last-child) {
    margin-bottom: 0;
  }
  .editor-host :global(.ProseMirror div.obsidian-callout::before) {
    content: attr(data-title) ' ';
    display: block;
    font-weight: 600;
    color: var(--callout-color, #6a8fc4);
    margin-bottom: 0.3em;
  }
  .editor-host :global(.ProseMirror div.obsidian-callout-info) {
    --callout-color: #6a8fc4;
    --callout-bg: rgba(106, 143, 196, 0.08);
  }
  .editor-host :global(.ProseMirror div.obsidian-callout-tip),
  .editor-host :global(.ProseMirror div.obsidian-callout-hint),
  .editor-host :global(.ProseMirror div.obsidian-callout-important) {
    --callout-color: #6ea514;
    --callout-bg: rgba(110, 165, 20, 0.08);
  }
  .editor-host :global(.ProseMirror div.obsidian-callout-warning),
  .editor-host :global(.ProseMirror div.obsidian-callout-caution),
  .editor-host :global(.ProseMirror div.obsidian-callout-attention) {
    --callout-color: #c98700;
    --callout-bg: rgba(201, 135, 0, 0.08);
  }
  .editor-host :global(.ProseMirror div.obsidian-callout-danger),
  .editor-host :global(.ProseMirror div.obsidian-callout-error),
  .editor-host :global(.ProseMirror div.obsidian-callout-failure),
  .editor-host :global(.ProseMirror div.obsidian-callout-bug) {
    --callout-color: #e04232;
    --callout-bg: rgba(224, 66, 50, 0.08);
  }
  .editor-host :global(.ProseMirror div.obsidian-callout-success),
  .editor-host :global(.ProseMirror div.obsidian-callout-done),
  .editor-host :global(.ProseMirror div.obsidian-callout-check) {
    --callout-color: #4a9b3e;
    --callout-bg: rgba(74, 155, 62, 0.08);
  }
  .editor-host :global(.ProseMirror div.obsidian-callout-quote),
  .editor-host :global(.ProseMirror div.obsidian-callout-cite) {
    --callout-color: #888;
    --callout-bg: rgba(0, 0, 0, 0.04);
  }
</style>
