import { readDir, stat, exists } from '@tauri-apps/plugin-fs';
import { appState } from './appState.svelte.js';

/**
 * @typedef {{ name: string, path: string, mtime: Date | null }} FileEntry
 */

class FileList {
  /** @type {FileEntry[]} */
  files = $state([]);
  loading = $state(false);

  /** @param {string | null} folderPath */
  async refresh(folderPath) {
    if (!folderPath) {
      this.files = [];
      return;
    }
    this.loading = true;
    try {
      /** @type {Awaited<ReturnType<typeof readDir>>} */
      let entries;
      try {
        entries = await readDir(folderPath);
      } catch (err) {
        // Pasta apagada/movida enquanto a app estava aberta: voltar ao início
        // em vez de deixar uma sidebar vazia sem explicação.
        const stillThere = await exists(folderPath).catch(() => false);
        if (!stillThere) {
          this.files = [];
          await appState.forgetFolder(folderPath);
          return;
        }
        throw err;
      }
      const mdEntries = entries.filter(
        (e) => e.isFile && /\.(md|html?)$/i.test(e.name)
      );

      const withMtime = await Promise.all(
        mdEntries.map(async (e) => {
          const path = `${folderPath}/${e.name}`;
          // Um ficheiro pode desaparecer entre o readDir e o stat.
          const info = await stat(path).catch(() => null);
          return { name: e.name, path, mtime: info?.mtime ?? null };
        })
      );

      withMtime.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      );

      this.files = withMtime;
    } finally {
      this.loading = false;
    }
  }
}

export const fileList = new FileList();
