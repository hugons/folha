/**
 * Gravação com diff mínimo.
 *
 * O tiptap-markdown normaliza o markdown inteiro ao serializar (marcadores de
 * lista, ênfase, escapes, linhas em branco...). Para não reescrever o ficheiro
 * todo quando o utilizador muda um carácter, comparamos três versões:
 *
 *   original  — o texto tal como está no disco
 *   baseline  — a serialização do Tiptap logo após carregar `original`
 *   current   — a serialização do Tiptap agora
 *
 * As zonas onde `baseline` e `current` são iguais não foram tocadas pelo
 * utilizador, por isso mantemos o texto de `original`. Só as zonas alteradas
 * levam a versão serializada.
 */

/** Acima disto (linhas × linhas, depois de cortar prefixo/sufixo) desistimos do diff. */
const MAX_CELLS = 10_000_000;

/**
 * LCS por linhas. Devolve, para cada índice de `a`, o índice correspondente
 * em `b` (ou -1). Corta prefixo e sufixo comuns antes da tabela DP.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {Int32Array | null} null se o ficheiro for grande demais
 */
function matchLines(a, b) {
  const map = new Int32Array(a.length).fill(-1);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    map[start] = start;
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
    map[endA] = endB;
  }
  const n = endA - start;
  const m = endB - start;
  if (n === 0 || m === 0) return map;
  if (n * m > MAX_CELLS || n > 65535 || m > 65535) return null;

  const w = m + 1;
  const dp = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] =
        a[start + i] === b[start + j]
          ? dp[(i + 1) * w + j + 1] + 1
          : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[start + i] === b[start + j]) {
      map[start + i] = start + j;
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return map;
}

/**
 * @param {string[]} x
 * @param {string[]} y
 */
function sameLines(x, y) {
  if (x.length !== y.length) return false;
  for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return false;
  return true;
}

/**
 * Dentro de um bloco em que original e baseline têm o mesmo número de linhas
 * (correspondência 1:1), as linhas da baseline que continuam no atual levam
 * o texto original; as restantes levam o texto atual.
 * @param {string[]} gapO
 * @param {string[]} gapB
 * @param {string[]} gapN
 * @returns {string[]}
 */
function mergeGapPositional(gapO, gapB, gapN) {
  const bToN = matchLines(gapB, gapN);
  if (!bToN) return gapN;
  /** @type {string[]} */
  const out = [];
  let n = 0;
  for (let b = 0; b < gapB.length; b++) {
    const target = bToN[b];
    if (target < 0) continue; // linha apagada
    while (n < target) out.push(gapN[n++]); // linhas novas/alteradas
    out.push(gapO[b]);
    n = target + 1;
  }
  while (n < gapN.length) out.push(gapN[n++]);
  return out;
}

/**
 * @param {string} original
 * @param {string} baseline
 * @param {string} current
 * @returns {string}
 */
export function mergePreservingOriginal(original, baseline, current) {
  if (current === baseline) return original;
  if (baseline === original) return current;

  // O Tiptap não termina com "\n"; o ficheiro normalmente sim. Tratar à parte
  // para o "\n" final não estragar a correspondência entre linhas.
  if (original.endsWith('\n') && !baseline.endsWith('\n') && !current.endsWith('\n')) {
    return mergeLines(original.slice(0, -1), baseline, current) + '\n';
  }
  return mergeLines(original, baseline, current);
}

/**
 * @param {string} original
 * @param {string} baseline
 * @param {string} current
 */
function mergeLines(original, baseline, current) {
  const O = original.split('\n');
  const B = baseline.split('\n');
  const N = current.split('\n');

  const bToO = matchLines(B, O);
  const bToN = matchLines(B, N);
  if (!bToO || !bToN) return current;

  // Âncoras: linhas da baseline presentes no original E no atual.
  // Cada LCS é monotónico, mas a combinação dos dois pode não ser,
  // por isso só aceitamos âncoras que avançam nos três lados.
  /** @type {{ o: number, b: number, n: number }[]} */
  const anchors = [{ o: -1, b: -1, n: -1 }];
  for (let b = 0; b < B.length; b++) {
    const o = bToO[b];
    const n = bToN[b];
    if (o < 0 || n < 0) continue;
    const last = anchors[anchors.length - 1];
    if (o > last.o && n > last.n) anchors.push({ o, b, n });
  }
  anchors.push({ o: O.length, b: B.length, n: N.length });

  /** @type {string[]} */
  const out = [];
  for (let k = 1; k < anchors.length; k++) {
    const prev = anchors[k - 1];
    const cur = anchors[k];
    const gapB = B.slice(prev.b + 1, cur.b);
    const gapN = N.slice(prev.n + 1, cur.n);
    const gapO = O.slice(prev.o + 1, cur.o);
    if (sameLines(gapB, gapN)) {
      out.push(...gapO);
    } else if (gapO.length === gapB.length) {
      // Bloco normalizado linha a linha (ex. "* item" → "- item"): manter as
      // linhas originais que o utilizador não tocou.
      out.push(...mergeGapPositional(gapO, gapB, gapN));
    } else {
      out.push(...gapN);
    }
    if (k < anchors.length - 1) out.push(O[cur.o]);
  }
  return out.join('\n');
}
