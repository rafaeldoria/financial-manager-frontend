import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { created, fakeApi, ok } from '../test/fakeApi.js';
import { apiRequest, errorMessage, loadAll } from './client.js';
import { isReconnecting } from './read.js';

const network = () => new TypeError('Failed to fetch');
const never = () => new Promise(() => {});
const settle = (promise) => promise.then((value) => ({ value }), (error) => ({ error }));

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
// A read left waiting by a failed assertion must not leak into the next test.
afterEach(async () => { await vi.runAllTimersAsync(); });

describe('a read that fails for a moment', () => {
  it.each([
    ['a network failure', network()],
    ['502', { status: 502 }],
    ['503', { status: 503 }],
    ['504', { status: 504 }],
  ])('is tried again after %s and returns the data', async (_, failure) => {
    const api = fakeApi({ 'GET /api/accounts': [failure, ok(['A'])] });
    const result = settle(apiRequest('/api/accounts'));
    await vi.advanceTimersByTimeAsync(0);
    expect(isReconnecting()).toBe(true);

    await vi.advanceTimersByTimeAsync(1000);
    expect((await result).value).toMatchObject({ ok: true, data: ['A'] });
    expect(api.sent('GET /api/accounts')).toHaveLength(2);
    expect(isReconnecting()).toBe(false);
  });

  it('waits one second, then three, and stops after three attempts', async () => {
    const api = fakeApi({ 'GET /api/accounts': network() });
    const result = settle(apiRequest('/api/accounts'));

    await vi.advanceTimersByTimeAsync(999);
    expect(api.sent('GET /api/accounts')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(api.sent('GET /api/accounts')).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2999);
    expect(api.sent('GET /api/accounts')).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect((await result).error).toMatchObject({ kind: 'offline' });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.sent('GET /api/accounts')).toHaveLength(3);
    expect(isReconnecting()).toBe(false);
  });

  it.each([502, 503, 504])('reports the server as unavailable when %i persists', async (status) => {
    const api = fakeApi({ 'GET /api/accounts': { status } });
    const result = settle(apiRequest('/api/accounts'));
    await vi.advanceTimersByTimeAsync(4000);

    expect((await result).error).toMatchObject({ kind: 'unavailable', unconfirmed: false });
    expect(api.sent('GET /api/accounts')).toHaveLength(3);
  });

  it('gives each attempt 15 seconds', async () => {
    const api = fakeApi({ 'GET /api/accounts': [never, ok(['A'])] });
    const result = settle(apiRequest('/api/accounts'));

    await vi.advanceTimersByTimeAsync(14_999);
    expect(isReconnecting()).toBe(false);
    await vi.advanceTimersByTimeAsync(1001);

    expect((await result).value).toMatchObject({ data: ['A'] });
    expect(api.sent('GET /api/accounts')).toHaveLength(2);
  });

  it('accepts a slow answer within the limit, as after a cold start', async () => {
    const api = fakeApi({ 'GET /api/accounts': () => new Promise((done) => setTimeout(() => done(ok(['A'])), 14_000)) });
    const result = settle(apiRequest('/api/accounts'));
    await vi.advanceTimersByTimeAsync(14_000);

    expect((await result).value).toMatchObject({ data: ['A'] });
    expect(api.sent('GET /api/accounts')).toHaveLength(1);
  });

  it.each([
    [401, 'signed-out'],
    [409, 'session-changed'],
    [419, 'session-changed'],
    [429, 'rate-limited'],
  ])('is not tried again after %i', async (status, expected) => {
    const api = fakeApi({ 'GET /api/accounts': { status } });
    const result = settle(apiRequest('/api/accounts'));
    await vi.advanceTimersByTimeAsync(60_000);

    expect((await result).value.status).toBe(expected);
    expect(api.sent('GET /api/accounts')).toHaveLength(1);
  });

  it('is not tried again after 500', async () => {
    const api = fakeApi({ 'GET /api/accounts': { status: 500 } });
    const result = settle(apiRequest('/api/accounts'));
    await vi.advanceTimersByTimeAsync(60_000);

    expect((await result).error).toMatchObject({ kind: 'unavailable' });
    expect(api.sent('GET /api/accounts')).toHaveLength(1);
  });

  it('stops when the page that asked is left', async () => {
    const api = fakeApi({ 'GET /api/accounts': network() });
    const controller = new AbortController();
    const result = settle(apiRequest('/api/accounts', { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);

    controller.abort();
    await vi.advanceTimersByTimeAsync(60_000);

    expect((await result).error.name).toBe('AbortError');
    expect(api.sent('GET /api/accounts')).toHaveLength(1);
    expect(isReconnecting()).toBe(false);
  });

  it('stops the other reads of a page once one of them failed for good', async () => {
    const api = fakeApi({ 'GET /api/a': { status: 500 }, 'GET /api/b': { status: 503 } });
    const result = settle(loadAll(['/api/a', '/api/b']));
    await vi.advanceTimersByTimeAsync(60_000);

    expect((await result).error).toMatchObject({ kind: 'unavailable' });
    expect(api.sent('GET /api/b')).toHaveLength(1);
    expect(isReconnecting()).toBe(false);
  });
});

describe('writes are never retried', () => {
  const write = () => settle(apiRequest('/api/transfers', { method: 'POST', body: {} }));

  it.each([
    ['a network failure', network()],
    ['500', { status: 500 }],
    ['502', { status: 502 }],
    ['503', { status: 503 }],
    ['504', { status: 504 }],
  ])('sends a write once after %s and calls the outcome unconfirmed', async (_, reply) => {
    const api = fakeApi({ 'POST /api/transfers': reply });
    const result = write();
    await vi.advanceTimersByTimeAsync(60_000);

    const { error } = await result;
    expect(errorMessage(error, 'fallback')).toBe('We could not confirm that your change was saved. Check your history before trying again.');
    expect(api.sent('POST /api/transfers')).toHaveLength(1);
  });

  it.each(['PATCH', 'DELETE'])('treats a %s with a lost answer the same way', async (method) => {
    const api = fakeApi({ [`${method} /api/transfers/1`]: { status: 503 } });
    const result = settle(apiRequest('/api/transfers/1', { method, body: {} }));
    await vi.advanceTimersByTimeAsync(60_000);

    expect((await result).error).toMatchObject({ unconfirmed: true });
    expect(api.sent(`${method} /api/transfers/1`)).toHaveLength(1);
  });

  it('calls a success with an unreadable body unconfirmed', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 201 }));
    document.cookie = 'XSRF-TOKEN=token';

    expect((await write()).error).toMatchObject({ unconfirmed: true });
  });

  it('tries the CSRF cookie again and then sends the write once', async () => {
    const api = fakeApi({ 'GET /sanctum/csrf-cookie': [network(), { status: 503 }, { status: 204 }], 'POST /api/transfers': created({ id: 1 }) });
    const result = write();
    await vi.advanceTimersByTimeAsync(4000);

    expect((await result).value).toMatchObject({ ok: true });
    expect(api.sent('GET /sanctum/csrf-cookie')).toHaveLength(3);
    expect(api.sent('POST /api/transfers')).toHaveLength(1);
  });

  it.each([
    ['is unreachable', network(), 'We could not reach the server. Check your internet connection and try again.'],
    ['fails', { status: 500 }, 'The server is unavailable right now. Try again in a few moments.'],
    ['is rate limited', { status: 429, headers: { 'Retry-After': '9' } }, 'Too many requests. Wait 9 seconds and try again.'],
  ])('does not send the write, nor call it unconfirmed, when the CSRF cookie %s', async (_, reply, message) => {
    const api = fakeApi({ 'GET /sanctum/csrf-cookie': reply });
    const result = write();
    await vi.advanceTimersByTimeAsync(4000);

    expect(errorMessage((await result).error, 'fallback')).toBe(message);
    expect(api.sent('POST /api/transfers')).toHaveLength(0);
  });

  it('does not ask to check the history for a write that saves nothing', async () => {
    fakeApi({ 'POST /api/installments/1/preview': network() });
    const result = settle(apiRequest('/api/installments/1/preview', { method: 'POST', body: {}, saves: false }));
    await vi.advanceTimersByTimeAsync(0);

    expect((await result).error).toMatchObject({ kind: 'offline', unconfirmed: false });
  });
});
