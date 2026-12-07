/**
 * Toast global: mensagens curtas para erros que antes só iam para a consola
 * (falha a gravar, renomear, apagar...).
 */
class Toast {
  text = $state('');
  /** @type {'info' | 'error'} */
  kind = $state('info');
  /** @type {ReturnType<typeof setTimeout> | null} */
  #timer = null;

  /**
   * @param {string} text
   * @param {{ kind?: 'info' | 'error', ms?: number }} [opts]
   */
  show(text, { kind = 'info', ms = 4000 } = {}) {
    this.text = text;
    this.kind = kind;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.text = '';
      this.#timer = null;
    }, ms);
  }

  /** @param {string} text */
  error(text) {
    this.show(text, { kind: 'error', ms: 6000 });
  }

  dismiss() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    this.text = '';
  }
}

export const toast = new Toast();
