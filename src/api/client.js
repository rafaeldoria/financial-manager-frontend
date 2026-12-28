import { RequestError } from './errors.js';
import { fetchRead } from './read.js';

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
async function csrfHeader(refresh, signal) {
  if (refresh || !csrfToken()) {
    const response = await fetchRead('/sanctum/csrf-cookie', { signal });
    if (!response.ok) throw statusError(response);
  }

  const token = csrfToken();
  if (!token) throw new Error('Could not initialize CSRF protection');

  return { 'X-XSRF-TOKEN': token };
}

/**
 * Sends a JSON write with CSRF protection and returns the raw response. The write itself is never retried.
 * `saves` says whether it saves something the user entered, so that a lost answer must be reported as unconfirmed.
 */
export async function sendJson(path, method, body, { sessionContext, refreshCsrf = false, signal, saves = true } = {}) {
  const headers = {
    ...jsonHeaders,
    'Content-Type': 'application/json',
    ...await csrfHeader(refreshCsrf, signal),
    ...(sessionContext ? { 'X-Session-Context': sessionContext } : {}),
  };

  try {
    return await fetch(path, { method, signal, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new RequestError('offline', { unconfirmed: saves, cause: error });
  }
}

export function retryAfterSeconds(response) {
  const seconds = Number.parseInt(response.headers.get('Retry-After') ?? '', 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

/** The error for a response the caller has no answer for. */
export function statusError(response, { saves = false } = {}) {
  if (response.status >= 500) return new RequestError('unavailable', { unconfirmed: saves });
  if (response.status === 429) return new RequestError('rate-limited', { retryAfter: retryAfterSeconds(response) });
  if (response.status === 409 || response.status === 419) return new RequestError('session-changed');
  return new RequestError('unexpected');
}

/**
 * Calls the protected API and sorts the outcome into one result:
 * `{ ok: true, data, sessionContext }` or `{ ok: false, status, ... }` with a status of
 * signed-out, unverified, session-changed, not-found, rate-limited, or invalid (`errors`, `code`, `balances`).
 * Network failures and unexpected statuses throw. Only `GET` is retried. Pass `saves: false` for a write
 * that changes nothing the user entered, such as a preview.
 */
export async function apiRequest(path, { method = 'GET', body, sessionContext, signal, saves = method !== 'GET' } = {}) {
  const response = method === 'GET'
    ? await fetchRead(path, { signal })
    : await sendJson(path, method, body, { sessionContext, signal, saves });

  if (response.status === 401) return { ok: false, status: 'signed-out' };
  if (response.status === 403) return { ok: false, status: 'unverified' };
  if (response.status === 409 || response.status === 419) return { ok: false, status: 'session-changed' };
  if (response.status === 404) return { ok: false, status: 'not-found' };
  if (response.status === 429) return { ok: false, status: 'rate-limited', retryAfter: retryAfterSeconds(response) };
  if (response.status === 422) {
    const { errors, code, resulting_balances: balances } = await response.json();
    return { ok: false, status: 'invalid', errors, code, balances };
  }
  if (!response.ok) throw statusError(response, { saves });

  const result = { ok: true, sessionContext: response.headers.get('X-Session-Context') };
  if (method === 'GET' && !result.sessionContext) throw new Error('Could not confirm the session');

  if (response.status === 204) return result;

  try {
    return { ...result, data: (await response.json()).data };
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new RequestError('unexpected', { unconfirmed: saves, cause: error });
  }
}

/** The page-level view for a failed result. Unexpected 422 answers on reads are errors, not forms. */
export function failedView({ status, retryAfter, code }) {
  return status === 'invalid' ? { status: 'error', code } : { status, retryAfter };
}

export function rateLimitMessage({ retryAfter }) {
  return retryAfter ? `Too many requests. Wait ${retryAfter} seconds and try again.` : 'Too many requests. Wait a moment and try again.';
}

/** What to tell the user about a request that threw. `fallback` covers the failures with no message of their own. */
export function errorMessage(error, fallback) {
  if (error?.unconfirmed) return 'We could not confirm that your change was saved. Check your history before trying again.';
  if (error?.kind === 'offline') return 'We could not reach the server. Check your internet connection and try again.';
  if (error?.kind === 'unavailable') return 'The server is unavailable right now. Try again in a few moments.';
  if (error?.kind === 'rate-limited') return rateLimitMessage(error);
  return fallback;
}

/** What a form shows for a failed write that stays on the page: field errors or a rate-limit notice. */
export function formFailure(result, message = 'Check the highlighted fields and try again.') {
  return result.status === 'rate-limited' ? { message: rateLimitMessage(result) } : { errors: result.errors, message };
}

/** Loads several resources in one session. A `null` path is skipped and keeps its slot in `data`. */
export async function loadAll(paths, signal) {
  // One failed read already decides the page, so the others stop instead of retrying in the background.
  const group = new AbortController();
  const abort = () => group.abort();
  signal?.addEventListener('abort', abort);
  if (signal?.aborted) abort();

  let results;
  try {
    results = await Promise.all(paths.map((path) => (path ? apiRequest(path, { signal: group.signal }) : null)));
  } catch (error) {
    abort();
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
  }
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
