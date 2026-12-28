/**
 * A request that ended without an answer the page can act on.
 * `kind` is offline, unavailable, rate-limited, session-changed, or unexpected.
 * `unconfirmed` marks a change that was sent and may or may not have been saved.
 */
export class RequestError extends Error {
  constructor(kind, { unconfirmed = false, retryAfter, cause } = {}) {
    super(`Request failed: ${kind}`, { cause });
    this.name = 'RequestError';
    this.kind = kind;
    this.unconfirmed = unconfirmed;
    this.retryAfter = retryAfter;
  }
}
