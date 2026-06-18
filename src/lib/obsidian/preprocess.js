/**
 * Pré-processamento de markdown Obsidian → HTML que as extensions Tiptap
 * reconhecem via parseHTML.
 *
 * Cada extensão tem o seu próprio serializer markdown (registado via
 * addStorage().markdown.serialize) que faz o caminho inverso quando o
 * Tiptap serializa para markdown. Aqui apenas tratamos da entrada.
 *
 * Cuidado importante: code fences (``` ou ~~~) NÃO são transformados, pois
 * o conteúdo é literal.
 */

/** @param {string} s */
function escapeAttr(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** @param {string} s */
function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** @param {string} text */
function transformInlinePatterns(text) {
  // Embed: ![[target]] — tem de vir ANTES dos wikilinks
  text = text.replace(/!\[\[([^\]\n]+?)\]\]/g, (_, target) => {
    return `<span data-embed data-target="${escapeAttr(target.trim())}"></span>`;
  });

  // Wikilinks: [[target]] ou [[target|alias]]
  text = text.replace(
    /\[\[([^\]\n|]+?)(?:\|([^\]\n]+?))?\]\]/g,
    (_, target, alias) => {
      const t = escapeAttr(target.trim());
      const a = alias ? escapeAttr(alias.trim()) : '';
      const display = alias ? escapeHtml(alias.trim()) : escapeHtml(target.trim());
      return `<a data-wiki-link data-target="${t}"${a ? ` data-alias="${a}"` : ''}>${display}</a>`;
    }
  );

  // Highlights: ==text==
  text = text.replace(/==([^=\n][^=]*?[^=\n]|[^=\n])==/g, (_, content) => {
    return `<mark>${escapeHtml(content)}</mark>`;
  });

  // Tags: #tag (não confundir com headings "# " que têm espaço a seguir)
  text = text.replace(
    /(^|[\s>])#([a-zA-Z][\w/-]*)/g,
    (_, prefix, tag) => `${prefix}<span data-obsidian-tag>#${escapeHtml(tag)}</span>`
  );

  // Block refs no fim de bloco: " ^block-id"
  text = text.replace(
    /(\s)\^([a-zA-Z0-9-]+)$/gm,
    (_, sp, id) => `${sp}<span data-block-ref>^${escapeHtml(id)}</span>`
  );

  // Comentários: %%text%% (single-line)
  text = text.replace(/%%([^%\n]+?)%%/g, (_, content) => {
    return `<span data-obsidian-comment>${escapeHtml(content)}</span>`;
  });

  return text;
}

/**
 * Detecta callouts no formato Obsidian e converte para um blockquote
 * com data-callout.
 *   > [!info] Title
 *   > Body line 1
 *   > Body line 2
 * @param {string} markdown
 */
function transformCallouts(markdown) {
  const lines = markdown.split('\n');
  /** @type {string[]} */
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(/^>\s*\[!(\w+)\][-+]?\s*(.*)$/);
    if (m) {
      const type = m[1].toLowerCase();
      const title = m[2] || '';
      const body = [];
      i++;
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        body.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      const bodyMd = body.join('\n');
      out.push(
        `<div data-callout="${escapeAttr(type)}" data-title="${escapeAttr(title)}">\n\n${bodyMd}\n\n</div>`
      );
    } else {
      out.push(lines[i]);
      i++;
    }
  }
  return out.join('\n');
}

/**
 * Aplica preprocessing tendo em conta code fences (que devem passar intactos).
 * @param {string} markdown
 * @returns {string}
 */
export function preprocessObsidianMarkdown(markdown) {
  // Split por code fences ``` ou ~~~
  const fenceRegex = /^(?:```|~~~)[^\n]*\n[\s\S]*?(?:\n```|\n~~~)[ \t]*(?=\n|$)/gm;
  /** @type {{ text: string, isCode: boolean }[]} */
  const parts = [];
  let lastIndex = 0;
  /** @type {RegExpExecArray | null} */
  let match;
  while ((match = fenceRegex.exec(markdown)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: markdown.substring(lastIndex, match.index), isCode: false });
    }
    parts.push({ text: match[0], isCode: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < markdown.length) {
    parts.push({ text: markdown.substring(lastIndex), isCode: false });
  }

  return parts
    .map((p) => {
      if (p.isCode) return p.text;
      // ordem importante: callouts primeiro (block-level), inline depois
      let out = transformCallouts(p.text);
      out = transformInlinePatterns(out);
      return out;
    })
    .join('');
}
