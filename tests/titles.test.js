// @ts-nocheck (testes em node:test; o projeto não tem @types/node)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractTitle, middleTruncate } from '../src/lib/utils/titles.js';

test('título: primeiro H1 do markdown', () => {
  assert.equal(extractTitle('intro\n\n# AV Chat: **uso**\n\n## Síntese'), 'AV Chat: uso');
});

test('título: frontmatter title ganha ao H1', () => {
  assert.equal(extractTitle('---\ntitle: "Nota X"\ntags: a\n---\n# Outro'), 'Nota X');
});

test('título: H1 depois de frontmatter sem title', () => {
  assert.equal(extractTitle('---\ntags: a\n---\n\n# Depois'), 'Depois');
});

test('título: ignora # dentro de blocos de código e ## não conta', () => {
  assert.equal(extractTitle('```sh\n# comentário\n```\n## Sub\n# Real'), 'Real');
});

test('título: sem H1 devolve vazio', () => {
  assert.equal(extractTitle('só texto\n## h2'), '');
  assert.equal(extractTitle(''), '');
});

test('título: link markdown fica só com o texto', () => {
  assert.equal(extractTitle('# Ver [isto](http://x)'), 'Ver isto');
});

test('título HTML: <title> e depois <h1>', () => {
  assert.equal(extractTitle('<html><title> Olá  mundo </title><h1>x</h1>', true), 'Olá mundo');
  assert.equal(extractTitle('<body><h1 class="a">Só <em>h1</em></h1>', true), 'Só h1');
});

test('truncar ao meio mantém o fim', () => {
  const n = 'av-chat-app-mynos-analise-ga4-v2.md';
  const t = middleTruncate(n, 24);
  assert.equal(t.length, 24);
  assert.ok(t.endsWith('ga4-v2.md'.slice(-10)));
  assert.ok(t.includes('…'));
  assert.equal(middleTruncate('curto.md', 24), 'curto.md');
});
