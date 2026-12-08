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
  } from 'lucide-svelte';

  /**
   * Barra de formatação flutuante. Só aparece quando faz falta: com texto
   * selecionado (por cima da seleção) ou com o cursor numa linha vazia
   * (para inserir blocos). Assim nunca fica a tapar o documento.
   * @type {{
   *   editor: Editor | null,
   *   rawMode?: boolean,
   *   fixed?: boolean,
   * }}
   */
  let { editor, rawMode = false, fixed = false } = $props();

  /** @type {HTMLDivElement | undefined} */
  let barEl = $state();
  let visible = $state(false);
  let pos = $state({ top: 0, left: 0 });

  const GAP = 8;

  function reposition() {
    if (fixed) return;
    const ed = editor;
    if (!ed || rawMode || ed.isDestroyed || !ed.isFocused) {
      visible = false;
      return;
    }
    const { selection } = ed.state;
    const { $from: from, empty } = selection;
    const emptyLine = empty && from.parent.isTextblock && from.parent.content.size === 0;
    if (empty && !emptyLine) {
      visible = false;
      return;
    }
    const view = ed.view;
    const area = /** @type {HTMLElement | null} */ (view.dom.closest('.editor-area'));
    if (!area) return;
    const box = area.getBoundingClientRect();
    const a = view.coordsAtPos(selection.from);
    const b = view.coordsAtPos(selection.to);
    const w = barEl?.offsetWidth ?? 520;
    const h = barEl?.offsetHeight ?? 36;
    let top = Math.min(a.top, b.top) - h - GAP;
    // Sem espaço por cima (início do documento): pôr por baixo da seleção.
    if (top < box.top + GAP) top = Math.max(a.bottom, b.bottom) + GAP;
    const mid = (Math.min(a.left, b.left) + Math.max(a.right, b.right)) / 2;
    const left = Math.max(box.left + GAP, Math.min(box.right - w - GAP, mid - w / 2));
    // A seleção saiu da área visível (scroll): esconder.
    const out = b.bottom < box.top || a.top > box.bottom;
    pos = { top: Math.round(top), left: Math.round(left) };
    visible = !out;
  }

  $effect(() => {
    const ed = editor;
    if (!ed) {
      visible = false;
      return;
    }
    /** @param {{ event?: FocusEvent }} [p] */
    const onBlur = (p) => {
      const next = /** @type {Node | null} */ (p?.event?.relatedTarget ?? null);
      if (next && barEl?.contains(next)) return;
      visible = false;
    };
    const onScroll = () => visible && requestAnimationFrame(reposition);
    ed.on('selectionUpdate', reposition);
    ed.on('focus', reposition);
    ed.on('blur', onBlur);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      ed.off('selectionUpdate', reposition);
      ed.off('focus', reposition);
      ed.off('blur', onBlur);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  });

  $effect(() => {
    if (rawMode) visible = false;
  });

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
    // Depois de aplicar um formato a linha pode mudar de altura (ex.: H1).
    const updateAndPlace = () => {
      update();
      if (visible) requestAnimationFrame(reposition);
    };
    ed.on('selectionUpdate', update);
    ed.on('transaction', updateAndPlace);
    return () => {
      ed.off('selectionUpdate', update);
      ed.off('transaction', updateAndPlace);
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

<!-- mousedown sem default: clicar num botão não tira o foco ao editor
     (senão a seleção perdia-se e a barra fechava antes do clique). -->
<div
  bind:this={barEl}
  class="toolbar"
  class:visible={visible || fixed}
  class:fixed
  style:top={fixed ? null : `${pos.top}px`}
  style:left={fixed ? null : `${pos.left}px`}
  role="toolbar"
  aria-label="Formatação"
  aria-hidden={!(visible || fixed)}
  inert={!(visible || fixed)}
  onmousedown={(e) => e.preventDefault()}
>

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
    position: fixed;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
    background: var(--bg-toolbar);
    backdrop-filter: saturate(180%) blur(14px);
    -webkit-backdrop-filter: saturate(180%) blur(14px);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    box-shadow: var(--shadow-floating);
    font-family: var(--font-ui);
    user-select: none;
    z-index: 60;
    opacity: 0;
    pointer-events: none;
    transform: translateY(4px);
    transition: opacity 0.15s ease, transform 0.15s ease;
  }
  .toolbar.visible {
    opacity: 1;
    pointer-events: auto;
    transform: none;
  }
  /* Fixa: pílula centrada no fundo da folha (preferência no menu). */
  .toolbar.fixed {
    position: absolute;
    bottom: 12px;
    left: 50%;
    transform: translateX(-50%);
    border-radius: 999px;
    padding: 4px 8px;
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .toolbar {
      transition: none;
    }
  }

  .group {
    display: flex;
    gap: 2px;
  }

  .sep {
    width: 1px;
    height: 18px;
    margin: 0 4px;
    background: var(--border-color);
  }

  button {
    width: 28px;
    height: 28px;
    padding: 0;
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

  /* lucide-svelte 1.0.1 não aplica `size` em Svelte 5: forçar por CSS. */
  button :global(svg) {
    width: 16px;
    height: 16px;
    stroke-width: 1.75;
  }
</style>
