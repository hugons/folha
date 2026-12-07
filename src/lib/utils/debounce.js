/**
 * Debounce com trailing edge. Suporta `.cancel()` e `.flush()` (invoca já
 * a chamada pendente, se houver).
 *
 * @template {(...args: any[]) => any} T
 * @param {T} fn
 * @param {number} delay
 */
export function debounce(fn, delay) {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  /** @type {Parameters<T> | null} */
  let lastArgs = null;

  /** @param {Parameters<T>} args */
  function debounced(...args) {
    lastArgs = args;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      const a = /** @type {Parameters<T>} */ (lastArgs);
      timer = null;
      lastArgs = null;
      fn(...a);
    }, delay);
  }

  debounced.cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    lastArgs = null;
  };

  /** Invoca já a chamada pendente e devolve o seu resultado (ex.: a Promise do save). */
  debounced.flush = () => {
    if (timer !== null && lastArgs !== null) {
      clearTimeout(timer);
      const a = lastArgs;
      timer = null;
      lastArgs = null;
      return fn(...a);
    }
    return undefined;
  };

  debounced.pending = () => timer !== null;

  return debounced;
}
