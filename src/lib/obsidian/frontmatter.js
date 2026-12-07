/**
 * Frontmatter YAML do Obsidian — extract/inject à volta do Tiptap.
 *
 * O Tiptap não compreende frontmatter (vê o `---` como `<hr>`), por isso
 * extraímos antes de carregar e re-injetamos antes de gravar. Isto garante
 * que o YAML fica intacto e o tiptap-markdown não o corrompe.
 */

/**
 * Tenta detectar frontmatter YAML no início do markdown.
 * Frontmatter válido: começa com `---\n` no offset 0, contém YAML, termina
 * com `\n---\n` (ou `\n---` no fim do ficheiro).
 *
 * @param {string} markdown
 * @returns {{ frontmatter: string | null, body: string }}
 *   frontmatter inclui as linhas `---` delimitadoras; body é o resto.
 */
export function extractFrontmatter(markdown) {
  if (!markdown.startsWith('---\n') && !markdown.startsWith('---\r\n')) {
    return { frontmatter: null, body: markdown };
  }
  // procurar o fechamento "---" como linha sozinha
  const closingRegex = /\r?\n---(?:\r?\n|$)/g;
  // saltar a abertura
  closingRegex.lastIndex = 3;
  const match = closingRegex.exec(markdown);
  if (!match) {
    // sem fecho — não consideramos frontmatter válido
    return { frontmatter: null, body: markdown };
  }
  const endOfBlock = match.index + match[0].length;
  const frontmatter = markdown.substring(0, endOfBlock);
  const body = markdown.substring(endOfBlock);
  return { frontmatter, body };
}

/**
 * Re-injeta o frontmatter no início do markdown gravado.
 * @param {string} body
 * @param {string | null} frontmatter
 * @returns {string}
 */
export function injectFrontmatter(body, frontmatter) {
  if (!frontmatter) return body;
  // garantir que há separação entre frontmatter e body
  // Não remover linhas em branco no início do body: fazem parte do ficheiro
  // original e apagá-las gerava um diff a cada gravação.
  if (!frontmatter.endsWith('\n')) frontmatter += '\n';
  return frontmatter + body;
}
