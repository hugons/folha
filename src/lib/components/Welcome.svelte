<script>
  import { pickFolder } from '$lib/utils/files.js';
  import { appState } from '$lib/stores/appState.svelte.js';

  let { onOpen } = $props();

  async function handleClick() {
    const path = await pickFolder();
    if (path) onOpen?.(path);
  }
</script>

<div class="welcome">
  <div class="icon">🍃</div>
  <h1>Folha</h1>
  <p>Abre uma pasta para começar</p>
  {#if appState.notice}
    <p class="notice" role="status">{appState.notice}</p>
  {/if}
  <button onclick={handleClick}>Abrir Pasta...</button>
</div>

<style>
  .welcome {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100vh;
    gap: 12px;
    font-family: var(--font-ui);
    color: var(--text-primary);
    background: var(--bg-editor);
  }

  .icon {
    font-size: 48px;
    margin-bottom: 8px;
  }

  h1 {
    font-size: 22px;
    font-weight: 500;
    margin: 0;
  }

  p {
    margin: 0 0 16px;
    color: var(--text-secondary);
    font-size: 14px;
  }

  .notice {
    margin-top: -8px;
    padding: 8px 14px;
    border-radius: var(--radius-md);
    background: var(--bg-hover);
    color: var(--text-primary);
    font-size: 13px;
  }

  button {
    padding: 8px 20px;
    font-size: 14px;
    font-family: inherit;
    color: var(--text-primary);
    border-radius: 6px;
    border: 1px solid var(--border-color);
    background: transparent;
    cursor: pointer;
    transition: background 0.15s ease;
  }

  button:hover {
    background: var(--bg-hover);
  }

  button:active {
    background: var(--bg-active);
  }
</style>
