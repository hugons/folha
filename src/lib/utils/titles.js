/**
 * Títulos e nomes para mostrar na sidebar (puras, sem Tauri, testáveis).
 */

/**
 * Título legível de um documento: `title:` do frontmatter, primeiro `# H1`
 * (markdown) ou `<title>`/`<h1>` (HTML). Devolve '' se não houver.
 * @param {string} content
 * @param {boolean} [isHtml]
 * @returns {string}
 */
export function extractTitle(content, isHtml = false) {
  if (!content) return '';
  if (isHtml) {
    const m =
      content.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ??
      content.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    return m ? clean(m[1].replace(/<[^>]+>/g, '')) : '';
  }
  let body = content;
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fm) {
    const t = fm[1].match(/^title:\s*(.+)$/m);
    if (t) return clean(t[1].replace(/^["']|["']$/g, ''));
    body = content.slice(fm[0].length);
  }
  let inFence = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const h = line.match(/^#\s+(.+?)\s*#*\s*$/);
    if (h) return clean(h[1].replace(/[*_`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'));
  }
  return '';
}

/** @param {string} s */
function clean(s) {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Trunca ao meio para manter o fim (sufixos tipo `-v2.md` distinguem
 * ficheiros com o mesmo prefixo): `av-chat-app-my…lise-v2.md`.
 * @param {string} name
 * @param {number} [max]
 * @returns {string}
 */
export function middleTruncate(name, max = 28) {
  if (!name || name.length <= max) return name;
  const tail = Math.floor((max - 1) * 0.45);
  const head = max - 1 - tail;
  return `${name.slice(0, head)}…${name.slice(-tail)}`;
}
