<script>
  import { Editor } from '@tiptap/core';
  import InputDialog from './InputDialog.svelte';
  import {
    Bold,
    Italic,
    Strikethrough,
    Code,
    Heading1,
    Heading2,
    Heading3,
    List,
    ListOrdered,
    Quote,
    Braces,
    Minus,
    ListTodo,
    Link as LinkIcon,
    Image as ImageIcon,
    Table as TableIcon,
    FileCode2,
    ArrowLeft,
  } from 'lucide-svelte';

  /**
   * @type {{
   *   editor: Editor | null,
   *   onBack?: () => void,
   *   rawMode?: boolean,
   *   onToggleRaw?: () => void,
   * }}
   */
  let { editor, onBack, rawMode = false, onToggleRaw } = $props();

  /** @type {Record<string, boolean>} */
  let active = $state({});

  let linkDialogOpen = $state(false);
  let imageDialogOpen = $state(false);

  $effect(() => {
    const ed = editor;
    if (!ed) {
      active = {};
      return;
    }
    const update = () => {
      active = {
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        strike: ed.isActive('strike'),
        code: ed.isActive('code'),
        h1: ed.isActive('heading', { level: 1 }),
        h2: ed.isActive('heading', { level: 2 }),
        h3: ed.isActive('heading', { level: 3 }),
        bulletList: ed.isActive('bulletList'),
        orderedList: ed.isActive('orderedList'),
        blockquote: ed.isActive('blockquote'),
        codeBlock: ed.isActive('codeBlock'),
        taskList: ed.isActive('taskList'),
        link: ed.isActive('link'),
      };
    };
    update();
    ed.on('selectionUpdate', update);
    ed.on('transaction', update);
    return () => {
      ed.off('selectionUpdate', update);
      ed.off('transaction', update);
    };
  });

  /** @param {(c: import('@tiptap/core').ChainedCommands) => import('@tiptap/core').ChainedCommands} fn */
  function run(fn) {
    if (!editor) return;
    fn(editor.chain().focus()).run();
  }

  function openLinkDialog() {
    if (!editor) return;
    linkDialogOpen = true;
  }

  /** @param {string} url */
  function handleLinkConfirm(url) {
    linkDialogOpen = false;
    const trimmed = url.trim();
    if (!trimmed || !editor) return;
    const { from, to } = editor.state.selection;
    if (from === to) {
      // Sem seleção — insere o URL como texto do próprio link
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text: trimmed,
          marks: [{ type: 'link', attrs: { href: trimmed } }],
        })
        .run();
    } else {
      editor.chain().focus().setLink({ href: trimmed }).run();
    }
  }

  function openImageDialog() {
    if (!editor) return;
    imageDialogOpen = true;
  }

  /** @param {string} url */
  function handleImageConfirm(url) {
    imageDialogOpen = false;
    const trimmed = url.trim();
    if (!trimmed || !editor) return;
    editor.chain().focus().setImage({ src: trimmed }).run();
  }

  const disabled = $derived(!editor || rawMode);
</script>

<div class="toolbar">
  {#if onBack}
    <button type="button" class="back" title="Voltar" onclick={onBack} aria-label="Voltar">
      <ArrowLeft size={14} />
    </button>
    <div class="sep"></div>
  {/if}

  <div class="group">
    <button
      type="button"
      class:is-active={active.bold}
      {disabled}
      title="Negrito (⌘B)"
      onclick={() => run((c) => c.toggleBold())}
      aria-label="Negrito"
      aria-keyshortcuts="Meta+B"
      aria-pressed={!!active.bold}
    >
      <Bold size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.italic}
      {disabled}
      title="Itálico (⌘I)"
      onclick={() => run((c) => c.toggleItalic())}
      aria-label="Itálico"
      aria-keyshortcuts="Meta+I"
      aria-pressed={!!active.italic}
    >
      <Italic size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.strike}
      {disabled}
      title="Riscado (⌘⇧X)"
      onclick={() => run((c) => c.toggleStrike())}
      aria-label="Riscado"
      aria-keyshortcuts="Meta+Shift+X"
      aria-pressed={!!active.strike}
    >
      <Strikethrough size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.code}
      {disabled}
      title="Código inline (⌘E)"
      onclick={() => run((c) => c.toggleCode())}
      aria-label="Código inline"
      aria-keyshortcuts="Meta+E"
      aria-pressed={!!active.code}
    >
      <Code size={14} />
    </button>
  </div>

  <div class="sep"></div>

  <div class="group">
    <button
      type="button"
      class:is-active={active.h1}
      {disabled}
      title="Título 1 (⌘⌥1)"
      onclick={() => run((c) => c.toggleHeading({ level: 1 }))}
      aria-label="Título 1"
      aria-keyshortcuts="Meta+Alt+1"
      aria-pressed={!!active.h1}
    >
      <Heading1 size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.h2}
      {disabled}
      title="Título 2 (⌘⌥2)"
      onclick={() => run((c) => c.toggleHeading({ level: 2 }))}
      aria-label="Título 2"
      aria-keyshortcuts="Meta+Alt+2"
      aria-pressed={!!active.h2}
    >
      <Heading2 size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.h3}
      {disabled}
      title="Título 3 (⌘⌥3)"
      onclick={() => run((c) => c.toggleHeading({ level: 3 }))}
      aria-label="Título 3"
      aria-keyshortcuts="Meta+Alt+3"
      aria-pressed={!!active.h3}
    >
      <Heading3 size={14} />
    </button>
  </div>

  <div class="sep"></div>

  <div class="group">
    <button
      type="button"
      class:is-active={active.bulletList}
      {disabled}
      title="Lista (⌘⇧8)"
      onclick={() => run((c) => c.toggleBulletList())}
      aria-label="Lista"
      aria-keyshortcuts="Meta+Shift+8"
      aria-pressed={!!active.bulletList}
    >
      <List size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.orderedList}
      {disabled}
      title="Lista numerada (⌘⇧7)"
      onclick={() => run((c) => c.toggleOrderedList())}
      aria-label="Lista numerada"
      aria-keyshortcuts="Meta+Shift+7"
      aria-pressed={!!active.orderedList}
    >
      <ListOrdered size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.taskList}
      {disabled}
      title="Lista de tarefas"
      onclick={() => run((c) => c.toggleTaskList())}
      aria-label="Lista de tarefas"
      aria-pressed={!!active.taskList}
    >
      <ListTodo size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.blockquote}
      {disabled}
      title="Citação (⌘⇧B)"
      onclick={() => run((c) => c.toggleBlockquote())}
      aria-label="Citação"
      aria-keyshortcuts="Meta+Shift+B"
      aria-pressed={!!active.blockquote}
    >
      <Quote size={14} />
    </button>
    <button
      type="button"
      class:is-active={active.codeBlock}
      {disabled}
      title="Bloco de código (⌘⌥C)"
      onclick={() => run((c) => c.toggleCodeBlock())}
      aria-label="Bloco de código"
      aria-keyshortcuts="Meta+Alt+C"
      aria-pressed={!!active.codeBlock}
    >
      <Braces size={14} />
    </button>
    <button
      type="button"
      {disabled}
      title="Linha horizontal"
      onclick={() => run((c) => c.setHorizontalRule())}
      aria-label="Linha horizontal"
    >
      <Minus size={14} />
    </button>
  </div>

  <div class="sep"></div>

  <div class="group">
    <button
      type="button"
      class:is-active={active.link}
      {disabled}
      title="Link"
      onclick={openLinkDialog}
      aria-label="Link"
      aria-pressed={!!active.link}
    >
      <LinkIcon size={14} />
    </button>
    <button
      type="button"
      {disabled}
      title="Imagem"
      onclick={openImageDialog}
      aria-label="Imagem"
    >
      <ImageIcon size={14} />
    </button>
    <button
      type="button"
      {disabled}
      title="Tabela 3×3"
      onclick={() =>
        run((c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))}
      aria-label="Tabela 3×3"
    >
      <TableIcon size={14} />
    </button>
  </div>

  {#if onToggleRaw}
    <div class="sep"></div>
    <button
      type="button"
      class:is-active={rawMode}
      title={rawMode ? 'Vista formatada' : 'Markdown puro'}
      onclick={onToggleRaw}
      aria-label="Markdown puro"
      aria-pressed={rawMode}
    >
      <FileCode2 size={14} />
    </button>
  {/if}
</div>

<InputDialog
  open={linkDialogOpen}
  title="Inserir link"
  label="URL"
  placeholder="https://exemplo.com"
  onConfirm={handleLinkConfirm}
  onCancel={() => (linkDialogOpen = false)}
/>

<InputDialog
  open={imageDialogOpen}
  title="Inserir imagem"
  label="URL"
  placeholder="https://exemplo.com/imagem.png"
  onConfirm={handleImageConfirm}
  onCancel={() => (imageDialogOpen = false)}
/>

<style>
  .toolbar {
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
    z-index: 10;
  }

  .group {
    display: flex;
    gap: 2px;
  }

  .sep {
    width: 1px;
    height: 18px;
    margin: 0 6px;
    background: var(--border-color);
  }

  button {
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
    transition: background 0.12s ease, opacity 0.12s ease;
  }

  button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  button:disabled {
    opacity: 0.35;
    cursor: default;
  }

  button.is-active {
    background: var(--bg-active);
    color: var(--text-primary);
  }

  .back {
    min-width: 30px;
  }
</style>
