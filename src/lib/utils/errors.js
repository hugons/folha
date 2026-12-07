/**
 * Texto curto e legível a partir de um erro (Error, string do Rust/Tauri...).
 * @param {unknown} err
 * @returns {string}
 */
export function errorText(err) {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return 'erro desconhecido';
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}
