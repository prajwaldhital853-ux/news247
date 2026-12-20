import { GateCode } from './types';

export class ApiError extends Error {
  code: GateCode | string;
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, code: string, status: number, data: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

/**
 * The double-submit token the API's security middleware expects on writes.
 *
 * `exposing_csrf` is deliberately readable, it is not a credential, only a proof
 * that this page and the cookie came from the same origin. Sending it on every
 * write, whether or not a session exists yet, is what lets a seat that is already
 * browsing the desk sign in without a 403.
 */
export function csrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(/(?:^|;\s*)exposing_csrf=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : '';
}

/**
 * One door for every console call.
 *
 * The path is relative on purpose: `next.config.ts` rewrites `/api/*` to the API
 * host, so the seat's cookies stay first-party instead of becoming cross-site
 * ones the browser would refuse to send.
 */
export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = options.method || 'GET';
  const init: RequestInit = {
    method,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() }),
    },
  };
  if (options.body !== undefined) init.body = JSON.stringify(options.body);
  return send<T>(path, init);
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path.replace(/^\/+/, '')}`, init);
  const text = await response.text();
  const data = text ? safeParse(text) : {};

  if (!response.ok) {
    const detail = String(data.detail || `The request failed (${response.status}).`);
    // A 500 says nothing anybody can act on, but the API stamps the same id into
    // its own log line, quoting it turns a screenshot into one search.
    const rid = String(data.request_id || '');
    throw new ApiError(
      response.status >= 500 && rid ? `${detail} (id ${rid})` : detail,
      String(data.code || 'error'),
      response.status,
      data,
    );
  }
  return data as T;
}

function safeParse(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text);
  } catch {
    // An HTML error page from the proxy is still an answer the UI has to show.
    return { detail: text.slice(0, 200) };
  }
}
