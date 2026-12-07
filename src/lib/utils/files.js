import { open } from '@tauri-apps/plugin-dialog';
import { invoke } from '@tauri-apps/api/core';
import { exists, writeTextFile, rename } from '@tauri-apps/plugin-fs';
import { todayIso } from './dates.js';
import { buildRenamedName } from './names.js';

export async function pickFolder() {
  const selected = await open({
    directory: true,
    multiple: false,
  });
  if (!selected) return null;
  await invoke('allow_folder_scope', { path: selected });
  return selected;
}

/**
 * Cria um ficheiro vazio `Sem título YYYY-MM-DD.md` na pasta. Se já existir,
 * anexa um sufixo numérico `(2)`, `(3)`, etc. até encontrar um nome livre.
 * @param {string} folderPath
 * @returns {Promise<string>} caminho do ficheiro criado
 */
export async function createUntitledNote(folderPath) {
  const base = `Sem título ${todayIso()}`;
  let name = `${base}.md`;
  let path = `${folderPath}/${name}`;
  let i = 2;
  while (await exists(path)) {
    name = `${base} (${i}).md`;
    path = `${folderPath}/${name}`;
    i += 1;
  }
  await writeTextFile(path, '');
  return path;
}

/**
 * Renomeia um ficheiro, mantendo a extensão original (`.md`, `.html`...).
 * Falha se o destino já existir (exceto se for o mesmo path).
 * @param {string} oldPath
 * @param {string} folderPath
 * @param {string} newName  — apenas o nome do ficheiro (sem pasta)
 * @returns {Promise<string>} novo caminho
 */
export async function renameFile(oldPath, folderPath, newName) {
  const oldName = oldPath.substring(oldPath.lastIndexOf('/') + 1);
  const safeName = buildRenamedName(oldName, newName);
  const newPath = `${folderPath}/${safeName}`;
  if (newPath === oldPath) return oldPath;
  if (await exists(newPath)) throw new Error('Já existe um ficheiro com esse nome');
  await rename(oldPath, newPath);
  return newPath;
}

