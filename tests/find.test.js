// @ts-nocheck (testes em node:test; o projeto não tem @types/node)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Schema } from '@tiptap/pm/model';
import { findMatchesInDoc } from '../src/lib/utils/find.js';
import { errorText } from '../src/lib/utils/errors.js';

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*' },
    text: { group: 'inline' },
    tag: { group: 'inline', inline: true, atom: true, attrs: { name: {} } },
  },
  marks: { strong: {} },
});
const t = (s, marks = []) => schema.text(s, marks);
const para = (...c) => schema.node('paragraph', null, c);
const doc = (...c) => schema.node('doc', null, c);

test('find: posições batem certo com o texto do documento', () => {
  const d = doc(para(t('Olá mundo, olá')), para(t('outro OLÁ')));
  const ms = findMatchesInDoc(d, 'olá');
  assert.equal(ms.length, 3);
  for (const m of ms) assert.equal(d.textBetween(m.from, m.to).toLowerCase(), 'olá');
});

test('find: atravessa marks (texto meio a negrito)', () => {
  const strong = schema.marks.strong.create();
  const d = doc(para(t('ab'), t('cd', [strong]), t('ef')));
  const ms = findMatchesInDoc(d, 'bcde');
  assert.equal(ms.length, 1);
  assert.equal(d.textBetween(ms[0].from, ms[0].to), 'bcde');
});

test('find: não atravessa nós inline (tags, wikilinks)', () => {
  const d = doc(para(t('ab'), schema.node('tag', { name: 'x' }), t('cd')));
  assert.equal(findMatchesInDoc(d, 'bc').length, 0);
  const ms = findMatchesInDoc(d, 'cd');
  assert.equal(ms.length, 1);
  assert.equal(d.textBetween(ms[0].from, ms[0].to), 'cd');
});

test('find: não atravessa parágrafos e pesquisa vazia não encontra nada', () => {
  const d = doc(para(t('fim')), para(t('início')));
  assert.equal(findMatchesInDoc(d, 'mi').length, 0);
  assert.equal(findMatchesInDoc(d, '').length, 0);
});

test('errorText: Error, string do Rust e textos longos', () => {
  assert.equal(errorText(new Error('sem acesso')), 'sem acesso');
  assert.equal(errorText('Fora das pastas autorizadas: /x'), 'Fora das pastas autorizadas: /x');
  assert.equal(errorText(null), 'erro desconhecido');
  assert.ok(errorText('a'.repeat(300)).length <= 118);
});
