import { Menu, Submenu, CheckMenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';

/**
 * Acrescenta ao menu da app (o menu por omissão do Tauri no macOS) a opção
 * "Barra de formatação fixa" (⌘⇧F) no menu View/Visualização.
 * Devolve o item, para o estado poder ser sincronizado depois.
 * @param {{ checked: boolean, onToggle: (checked: boolean) => void }} opts
 */
export async function installAppMenu({ checked, onToggle }) {
  const menu = await Menu.default();
  /** @type {CheckMenuItem} */
  const toolbarItem = await CheckMenuItem.new({
    id: 'toolbar-fixed',
    text: 'Barra de formatação fixa',
    checked,
    accelerator: 'CmdOrCtrl+Shift+F',
    action: async () => onToggle(await toolbarItem.isChecked()),
  });

  /** @type {Submenu | null} */
  let view = null;
  for (const item of await menu.items()) {
    if (item instanceof Submenu && /^(view|visualiza)/i.test(await item.text())) {
      view = item;
      break;
    }
  }
  if (view) {
    await view.prepend([toolbarItem, await PredefinedMenuItem.new({ item: 'Separator' })]);
  } else {
    view = await Submenu.new({ text: 'Visualização', items: [toolbarItem] });
    await menu.insert(view, 3);
  }
  await menu.setAsAppMenu();
  return toolbarItem;
}
