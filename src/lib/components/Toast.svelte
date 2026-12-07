<script>
  import { toast } from '$lib/stores/toast.svelte.js';
</script>

<!-- As duas regiões existem sempre: um live region só é anunciado se já
     estiver no DOM antes de o texto mudar. Erros usam role="alert". -->
<div class="toast-region" role="alert">
  {#if toast.text && toast.kind === 'error'}
    <div class="toast error">{toast.text}</div>
  {/if}
</div>
<div class="toast-region" role="status" aria-live="polite">
  {#if toast.text && toast.kind === 'info'}
    <div class="toast">{toast.text}</div>
  {/if}
</div>

<style>
  .toast-region {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 100;
    pointer-events: none;
  }

  .toast {
    padding: 8px 18px;
    background: rgba(30, 31, 39, 0.92);
    color: #fff;
    border-radius: 20px;
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
    backdrop-filter: blur(10px);
    animation: toast-in 0.18s ease-out;
  }

  .toast.error {
    background: rgba(160, 32, 32, 0.94);
  }

  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .toast {
      animation: none;
    }
  }
</style>
