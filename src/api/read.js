import { RequestError } from './errors.js';

// Long enough for a stopped Fly machine to start (about 5 s observed) and the Neon compute to wake.
const timeoutMs = 15_000;
// Two retries, so three attempts in all.
const retryDelaysMs = [1000, 3000];
const transientStatuses = new Set([502, 503, 504]);

let reconnecting = 0;
const listeners = new Set();

function countReconnecting(change) {
  reconnecting += change;
  listeners.forEach((listener) => listener());
}

export function subscribeReconnecting(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether any read is being tried again. */
export const isReconnecting = () => reconnecting > 0;

// The body is read inside the time limit, so a connection lost halfway counts as a failure too.
async function attempt(path, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  if (signal?.aborted) abort();
  const timer = setTimeout(abort, timeoutMs);

  try {
    const response = await fetch(path, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: controller.signal });
    const body = await response.text();
    return new Response(body || null, { status: response.status, headers: response.headers });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }

    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

/**
 * A `GET` that is safe to repeat: a network failure, a timeout, 502, 503, and 504 are tried again.
 * Resolves to the last response; throws `offline` when no attempt got one. Never use it for a write.
 */
export async function fetchRead(path, { signal } = {}) {
  let retrying = false;

  try {
    for (let tries = 0; ; tries += 1) {
      const last = tries === retryDelaysMs.length;
      try {
        const response = await attempt(path, signal);
        if (last || !transientStatuses.has(response.status)) return response;
      } catch (error) {
        if (signal?.aborted) throw error;
        if (last) throw new RequestError('offline', { cause: error });
      }

      if (!retrying) {
        retrying = true;
        countReconnecting(1);
      }
      await wait(retryDelaysMs[tries], signal);
    }
  } finally {
    if (retrying) countReconnecting(-1);
  }
}
