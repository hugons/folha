<script>
  import { ChevronUp, ChevronDown, X, Replace } from 'lucide-svelte';

  /**
   * @type {{
   *   open: boolean,
   *   replaceVisible: boolean,
   *   onClose: () => void,
   *   onToggleReplace: () => void,
   *   onFindNext: (q: string) => void,
   *   onFindPrev: (q: string) => void,
   *   onReplace: (q: string, r: string) => void,
   *   onReplaceAll: (q: string, r: string) => void,
   *   message?: string,
   * }}
   */
  let {
    open,
    replaceVisible,
    onClose,
    onToggleReplace,
    onFindNext,
    onFindPrev,
    onReplace,
    onReplaceAll,
    message = '',
  } = $props();

  let query = $state('');
  let replaceQuery = $state('');
  /** @type {HTMLInputElement | undefined} */
  let queryEl = $state();

  $effect(() => {
    if (open) {
      queueMicrotask(() => {
        queryEl?.focus();
        queryEl?.select();
      });
    }
  });

  /** @param {KeyboardEvent} ev */
  function handleQueryKey(ev) {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (ev.shiftKey) onFindPrev(query);
      else onFindNext(query);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      onClose();
    }
  }

  /** @param {KeyboardEvent} ev */
  function handleReplaceKey(ev) {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      onReplace(query, replaceQuery);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      onClose();
    }
  }
</script>

{#if open}
  <div class="find-bar" role="dialog" aria-label="Pesquisar no ficheiro">
    <div class="row">
      <input
        bind:this={queryEl}
        bind:value={query}
        onkeydown={handleQueryKey}
        aria-label="Pesquisar"
        aria-describedby="find-status"
        placeholder="Pesquisar…"
        spellcheck="false"
        autocomplete="off"
      />
      <button
        type="button"
        class="icon-btn"
        title="Anterior (⇧↩)"
        onclick={() => onFindPrev(query)}
        disabled={!query}
        aria-label="Anterior"
        aria-keyshortcuts="Shift+Enter"
      >
        <ChevronUp size={14} />
      </button>
      <button
        type="button"
        class="icon-btn"
        title="Próximo (↩)"
        onclick={() => onFindNext(query)}
        disabled={!query}
        aria-label="Próximo"
        aria-keyshortcuts="Enter"
      >
        <ChevronDown size={14} />
      </button>
      <button
        type="button"
        class="icon-btn"
        class:is-active={replaceVisible}
        title="Substituir"
        onclick={onToggleReplace}
        aria-label="Substituir"
        aria-pressed={replaceVisible}
      >
        <Replace size={14} />
      </button>
      <button
        type="button"
        class="icon-btn close"
        title="Fechar (Esc)"
        onclick={onClose}
        aria-label="Fechar"
        aria-keyshortcuts="Escape"
      >
        <X size={14} />
      </button>
    </div>

    {#if replaceVisible}
      <div class="row">
        <input
          bind:value={replaceQuery}
          onkeydown={handleReplaceKey}
          aria-label="Substituir por"
          placeholder="Substituir por…"
          spellcheck="false"
          autocomplete="off"
        />
        <button
          type="button"
          class="text-btn"
          onclick={() => onReplace(query, replaceQuery)}
          disabled={!query}
        >
          Substituir
        </button>
        <button
          type="button"
          class="text-btn"
          onclick={() => onReplaceAll(query, replaceQuery)}
          disabled={!query}
        >
          Todos
        </button>
      </div>
    {/if}

    <!-- Sempre presente: um live region só é anunciado se já existir no DOM
         antes de o texto mudar. -->
    <div id="find-status" class="msg" class:empty={!message} role="status" aria-live="polite">
      {message}
    </div>
  </div>
{/if}

<style>
  /* Barra fixa por baixo da barra de topo da folha: empurra o documento
     para baixo em vez de o tapar. */
  .find-bar {
    flex-shrink: 0;
    padding: 6px 12px 8px;
    border-bottom: 1px solid var(--border-color);
    font-family: var(--font-ui);
  }
  .find-bar .row {
    max-width: 560px;
    margin-left: auto;
    margin-right: auto;
  }
  .find-bar .msg {
    max-width: 560px;
    margin-left: auto;
    margin-right: auto;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .row + .row {
    margin-top: 6px;
  }

  input {
    flex: 1;
    min-width: 0;
    padding: 6px 10px;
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

  .icon-btn,
  .text-btn {
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 0;
    border-radius: 6px;
    color: var(--text-primary);
    cursor: default;
    transition: background 0.12s ease;
  }

  .icon-btn {
    width: 28px;
  }

  .text-btn {
    padding: 0 10px;
    font-family: inherit;
    font-size: 12px;
  }

  .icon-btn:hover:not(:disabled),
  .text-btn:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .icon-btn.is-active {
    background: var(--bg-active);
  }

  .icon-btn:disabled,
  .text-btn:disabled {
    opacity: 0.4;
  }

  .msg {
    margin-top: 6px;
    padding: 0 4px;
    font-size: 11px;
    color: var(--text-secondary);
  }
  .msg.empty {
    margin: 0;
    padding: 0;
  }
</style>
