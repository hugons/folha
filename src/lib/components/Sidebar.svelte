<script>
  import { tick } from 'svelte';
  import FileItem from './FileItem.svelte';
  import FolderPicker from './FolderPicker.svelte';
  import { confirm } from '@tauri-apps/plugin-dialog';
  import { invoke } from '@tauri-apps/api/core';
  import { Plus } from 'lucide-svelte';
  import { fileList } from '$lib/stores/fileList.svelte.js';
  import { appState } from '$lib/stores/appState.svelte.js';
  import { createUntitledNote, renameFile } from '$lib/utils/files.js';
  import { flushDoc, cancelDoc } from '$lib/utils/openDocs.js';
  import { toast } from '$lib/stores/toast.svelte.js';
  import { errorText } from '$lib/utils/errors.js';

  /** @type {string | null} */
  let renamingPath = $state(null);

  /**
   * Põe o foco na linha de um ficheiro (depois de renomear/apagar), para quem
   * usa teclado não ficar sem foco nenhum.
   * @param {string} path
   */
  async function focusRow(path) {
    await tick();
    /** @type {HTMLElement | null} */ (
      document.querySelector(`.file-list button.row[data-path="${CSS.escape(path)}"]`)
    )?.focus();
  }

  /** @param {{ name: string, path: string, mtime: Date | null }} file */
  function handleSelect(file) {
    appState.activeFile = file.path;
  }

  /** @param {{ name: string, path: string, mtime: Date | null }} file */
  function handleStartRename(file) {
    renamingPath = file.path;
  }

  function handleCancelRename() {
    const path = renamingPath;
    renamingPath = null;
    if (path) focusRow(path);
  }

  /**
   * @param {{ name: string, path: string, mtime: Date | null }} file
   * @param {string} newName
   * @param {boolean} [viaKeyboard] confirmado com Enter (não por blur)
   */
  async function handleCommitRename(file, newName, viaKeyboard = false) {
    const wasRenaming = renamingPath === file.path;
    if (!wasRenaming) return;
    renamingPath = null;
    if (!appState.folderPath) return;
    try {
      // Gravar já o que estiver pendente; senão o autosave escrevia depois
      // no path antigo e o ficheiro reaparecia ao lado do renomeado.
      await flushDoc(file.path);
      const newPath = await renameFile(file.path, appState.folderPath, newName);
      if (appState.activeFile === file.path) appState.activeFile = newPath;
      await fileList.refresh(appState.folderPath);
      if (viaKeyboard) await focusRow(newPath);
    } catch (err) {
      console.error('Falha ao renomear:', err);
      toast.error(`Não foi possível renomear: ${errorText(err)}`);
      await fileList.refresh(appState.folderPath);
      if (viaKeyboard) await focusRow(file.path);
    }
  }

  async function handleNew() {
    if (!appState.folderPath) return;
    const newPath = await createUntitledNote(appState.folderPath);
    await fileList.refresh(appState.folderPath);
    appState.activeFile = newPath;
  }

  /** @param {{ name: string, path: string, mtime: Date | null }} file */
  async function handleRequestDelete(file) {
    const displayName = file.name.replace(/\.(md|html?)$/i, '');
    const ok = await confirm(
      `"${displayName}" vai ser movido para o Lixo. Esta ação pode ser desfeita no Finder.`,
      {
        title: 'Apagar ficheiro?',
        kind: 'warning',
        okLabel: 'Apagar',
        cancelLabel: 'Cancelar',
      }
    );
    if (!ok) return;
    try {
      // Gravar o pendente antes (o Lixo fica com a versão mais recente) e
      // descartar o que vier depois, senão o autosave recriava o ficheiro.
      // Para onde vai o foco depois: o ficheiro seguinte (ou o anterior).
      const idx = fileList.files.findIndex((f) => f.path === file.path);
      const neighbour = fileList.files[idx + 1] ?? fileList.files[idx - 1];
      await flushDoc(file.path);
      await invoke('trash_file', { path: file.path });
      cancelDoc(file.path);
      if (appState.activeFile === file.path) appState.activeFile = null;
      if (renamingPath === file.path) renamingPath = null;
      if (appState.folderPath) await fileList.refresh(appState.folderPath);
      if (neighbour) await focusRow(neighbour.path);
    } catch (err) {
      console.error('Falha ao apagar:', err);
      toast.error(`Não foi possível apagar: ${errorText(err)}`);
    }
  }
</script>

<aside class="sidebar" aria-label="Pasta e ficheiros" data-tauri-drag-region>
  <div class="picker-row">
    <FolderPicker />
  </div>

  <ul class="file-list" aria-label="Ficheiros">
    {#each fileList.files as file (file.path)}
      <FileItem
        {file}
        active={appState.activeFile === file.path}
        editing={renamingPath === file.path}
        onSelect={handleSelect}
        onStartRename={handleStartRename}
        onCommitRename={handleCommitRename}
        onCancelRename={handleCancelRename}
        onRequestDelete={handleRequestDelete}
      />
    {/each}
  </ul>

  <div class="footer">
    <button type="button" class="new-btn" onclick={handleNew}>
      <Plus size={14} />
      <span>Novo</span>
    </button>
  </div>
</aside>

<style>
  .sidebar {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg-sidebar);
    border-radius: 12px;
    /* Contorno via box-shadow inset → os 4 lados ficam garantidos sem consumir
       espaço interno; o outer shadow fica por cima. */
    box-shadow: var(--shadow-sidebar);
    font-family: var(--font-ui);
    color: var(--text-primary);
  }

  /* Os cantos arredondados ainda recortam os filhos internos via flex layout,
     mas o dropdown (position: fixed) vai além desta caixa sem ser cortado */
  .picker-row,
  .file-list,
  .footer {
    border-radius: 0;
  }

  /* padding-top deixa espaço para os semáforos */
  .picker-row {
    padding: 54px 10px 8px;
  }

  .file-list {
    flex: 1;
    overflow-y: auto;
    list-style: none;
    margin: 0;
    padding: 8px 0;
  }

  .footer {
    padding: 8px;
  }

  .new-btn {
    width: 100%;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    background: #ebeeeb;
    border: 0;
    border-radius: 6px;
    font-family: inherit;
    font-size: 13px;
    text-align: left;
    color: #616b6d;
    cursor: default;
    transition: background 0.12s ease, color 0.12s ease;
  }
  .new-btn:hover {
    background: #e0e3e0;
    color: #616b6d;
  }
</style>
