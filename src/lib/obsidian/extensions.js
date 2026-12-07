/**
 * Tiptap extensions para a sintaxe estendida do Obsidian.
 *
 * Cada extension:
 *   - parseHTML: reconhece a tag intermediária injetada pelo preprocess.
 *   - renderHTML: como mostrar visualmente no editor.
 *   - addStorage().markdown.serialize: como converter o nó/mark de volta
 *     para a sintaxe Obsidian quando o utilizador grava.
 */

import { Node, Mark, mergeAttributes } from '@tiptap/core';

// ─── WikiLink [[target|alias]] ─────────────────────────────────────────────
export const WikiLink = Node.create({
  name: 'wikiLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      target: { default: '' },
      alias: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'a[data-wiki-link]',
        getAttrs: (el) => ({
          target: el.getAttribute('data-target') || '',
          alias: el.getAttribute('data-alias') || null,
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const text = node.attrs.alias || node.attrs.target;
    return [
      'a',
      mergeAttributes(HTMLAttributes, {
        'data-wiki-link': '',
        'data-target': node.attrs.target,
        ...(node.attrs.alias ? { 'data-alias': node.attrs.alias } : {}),
        class: 'wiki-link',
        href: '#',
      }),
      text,
    ];
  },

  renderText({ node }) {
    return node.attrs.alias || node.attrs.target;
  },

  addStorage() {
    return {
      markdown: {
        serialize(/** @type {any} */ state, /** @type {any} */ node) {
          const t = node.attrs.target;
          const a = node.attrs.alias;
          state.write(a ? `[[${t}|${a}]]` : `[[${t}]]`);
        },
      },
    };
  },
});

// ─── Embed ![[target]] ─────────────────────────────────────────────────────
export const ObsidianEmbed = Node.create({
  name: 'obsidianEmbed',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      target: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-embed]',
        getAttrs: (el) => ({
          target: el.getAttribute('data-target') || '',
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-embed': '',
        'data-target': node.attrs.target,
        class: 'obsidian-embed',
      }),
      `📎 ${node.attrs.target}`,
    ];
  },

  renderText({ node }) {
    return `![[${node.attrs.target}]]`;
  },

  addStorage() {
    return {
      markdown: {
        serialize(/** @type {any} */ state, /** @type {any} */ node) {
          state.write(`![[${node.attrs.target}]]`);
        },
      },
    };
  },
});

// ─── Highlight ==text== ────────────────────────────────────────────────────
export const ObsidianHighlight = Mark.create({
  name: 'obsidianHighlight',

  parseHTML() {
    return [{ tag: 'mark' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'mark',
      mergeAttributes(HTMLAttributes, { class: 'obsidian-highlight' }),
      0,
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize: {
          open: '==',
          close: '==',
          mixable: true,
          expelEnclosingWhitespace: true,
        },
      },
    };
  },
});

// ─── Tag #tag ──────────────────────────────────────────────────────────────
export const ObsidianTag = Node.create({
  name: 'obsidianTag',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      name: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-obsidian-tag]',
        getAttrs: (el) => ({
          name: (el.textContent || '').replace(/^#/, ''),
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-obsidian-tag': '',
        class: 'obsidian-tag',
      }),
      `#${node.attrs.name}`,
    ];
  },

  renderText({ node }) {
    return `#${node.attrs.name}`;
  },

  addStorage() {
    return {
      markdown: {
        serialize(/** @type {any} */ state, /** @type {any} */ node) {
          state.write(`#${node.attrs.name}`);
        },
      },
    };
  },
});

// ─── Block ref " ^id" ──────────────────────────────────────────────────────
export const ObsidianBlockRef = Node.create({
  name: 'obsidianBlockRef',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      id: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-block-ref]',
        getAttrs: (el) => ({
          id: (el.textContent || '').replace(/^\^/, ''),
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-block-ref': '',
        class: 'obsidian-block-ref',
      }),
      `^${node.attrs.id}`,
    ];
  },

  renderText({ node }) {
    return ` ^${node.attrs.id}`;
  },

  addStorage() {
    return {
      markdown: {
        serialize(/** @type {any} */ state, /** @type {any} */ node) {
          state.write(`^${node.attrs.id}`);
        },
      },
    };
  },
});

// ─── Comment %%text%% ──────────────────────────────────────────────────────
export const ObsidianComment = Node.create({
  name: 'obsidianComment',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      text: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-obsidian-comment]',
        getAttrs: (el) => ({
          text: el.textContent || '',
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-obsidian-comment': '',
        class: 'obsidian-comment',
      }),
      node.attrs.text,
    ];
  },

  renderText({ node }) {
    return `%%${node.attrs.text}%%`;
  },

  addStorage() {
    return {
      markdown: {
        serialize(/** @type {any} */ state, /** @type {any} */ node) {
          state.write(`%%${node.attrs.text}%%`);
        },
      },
    };
  },
});

// ─── Callout > [!type] Title ────────────────────────────────────────────────
export const ObsidianCallout = Node.create({
  name: 'obsidianCallout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      type: { default: 'info' },
      /** Marcador de fold do Obsidian: '' | '-' | '+' */
      fold: { default: '' },
      title: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-callout]',
        getAttrs: (el) => ({
          type: el.getAttribute('data-callout') || 'info',
          fold: el.getAttribute('data-fold') || '',
          title: el.getAttribute('data-title') || '',
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-callout': node.attrs.type,
        'data-fold': node.attrs.fold,
        'data-title': node.attrs.title,
        class: `obsidian-callout obsidian-callout-${node.attrs.type}`,
      }),
      0,
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          /** @type {any} */ state,
          /** @type {any} */ node
        ) {
          const type = node.attrs.type;
          const title = node.attrs.title;
          state.write(`> [!${type}]${node.attrs.fold || ''}`);
          if (title) state.write(` ${title}`);
          state.write('\n');
          // Cada linha do conteúdo prefixada com "> "
          state.wrapBlock('> ', null, node, () => state.renderContent(node));
        },
      },
    };
  },
});
