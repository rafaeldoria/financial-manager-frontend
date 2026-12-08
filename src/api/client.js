const jsonHeaders = { Accept: 'application/json' };
const csrfCookie = 'XSRF-TOKEN=';

// Statuses that replace the whole page; the rest of a failed write is answered inside its form.
const accessStatuses = new Set(['signed-out', 'unverified', 'session-changed']);

/** The user must sign in, verify, or reload before anything else can work. */
export const isAccessStatus = (status) => accessStatuses.has(status);

/** The failed write replaces the page: an access problem or a record that no longer exists. */
export const isPageStatus = (status) => status === 'not-found' || accessStatuses.has(status);

function csrfToken() {
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith(csrfCookie));
  return cookie ? decodeURIComponent(cookie.slice(csrfCookie.length)) : null;
}

// Laravel renews the XSRF cookie on every response, so the cookie request is only needed
// when none exists or when the session is about to change (sign-in, registration).
async function csrfHeader(refresh) {
  if (refresh || !csrfToken()) {
    const response = await fetch('/sanctum/csrf-cookie', { headers: jsonHeaders });
    if (!response.ok) throw new Error('Could not initialize CSRF protection');
  }

  const token = csrfToken();
  if (!token) throw new Error('Could not initialize CSRF protection');

  return { 'X-XSRF-TOKEN': token };
}

/** Sends a JSON write with CSRF protection and returns the raw response. Never retries. */
export async function sendJson(path, method, body, { sessionContext, refreshCsrf = false, signal } = {}) {
  return fetch(path, {
    method,
    signal,
    headers: {
      ...jsonHeaders,
      'Content-Type': 'application/json',
      ...await csrfHeader(refreshCsrf),
      ...(sessionContext ? { 'X-Session-Context': sessionContext } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function retryAfterSeconds(response) {
  const seconds = Number.parseInt(response.headers.get('Retry-After') ?? '', 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

/**
 * Calls the protected API and sorts the outcome into one result:
 * `{ ok: true, data, sessionContext }` or `{ ok: false, status, ... }` with a status of
 * signed-out, unverified, session-changed, not-found, rate-limited, or invalid (`errors`, `code`, `balances`).
 * Network failures and unexpected statuses throw.
 */
export async function apiRequest(path, { method = 'GET', body, sessionContext, signal } = {}) {
  const response = method === 'GET'
    ? await fetch(path, { headers: jsonHeaders, cache: 'no-store', signal })
    : await sendJson(path, method, body, { sessionContext, signal });

  if (response.status === 401) return { ok: false, status: 'signed-out' };
  if (response.status === 403) return { ok: false, status: 'unverified' };
  if (response.status === 409 || response.status === 419) return { ok: false, status: 'session-changed' };
  if (response.status === 404) return { ok: false, status: 'not-found' };
  if (response.status === 429) return { ok: false, status: 'rate-limited', retryAfter: retryAfterSeconds(response) };
  if (response.status === 422) {
    const { errors, code, resulting_balances: balances } = await response.json();
    return { ok: false, status: 'invalid', errors, code, balances };
  }
  if (!response.ok) throw new Error(`Unexpected response ${response.status}`);

  const result = { ok: true, sessionContext: response.headers.get('X-Session-Context') };
  if (method === 'GET' && !result.sessionContext) throw new Error('Could not confirm the session');

  return response.status === 204 ? result : { ...result, data: (await response.json()).data };
}

/** The page-level view for a failed result. Unexpected 422 answers on reads are errors, not forms. */
export function failedView({ status, retryAfter, code }) {
  return status === 'invalid' ? { status: 'error', code } : { status, retryAfter };
}

export function rateLimitMessage({ retryAfter }) {
  return retryAfter ? `Too many requests. Wait ${retryAfter} seconds and try again.` : 'Too many requests. Wait a moment and try again.';
}

/** What a form shows for a failed write that stays on the page: field errors or a rate-limit notice. */
export function formFailure(result, message = 'Check the highlighted fields and try again.') {
  return result.status === 'rate-limited' ? { message: rateLimitMessage(result) } : { errors: result.errors, message };
}

/** Loads several resources in one session. A `null` path is skipped and keeps its slot in `data`. */
export async function loadAll(paths, signal) {
  const results = await Promise.all(paths.map((path) => (path ? apiRequest(path, { signal }) : null)));
  const loaded = results.filter(Boolean);
  const failed = loaded.find((result) => !result.ok);
  if (failed) return failedView(failed);
  if (new Set(loaded.map((result) => result.sessionContext)).size > 1) return { status: 'session-changed' };

  return { status: 'ready', sessionContext: loaded[0].sessionContext, data: results.map((result) => result?.data) };
}

export async function loadOne(path, signal) {
  const loaded = await loadAll([path], signal);
  return loaded.status === 'ready' ? { ...loaded, data: loaded.data[0] } : loaded;
}
