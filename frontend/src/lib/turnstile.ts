'use client';

/**
 * Cloudflare Turnstile, loaded on demand.
 *
 * The desk's door answers 400 without an answer whenever the API runs with
 * TURNSTILE_STRICT, so the widget has to be here rather than behind a build flag.
 * Its public half comes from `admin/meta/`, which means a deployment can switch the
 * check on without a new desk release.
 */

declare global {
  interface Window {
    turnstile?: any;
  }
}

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js';

export type TurnstileHandlers = {
  token: (token: string) => void;
  error: (message: string) => void;
};

function loadTurnstile(): Promise<any> {
  if (window.turnstile?.render) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    const done = () => (window.turnstile?.render
      ? resolve(window.turnstile)
      : reject(new Error('Turnstile loaded without its render API.')));
    const failed = () => reject(new Error('The bot check could not be loaded.'));
    const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile]');
    if (existing) {
      existing.addEventListener('load', done, { once: true });
      existing.addEventListener('error', failed, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = TURNSTILE_SRC;
    script.async = true;
    script.dataset.turnstile = '1';
    script.onload = done;
    script.onerror = failed;
    document.head.appendChild(script);
  });
}

/**
 * Draws the widget into `box` and hands every answer back to `handlers`.
 *
 * Returns the wipe. A token is good for one verification and three hundred seconds, so
 * a card that keeps its answer after a refused sign-in is a card whose next press
 * cannot work: the caller wipes, the widget re-answers.
 */
export async function renderTurnstile(
  box: HTMLElement, siteKey: string, handlers: TurnstileHandlers, theme: string,
): Promise<() => void> {
  const api = await loadTurnstile();
  let id = api.render(box, {
    sitekey: siteKey,
    theme,
    callback: (token: string) => handlers.token(token),
    'expired-callback': () => handlers.token(''),
    'timeout-callback': () => handlers.token(''),
    'error-callback': (code: unknown) => handlers.error(
      typeof code === 'string' && code ? code : 'The bot check could not be loaded.'),
  });
  return () => {
    if (id === undefined) return;
    try {
      api.remove(id);
    } catch {
      box.replaceChildren();
    }
    id = undefined;
  };
}
