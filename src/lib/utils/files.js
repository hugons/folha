import { open } from '@tauri-apps/plugin-dialog';
import { invoke } from '@tauri-apps/api/core';
import { exists, writeTextFile, rename } from '@tauri-apps/plugin-fs';
import { todayIso } from './dates.js';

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
 * Renomeia um ficheiro. O novo nome é sanitizado: adiciona `.md` se faltar.
 * Falha se o destino já existir (exceto se for o mesmo path).
 * @param {string} oldPath
 * @param {string} folderPath
 * @param {string} newName  — apenas o nome do ficheiro (sem pasta)
 * @returns {Promise<string>} novo caminho
 */
export async function renameFile(oldPath, folderPath, newName) {
  let safeName = newName.trim();
  if (!safeName) throw new Error('Nome vazio');
  if (!safeName.toLowerCase().endsWith('.md')) safeName += '.md';
  const newPath = `${folderPath}/${safeName}`;
  if (newPath === oldPath) return oldPath;
  if (await exists(newPath)) throw new Error('Já existe um ficheiro com esse nome');
  await rename(oldPath, newPath);
  return newPath;
}

