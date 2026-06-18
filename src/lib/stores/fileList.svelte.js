import { readDir, stat } from '@tauri-apps/plugin-fs';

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
      const entries = await readDir(folderPath);
      const mdEntries = entries.filter(
        (e) => e.isFile && /\.(md|html?)$/i.test(e.name)
      );

      const withMtime = await Promise.all(
        mdEntries.map(async (e) => {
          const path = `${folderPath}/${e.name}`;
          const info = await stat(path);
          return { name: e.name, path, mtime: info.mtime };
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
