/**
 * Regras de nomes de ficheiro (puras, sem Tauri, para poderem ser testadas).
 */

const KNOWN_EXT = /\.(md|markdown|html?)$/i;

/**
 * Calcula o novo nome de ficheiro a partir do nome escrito pelo utilizador,
 * mantendo a extensão do ficheiro original (`.md`, `.html`, ...).
 * @param {string} oldName  nome atual, com extensão
 * @param {string} input    o que o utilizador escreveu
 * @returns {string}
 */
export function buildRenamedName(oldName, input) {
  let name = input.trim();
  if (!name) throw new Error('Nome vazio');
  if (/[/\\:\0]/.test(name)) throw new Error('O nome não pode ter / \\ ou :');
  if (name === '.' || name === '..' || name.startsWith('.')) {
    throw new Error('O nome não pode começar por ponto');
  }
  const ext = oldName.match(KNOWN_EXT)?.[0] ?? '.md';
  if (!name.toLowerCase().endsWith(ext.toLowerCase())) name += ext;
  return name;
}

/**
 * Nome para uma cópia de conflito: `Nota (conflito 2026-12-07 14-05).md`
 * @param {string} fileName
 * @param {Date} [date]
 */
export function conflictCopyName(fileName, date = new Date()) {
  const ext = fileName.match(KNOWN_EXT)?.[0] ?? '';
  const base = ext ? fileName.slice(0, -ext.length) : fileName;
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}-${p(date.getMinutes())}`;
  return `${base} (conflito ${stamp})${ext}`;
}
