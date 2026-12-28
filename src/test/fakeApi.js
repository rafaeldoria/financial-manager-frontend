import { vi } from 'vitest';

/** Like the browser's `fetch`, an aborted request rejects instead of waiting for the server. */
function abortable(reply, signal) {
  if (!signal) return reply;

  return Promise.race([reply, new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  })]);
}

/**
 * A stand-in for the Laravel API behind `fetch`. `routes` maps `"METHOD /path"` (query string ignored) to a
 * reply or to a function returning one. A reply is `{ status, body, headers }`; a list of replies is served in order.
 * Every request is recorded in `calls`, so tests can assert what was sent and what was not.
 */
export function fakeApi(routes = {}) {
  const calls = [];
  const queues = new Map();

  const fetch = vi.fn(async (input, init = {}) => {
    // A request aborted before it starts never leaves the browser.
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const method = (init.method ?? 'GET').toUpperCase();
    const url = new URL(input, 'http://localhost');
    const key = `${method} ${url.pathname}`;
    const body = init.body ? JSON.parse(init.body) : undefined;
    const headers = new Headers(init.headers);
    calls.push({ key, method, path: url.pathname, search: url.search, body, headers });

    // The CSRF cookie is answered with success unless a test says otherwise.
    const csrf = key === 'GET /sanctum/csrf-cookie';
    let reply = routes[key] ?? (csrf ? { status: 204 } : undefined);
    if (Array.isArray(reply)) {
      const used = queues.get(key) ?? 0;
      queues.set(key, used + 1);
      reply = reply[Math.min(used, reply.length - 1)];
    }
    if (typeof reply === 'function') reply = await abortable(reply({ body, headers, url }), init.signal);
    if (!reply) throw new Error(`No fake reply for ${key}`);
    if (reply instanceof Error) throw reply;

    const { status = 200, body: payload, headers: extra = {} } = reply;
    if (csrf && status === 204) document.cookie = 'XSRF-TOKEN=csrf%3Dtoken';
    return new Response(status === 204 ? null : JSON.stringify(payload ?? {}), {
      status,
      headers: { 'Content-Type': 'application/json', ...extra },
    });
  });

  vi.stubGlobal('fetch', fetch);

  return {
    calls,
    /** The requests that reached `"METHOD /path"`. */
    sent: (key) => calls.filter((call) => call.key === key),
  };
}

/** A successful read. The `X-Session-Context` header is how the SPA proves every read belongs to one session. */
export const ok = (data, sessionContext = 'session-1') => ({ status: 200, body: { data }, headers: { 'X-Session-Context': sessionContext } });

export const created = (data) => ({ status: 201, body: { data } });

/** A 422 field-error answer. */
export const invalid = (errors) => ({ status: 422, body: { message: 'Invalid.', errors } });

/** The 422 answer for a change that would leave balances negative (backend README, Income). */
export const negativeBalance = (resulting_balances) => ({ status: 422, body: { code: 'negative_balance', resulting_balances } });
