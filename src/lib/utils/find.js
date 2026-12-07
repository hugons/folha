/**
 * Find/replace utilities — strategy depende do tipo de editor activo.
 */

/** Escapa string para uso seguro em RegExp */
export function escapeRegex(/** @type {string} */ s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ─── Textarea (raw mode) ────────────────────────────────────────────

/**
 * @param {HTMLTextAreaElement | null | undefined} textarea
 * @param {string} query
 * @param {'forward' | 'backward'} direction
 * @returns {boolean}
 */
export function findInTextarea(textarea, query, direction = 'forward') {
  if (!textarea || !query) return false;
  const value = textarea.value;
  const cursor =
    direction === 'forward' ? textarea.selectionEnd : textarea.selectionStart;
  let idx;
  if (direction === 'forward') {
    idx = value.indexOf(query, cursor);
    if (idx === -1) idx = value.indexOf(query);
  } else {
    idx = value.lastIndexOf(query, cursor - 1);
    if (idx === -1) idx = value.lastIndexOf(query);
  }
  if (idx === -1) return false;
  textarea.focus();
  textarea.setSelectionRange(idx, idx + query.length);
  // garantir que o match fica visível
  textarea.blur();
  textarea.focus();
  return true;
}

/**
 * @param {HTMLTextAreaElement | null | undefined} textarea
 * @param {string} query
 * @param {string} replacement
 * @returns {boolean}
 */
export function replaceInTextarea(textarea, query, replacement) {
  if (!textarea) return false;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = textarea.value.substring(start, end);
  if (selected !== query) return false;
  const newValue =
    textarea.value.substring(0, start) +
    replacement +
    textarea.value.substring(end);
  textarea.value = newValue;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.setSelectionRange(
    start + replacement.length,
    start + replacement.length
  );
  return true;
}

/**
 * @param {HTMLTextAreaElement | null | undefined} textarea
 * @param {string} query
 * @param {string} replacement
 * @returns {number} número de substituições
 */
export function replaceAllInTextarea(textarea, query, replacement) {
  if (!textarea || !query) return 0;
  const value = textarea.value;
  const newValue = value.split(query).join(replacement);
  if (newValue === value) return 0;
  textarea.value = newValue;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  return (value.match(new RegExp(escapeRegex(query), 'g')) || []).length;
}

// ─── Tiptap (WYSIWYG) ────────────────────────────────────────────────

/**
 * Substitui todas as ocorrências no documento do Tiptap numa única transação.
 * Só mexe no texto visível: wikilinks, tags, URLs de links e o resto da
 * sintaxe ficam intactos, e as marks (negrito, itálico...) mantêm-se.
 * Limitação: não apanha ocorrências partidas entre marks diferentes
 * (ex. "ab" com o "a" a negrito).
 * @param {import('@tiptap/core').Editor | null | undefined} editor
 * @param {string} query
 * @param {string} replacement
 * @returns {number}
 */
export function replaceAllInEditor(editor, query, replacement) {
  if (!editor || !query) return 0;
  const { state } = editor;
  /** @type {[number, number][]} */
  const ranges = [];
  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    let i = node.text.indexOf(query);
    while (i !== -1) {
      ranges.push([pos + i, pos + i + query.length]);
      i = node.text.indexOf(query, i + query.length);
    }
  });
  if (ranges.length === 0) return 0;
  const tr = state.tr;
  // Do fim para o início, para as posições anteriores não mudarem.
  for (let k = ranges.length - 1; k >= 0; k--) {
    const [from, to] = ranges[k];
    if (replacement) tr.insertText(replacement, from, to);
    else tr.delete(from, to);
  }
  editor.view.dispatch(tr);
  return ranges.length;
}

/**
 * Ocorrências de `query` (sem distinguir maiúsculas) no documento do Tiptap,
 * por bloco de texto. Nós inline que não são texto (wikilinks, tags...)
 * contam como um separador, por isso um match nunca os atravessa.
 * @param {import('@tiptap/pm/model').Node} doc
 * @param {string} query
 * @returns {{ from: number, to: number }[]}
 */
export function findMatchesInDoc(doc, query) {
  /** @type {{ from: number, to: number }[]} */
  const matches = [];
  const q = query.toLowerCase();
  if (!q) return matches;
  doc.descendants((block, blockPos) => {
    if (!block.isTextblock) return true;
    let text = '';
    /** @type {number[]} posição no doc de cada carácter de `text` */
    const positions = [];
    block.forEach((child, offset) => {
      const start = blockPos + 1 + offset;
      if (child.isText && child.text) {
        for (let i = 0; i < child.text.length; i++) positions.push(start + i);
        text += child.text;
      } else {
        positions.push(-1);
        text += '\uFFFC';
      }
    });
    const lower = text.toLowerCase();
    let i = lower.indexOf(q);
    while (i !== -1) {
      const from = positions[i];
      const last = positions[i + q.length - 1];
      if (from >= 0 && last >= 0) matches.push({ from, to: last + 1 });
      i = lower.indexOf(q, i + 1);
    }
    return false;
  });
  return matches;
}

/**
 * Seleciona a ocorrência seguinte/anterior a partir da seleção atual,
 * dando a volta ao documento. Só procura no editor (não na sidebar).
 * @param {import('@tiptap/core').Editor | null | undefined} editor
 * @param {string} query
 * @param {'forward' | 'backward'} direction
 * @returns {{ index: number, total: number } | null}
 */
export function findInEditor(editor, query, direction = 'forward') {
  if (!editor || !query) return null;
  const matches = findMatchesInDoc(editor.state.doc, query);
  if (matches.length === 0) return null;
  const { from, to } = editor.state.selection;
  let index;
  if (direction === 'forward') {
    index = matches.findIndex((m) => m.from >= to && !(m.from === from && m.to === to));
    if (index === -1) index = 0;
  } else {
    index = -1;
    for (let k = matches.length - 1; k >= 0; k--) {
      if (matches[k].to <= from && !(matches[k].from === from && matches[k].to === to)) {
        index = k;
        break;
      }
    }
    if (index === -1) index = matches.length - 1;
  }
  const m = matches[index];
  editor.chain().setTextSelection(m).scrollIntoView().run();
  return { index, total: matches.length };
}

/**
 * Substitui a seleção do editor se corresponder à pesquisa.
 * @param {import('@tiptap/core').Editor | null | undefined} editor
 * @param {string} query
 * @param {string} replacement
 * @returns {boolean}
 */
export function replaceInEditor(editor, query, replacement) {
  if (!editor || !query) return false;
  const { from, to } = editor.state.selection;
  const selected = editor.state.doc.textBetween(from, to);
  if (selected.toLowerCase() !== query.toLowerCase()) return false;
  const tr = editor.state.tr;
  if (replacement) tr.insertText(replacement, from, to);
  else tr.delete(from, to);
  editor.view.dispatch(tr);
  return true;
}

// ─── Window-based (iframe HTML editor) ───────────────────────────────

/**
 * Usa `window.find()` (suportado em WebKit, deprecated mas funcional em macOS).
 * @param {Window | null | undefined} win
 * @param {string} query
 * @param {'forward' | 'backward'} direction
 * @returns {boolean}
 */
export function findInWindow(win, query, direction = 'forward') {
  if (!win || !query) return false;
  // signature: find(text, caseSensitive, backwards, wrapAround, wholeWord,
  //                searchInFrames, showDialog)
  const w = /** @type {any} */ (win);
  return !!w.find(query, false, direction === 'backward', true, false, false, false);
}

/**
 * Substitui a selecção actual se for igual ao query.
 * @param {Document | null | undefined} doc
 * @param {string} query
 * @param {string} replacement
 * @param {Element | null} [scopeEl] se passado, exige que a selecção esteja dentro
 * @returns {boolean}
 */
export function replaceSelection(doc, query, replacement, scopeEl = null) {
  if (!doc) return false;
  const sel = doc.getSelection();
  if (!sel || sel.toString() !== query) return false;
  if (scopeEl && sel.anchorNode && !scopeEl.contains(sel.anchorNode)) {
    return false;
  }
  doc.execCommand('insertText', false, replacement);
  return true;
}

/**
 * Substitui todas as ocorrências dentro de um elemento, percorrendo text nodes.
 * Preserva a estrutura HTML.
 * @param {Element | null | undefined} root
 * @param {string} query
 * @param {string} replacement
 * @returns {number}
 */
export function replaceAllInElement(root, query, replacement) {
  if (!root || !query) return 0;
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let count = 0;
  /** @type {Node | null} */
  let node;
  while ((node = walker.nextNode())) {
    const text = node.nodeValue;
    if (text && text.includes(query)) {
      count += text.split(query).length - 1;
      node.nodeValue = text.split(query).join(replacement);
    }
  }
  return count;
}
