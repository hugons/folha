/**
 * Utilitários para detetar e resolver conflitos com alterações feitas fora
 * do Folha (Obsidian, git pull, sync...).
 */
import { stat, writeTextFile } from '@tauri-apps/plugin-fs';
import { confirm } from '@tauri-apps/plugin-dialog';
import { conflictCopyName } from './names.js';

/**
 * mtime do ficheiro em ms, ou null se não existir / não for possível ler.
 * @param {string} path
 * @returns {Promise<number | null>}
 */
export async function mtimeOf(path) {
  try {
    const info = await stat(path);
    return info.mtime ? new Date(info.mtime).getTime() : null;
  } catch {
    return null;
  }
}

/**
 * Pergunta ao utilizador que versão fica no ficheiro.
 * @param {string} path
 * @returns {Promise<'disk' | 'mine'>}
 */
export async function askConflict(path) {
  const name = path.substring(path.lastIndexOf('/') + 1);
  const useDisk = await confirm(
    `"${name}" foi alterado fora do Folha e tens alterações por gravar. A versão que não escolheres fica guardada numa cópia na mesma pasta.`,
    {
      title: 'Ficheiro alterado no disco',
      kind: 'warning',
      okLabel: 'Usar a versão do disco',
      cancelLabel: 'Manter a minha',
    }
  );
  return useDisk ? 'disk' : 'mine';
}

/**
 * Grava uma cópia ao lado do ficheiro, para a versão "perdedora" de um
 * conflito não desaparecer. Se falhar, pergunta se deve continuar.
 * @param {string} path
 * @param {string} content
 * @returns {Promise<boolean>} true se pode continuar
 */
export async function saveConflictCopy(path, content) {
  const slash = path.lastIndexOf('/');
  const copyPath = `${path.substring(0, slash)}/${conflictCopyName(path.substring(slash + 1))}`;
  try {
    await writeTextFile(copyPath, content);
    return true;
  } catch (err) {
    console.error('Falha a gravar cópia de conflito:', err);
    return confirm(
      'Não foi possível guardar uma cópia da outra versão. Continuar mesmo assim? Essa versão perde-se.',
      {
        title: 'Sem cópia de segurança',
        kind: 'warning',
        okLabel: 'Continuar',
        cancelLabel: 'Cancelar',
      }
    );
  }
}
