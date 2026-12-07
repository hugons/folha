/**
 * Registo dos documentos abertos (Editor / HtmlEditor).
 *
 * Permite a quem apaga, renomeia ou fecha a app garantir que não há uma
 * gravação pendente (debounce) que vá escrever depois no path errado.
 */

/**
 * @typedef {{
 *   getPath: () => string | null,
 *   flush: () => Promise<void>,
 *   cancel: () => void,
 *   checkExternal: () => Promise<void>,
 * }} DocHandle
 */

/** @type {Set<DocHandle>} */
const docs = new Set();

/** @param {DocHandle} doc */
export function registerDoc(doc) {
  docs.add(doc);
  return () => {
    docs.delete(doc);
  };
}

/**
 * Grava já o que estiver pendente para `path`.
 * @param {string} path
 */
export async function flushDoc(path) {
  for (const d of docs) if (d.getPath() === path) await d.flush();
}

/**
 * Descarta gravações pendentes para `path` (ex.: depois de ir para o Lixo).
 * @param {string} path
 */
export function cancelDoc(path) {
  for (const d of docs) if (d.getPath() === path) d.cancel();
}

export async function flushAll() {
  for (const d of docs) {
    try {
      await d.flush();
    } catch (err) {
      console.error('Falha a gravar antes de sair:', err);
    }
  }
}

/** Verifica se algum documento aberto mudou no disco. */
export async function checkExternalAll() {
  for (const d of docs) await d.checkExternal();
}
