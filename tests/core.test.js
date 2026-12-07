// @ts-nocheck (testes em node:test; o projeto não tem @types/node)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergePreservingOriginal } from '../src/lib/utils/merge.js';
import { buildRenamedName, conflictCopyName } from '../src/lib/utils/names.js';
import { preprocessObsidianMarkdown } from '../src/lib/obsidian/preprocess.js';
import { extractFrontmatter, injectFrontmatter } from '../src/lib/obsidian/frontmatter.js';
import { debounce } from '../src/lib/utils/debounce.js';

// ─── merge ───────────────────────────────────────────────────────────

test('merge: sem edições devolve o original byte a byte', () => {
  const original = '* um\n* dois\n\n__negrito__\n';
  const baseline = '- um\n- dois\n\n**negrito**';
  assert.equal(mergePreservingOriginal(original, baseline, baseline), original);
});

test('merge: edição numa linha só mexe nessa linha', () => {
  const original = '# Título\n\n* um\n* dois\n\nParágrafo antigo.\n\n__fim__\n';
  const baseline = '# Título\n\n- um\n- dois\n\nParágrafo antigo.\n\n**fim**';
  const current = '# Título\n\n- um\n- dois\n\nParágrafo novo.\n\n**fim**';
  assert.equal(
    mergePreservingOriginal(original, baseline, current),
    '# Título\n\n* um\n* dois\n\nParágrafo novo.\n\n__fim__\n'
  );
});

test('merge: linha nova no meio entra sem normalizar o resto', () => {
  const original = '* a\n* b\n\ntexto\n';
  const baseline = '- a\n- b\n\ntexto';
  const current = '- a\n- b\n\nlinha nova\n\ntexto';
  assert.equal(
    mergePreservingOriginal(original, baseline, current),
    '* a\n* b\n\nlinha nova\n\ntexto\n'
  );
});

test('merge: apagar uma linha', () => {
  const original = 'a\n\nb\n\nc\n';
  const baseline = 'a\n\nb\n\nc';
  const current = 'a\n\nc';
  assert.equal(mergePreservingOriginal(original, baseline, current), 'a\n\nc\n');
});

test('merge: documento vazio', () => {
  assert.equal(mergePreservingOriginal('', '', 'olá'), 'olá');
  assert.equal(mergePreservingOriginal('olá\n', 'olá', ''), '\n');
});

test('merge: edições sucessivas (original e baseline atualizados após gravar)', () => {
  let original = '* a\n* b\n* c\n';
  let baseline = '- a\n- b\n- c';
  let current = '- a\n- B\n- c';
  const m1 = mergePreservingOriginal(original, baseline, current);
  assert.equal(m1, '* a\n- B\n* c\n');
  original = m1;
  baseline = current;
  current = '- a\n- B\n- C';
  assert.equal(mergePreservingOriginal(original, baseline, current), '* a\n- B\n- C\n');
});

// ─── nomes ───────────────────────────────────────────────────────────

test('rename: mantém .html', () => {
  assert.equal(buildRenamedName('pagina.html', 'nova'), 'nova.html');
  assert.equal(buildRenamedName('pagina.htm', 'nova'), 'nova.htm');
});

test('rename: mantém .md e não duplica extensão', () => {
  assert.equal(buildRenamedName('nota.md', 'outra'), 'outra.md');
  assert.equal(buildRenamedName('nota.md', 'outra.md'), 'outra.md');
  assert.equal(buildRenamedName('nota.md', '  com espaços  '), 'com espaços.md');
});

test('rename: rejeita nomes perigosos', () => {
  for (const bad of ['', '   ', 'a/b', '../x', '..', '.oculto', 'a:b', 'a\\b']) {
    assert.throws(() => buildRenamedName('nota.md', bad), bad);
  }
});

test('conflito: nome da cópia mantém extensão', () => {
  const d = new Date(2026, 11, 7, 9, 5);
  assert.equal(conflictCopyName('Nota.md', d), 'Nota (conflito 2026-12-07 09-05).md');
  assert.equal(conflictCopyName('p.html', d), 'p (conflito 2026-12-07 09-05).html');
});

// ─── preprocess ──────────────────────────────────────────────────────

test('preprocess: não transforma dentro de inline code', () => {
  const out = preprocessObsidianMarkdown('usa `#tag` e `[[link]]` mas #real e [[x]]');
  assert.match(out, /`#tag`/);
  assert.match(out, /`\[\[link\]\]`/);
  assert.match(out, /<span data-obsidian-tag>#real<\/span>/);
  assert.match(out, /data-wiki-link data-target="x"/);
});

test('preprocess: inline code com dois backticks', () => {
  const out = preprocessObsidianMarkdown('``a ` #nao`` e #sim');
  assert.match(out, /``a ` #nao``/);
  assert.match(out, /#sim<\/span>/);
});

test('preprocess: não transforma dentro de code fences', () => {
  const md = 'antes #a\n\n```\n#b [[c]]\n```\n';
  const out = preprocessObsidianMarkdown(md);
  assert.match(out, /```\n#b \[\[c\]\]\n```/);
});

test('preprocess: callout preserva o marcador de fold', () => {
  const out = preprocessObsidianMarkdown('> [!tip]- Título\n> corpo');
  assert.match(out, /data-callout="tip" data-fold="-" data-title="Título"/);
  const out2 = preprocessObsidianMarkdown('> [!note] T\n> c');
  assert.match(out2, /data-fold=""/);
});

// ─── frontmatter ─────────────────────────────────────────────────────

test('frontmatter: round-trip preserva linha em branco a seguir', () => {
  const md = '---\ntags: [a]\n---\n\n# Título\n';
  const { frontmatter, body } = extractFrontmatter(md);
  assert.equal(injectFrontmatter(body, frontmatter), md);
});

// ─── debounce ────────────────────────────────────────────────────────

test('debounce: flush devolve o resultado e pending reflete o estado', async () => {
  const d = debounce(async (/** @type {number} */ x) => x * 2, 1000);
  assert.equal(d.pending(), false);
  d(21);
  assert.equal(d.pending(), true);
  assert.equal(await d.flush(), 42);
  assert.equal(d.pending(), false);
  assert.equal(d.flush(), undefined);
});
