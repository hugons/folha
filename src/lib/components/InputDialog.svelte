<script>
  /**
   * @type {{
   *   open: boolean,
   *   title: string,
   *   label?: string,
   *   placeholder?: string,
   *   defaultValue?: string,
   *   confirmLabel?: string,
   *   cancelLabel?: string,
   *   onConfirm: (value: string) => void,
   *   onCancel: () => void,
   * }}
   */
  let {
    open,
    title,
    label = '',
    placeholder = '',
    defaultValue = '',
    confirmLabel = 'OK',
    cancelLabel = 'Cancelar',
    onConfirm,
    onCancel,
  } = $props();

  let value = $state('');
  /** @type {HTMLInputElement | undefined} */
  let inputEl = $state();
  /** @type {HTMLDivElement | undefined} */
  let dialogEl = $state();
  const uid = `dlg-${Math.random().toString(36).slice(2, 8)}`;

  $effect(() => {
    if (!open) return;
    // Guardar quem tinha o foco para o devolver ao fechar.
    const previous = /** @type {HTMLElement | null} */ (document.activeElement);
    value = defaultValue;
    queueMicrotask(() => {
      inputEl?.focus();
      inputEl?.select();
    });
    return () => {
      if (previous && document.contains(previous)) previous.focus();
    };
  });

  /**
   * Manter o Tab dentro do diálogo (é modal).
   * @param {KeyboardEvent} ev
   */
  function trapTab(ev) {
    if (ev.key !== 'Tab' || !dialogEl) return;
    const focusables = /** @type {HTMLElement[]} */ ([
      ...dialogEl.querySelectorAll('input, button:not([disabled])'),
    ]);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (ev.shiftKey && document.activeElement === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault();
      first.focus();
    }
  }

  /** @param {KeyboardEvent} ev */
  function handleKeydown(ev) {
    if (!open) return;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      onConfirm(value);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      onCancel();
    }
  }

  function handleBackdrop() {
    onCancel();
  }
</script>

{#if open}
  <div class="backdrop" onmousedown={handleBackdrop} role="presentation"></div>
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby={`${uid}-title`}
    tabindex="-1"
    bind:this={dialogEl}
    onkeydown={trapTab}
    onmousedown={(e) => e.stopPropagation()}
  >
    <h2 id={`${uid}-title`}>{title}</h2>
    {#if label}<label for={`${uid}-input`}>{label}</label>{/if}
    <input
      id={`${uid}-input`}
      aria-label={label ? undefined : title}
      bind:this={inputEl}
      bind:value
      {placeholder}
      onkeydown={handleKeydown}
      spellcheck="false"
      autocomplete="off"
    />
    <div class="actions">
      <button type="button" class="secondary" onclick={onCancel}>
        {cancelLabel}
      </button>
      <button type="button" class="primary" onclick={() => onConfirm(value)}>
        {confirmLabel}
      </button>
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.25);
    z-index: 500;
    backdrop-filter: blur(2px);
  }

  .dialog {
    position: fixed;
    top: 28%;
    left: 50%;
    transform: translateX(-50%);
    min-width: 380px;
    max-width: calc(100vw - 32px);
    padding: 18px 20px 16px;
    background: var(--bg-dropdown);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    box-shadow: var(--shadow-floating);
    z-index: 501;
    font-family: var(--font-ui);
    color: var(--text-primary);
  }

  h2 {
    margin: 0 0 10px;
    font-size: 14px;
    font-weight: 600;
  }

  label {
    display: block;
    font-size: 12px;
    color: var(--text-secondary);
    margin-bottom: 6px;
  }

  input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--text-primary);
    background: var(--bg-editor);
    border: 1px solid var(--border-color);
    border-radius: 6px;
    outline: none;
    transition: border-color 0.12s ease;
  }
  input:focus {
    border-color: var(--accent-color);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 14px;
  }

  button {
    padding: 6px 14px;
    font-family: inherit;
    font-size: 13px;
    border-radius: 6px;
    cursor: default;
    transition: background 0.12s ease;
  }

  button.secondary {
    background: transparent;
    color: var(--text-primary);
    border: 1px solid var(--border-color);
  }
  button.secondary:hover {
    background: var(--bg-hover);
  }

  button.primary {
    background: var(--accent-color);
    color: white;
    border: 0;
  }
  button.primary:hover {
    filter: brightness(0.95);
  }
</style>
