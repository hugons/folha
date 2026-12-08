import { load } from '@tauri-apps/plugin-store';
import { invoke } from '@tauri-apps/api/core';

const STORE_FILE = 'settings.json';
const KEY_FOLDER = 'folderPath';
const KEY_RECENT = 'recentFolders';
const KEY_COLLAPSED = 'sidebarCollapsed';
const KEY_ZOOM = 'zoom';
const KEY_TOOLBAR_FIXED = 'toolbarFixed';
const MAX_RECENTS = 6; // pasta atual + 5 outras

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3.0;
export const ZOOM_STEP = 0.1;

/** @type {import('@tauri-apps/plugin-store').Store | null} */
let _store = null;
async function getStore() {
  if (!_store) _store = await load(STORE_FILE, { autoSave: true, defaults: {} });
  return _store;
}

class AppState {
  /** @type {string | null} */
  folderPath = $state(null);
  /** @type {string | null} */
  activeFile = $state(null);
  /** @type {string | null} */
  externalFile = $state(null);
  dirty = $state(false);
  /** @type {string[]} */
  recentFolders = $state([]);
  sidebarCollapsed = $state(false);
  /** Nível de zoom da janela (1.0 = 100%). Persistido. */
  zoom = $state(1.0);
  /** Barra de formatação fixa em baixo (true) ou só com seleção (false). Persistido. */
  toolbarFixed = $state(false);
  /** Raw markdown vs preview WYSIWYG — volátil por sessão */
  rawMode = $state(false);
  /** Aviso a mostrar no ecrã de boas-vindas (ex.: a pasta desapareceu). */
  notice = $state('');

  async loadSavedFolder() {
    const store = await getStore();
    const saved = /** @type {string | undefined} */ (await store.get(KEY_FOLDER));
    const recent = /** @type {string[] | undefined} */ (await store.get(KEY_RECENT));
    const collapsed = /** @type {boolean | undefined} */ (await store.get(KEY_COLLAPSED));
    const zoom = /** @type {number | undefined} */ (await store.get(KEY_ZOOM));
    const toolbarFixed = /** @type {boolean | undefined} */ (await store.get(KEY_TOOLBAR_FIXED));
    if (typeof toolbarFixed === 'boolean') this.toolbarFixed = toolbarFixed;
    if (Array.isArray(recent)) this.recentFolders = recent;
    if (typeof collapsed === 'boolean') this.sidebarCollapsed = collapsed;
    if (typeof zoom === 'number' && zoom >= ZOOM_MIN && zoom <= ZOOM_MAX) {
      this.zoom = zoom;
    }
    if (saved) {
      try {
        await invoke('allow_folder_scope', { path: saved });
      } catch (err) {
        // A pasta foi apagada, movida ou renomeada desde a última vez.
        console.error('Pasta guardada indisponível:', err);
        await this.forgetFolder(saved);
        return null;
      }
      this.folderPath = saved;
      // Garantir que a pasta atual está no histórico (primeira corrida após a
      // feature ser introduzida, a lista pode estar vazia).
      if (!this.recentFolders.includes(saved)) {
        this.recentFolders = [saved, ...this.recentFolders].slice(0, MAX_RECENTS);
        await store.set(KEY_RECENT, this.recentFolders);
      }
    }
    return saved ?? null;
  }

  /** @param {string} path */
  async setFolder(path) {
    const store = await getStore();
    await store.set(KEY_FOLDER, path);
    const next = [path, ...this.recentFolders.filter((p) => p !== path)].slice(
      0,
      MAX_RECENTS
    );
    this.recentFolders = next;
    await store.set(KEY_RECENT, next);
    this.folderPath = path;
    this.activeFile = null;
    this.dirty = false;
    this.notice = '';
  }

  /**
   * A pasta deixou de existir (ou de estar acessível): sair dela, tirá-la das
   * recentes e voltar ao ecrã de boas-vindas com um aviso.
   * @param {string} path
   */
  async forgetFolder(path) {
    const name = path.split('/').filter(Boolean).pop() ?? path;
    this.notice = `A pasta "${name}" já não existe ou foi movida.`;
    if (this.folderPath === path) {
      this.folderPath = null;
      this.activeFile = null;
      this.dirty = false;
    }
    const store = await getStore();
    if ((await store.get(KEY_FOLDER)) === path) await store.delete(KEY_FOLDER);
    await this.removeRecent(path);
  }

  /** @param {string} path */
  async removeRecent(path) {
    const store = await getStore();
    this.recentFolders = this.recentFolders.filter((p) => p !== path);
    await store.set(KEY_RECENT, this.recentFolders);
  }

  async toggleSidebar() {
    const store = await getStore();
    this.sidebarCollapsed = !this.sidebarCollapsed;
    await store.set(KEY_COLLAPSED, this.sidebarCollapsed);
  }

  /** @param {boolean} value */
  async setToolbarFixed(value) {
    this.toolbarFixed = value;
    const store = await getStore();
    await store.set(KEY_TOOLBAR_FIXED, value);
  }

  /** @param {number} value */
  async setZoom(value) {
    const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, value));
    this.zoom = clamped;
    const store = await getStore();
    await store.set(KEY_ZOOM, clamped);
  }
}

export const appState = new AppState();
