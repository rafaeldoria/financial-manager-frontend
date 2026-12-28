import { describe, expect, it } from 'vitest';
import { created, fakeApi, invalid, negativeBalance, ok } from '../test/fakeApi.js';
import { apiRequest, failedView, formFailure, loadAll, rateLimitMessage, sendJson } from './client.js';

describe('apiRequest: reading the status of every answer', () => {
  it.each([
    [401, 'signed-out'],
    [403, 'unverified'],
    [404, 'not-found'],
    [409, 'session-changed'],
    [419, 'session-changed'],
  ])('answers %i as %s', async (status, expected) => {
    fakeApi({ 'GET /api/accounts': { status } });
    expect(await apiRequest('/api/accounts')).toEqual({ ok: false, status: expected });
  });

  it('answers 429 with the seconds from Retry-After', async () => {
    fakeApi({ 'GET /api/accounts': { status: 429, headers: { 'Retry-After': '42' } } });
    expect(await apiRequest('/api/accounts')).toEqual({ ok: false, status: 'rate-limited', retryAfter: 42 });
  });

  it.each(['', 'soon', '0', '-5'])('ignores an unusable Retry-After of %j', async (value) => {
    fakeApi({ 'GET /api/accounts': { status: 429, headers: { 'Retry-After': value } } });
    expect((await apiRequest('/api/accounts')).retryAfter).toBeUndefined();
  });

  it('answers 422 with the field errors', async () => {
    fakeApi({ 'POST /api/accounts': invalid({ name: ['The name field is required.'] }) });
    expect(await apiRequest('/api/accounts', { method: 'POST', body: {} })).toMatchObject({ ok: false, status: 'invalid', errors: { name: ['The name field is required.'] } });
  });

  it('answers a negative balance with the resulting balances per account', async () => {
    fakeApi({ 'DELETE /api/income/4': negativeBalance({ 7: '-30.00' }) });
    expect(await apiRequest('/api/income/4', { method: 'DELETE', body: { confirmed: true } }))
      .toMatchObject({ ok: false, status: 'invalid', code: 'negative_balance', balances: { 7: '-30.00' } });
  });

  it('treats a server failure as an exception, never as data', async () => {
    fakeApi({ 'GET /api/accounts': { status: 500 } });
    await expect(apiRequest('/api/accounts')).rejects.toThrow();
  });

  it('refuses a read that does not carry the session context', async () => {
    fakeApi({ 'GET /api/accounts': { status: 200, body: { data: [] } } });
    await expect(apiRequest('/api/accounts')).rejects.toThrow('Could not confirm the session');
  });

  it('returns the data and session context of a read', async () => {
    fakeApi({ 'GET /api/accounts': ok([{ id: 1 }], 'abc') });
    expect(await apiRequest('/api/accounts')).toEqual({ ok: true, data: [{ id: 1 }], sessionContext: 'abc' });
  });

  it('answers 204 without data', async () => {
    fakeApi({ 'DELETE /api/income/4': { status: 204 } });
    expect(await apiRequest('/api/income/4', { method: 'DELETE', body: { confirmed: true } })).toEqual({ ok: true, sessionContext: null });
  });
});

describe('writes and CSRF protection', () => {
  it('sends the decoded XSRF token, the session context, and the JSON body', async () => {
    const api = fakeApi({ 'POST /api/accounts': created({ id: 1 }) });
    await apiRequest('/api/accounts', { method: 'POST', body: { name: 'Bank' }, sessionContext: 'session-9' });

    const [call] = api.sent('POST /api/accounts');
    expect(call.headers.get('X-XSRF-TOKEN')).toBe('csrf=token');
    expect(call.headers.get('X-Session-Context')).toBe('session-9');
    expect(call.headers.get('Accept')).toBe('application/json');
    expect(call.body).toEqual({ name: 'Bank' });
  });

  it('asks for the CSRF cookie only when it does not have one', async () => {
    const api = fakeApi({ 'POST /api/accounts': created({ id: 1 }) });
    await apiRequest('/api/accounts', { method: 'POST', body: {} });
    await apiRequest('/api/accounts', { method: 'POST', body: {} });

    expect(api.sent('GET /sanctum/csrf-cookie')).toHaveLength(1);
  });

  it('renews the CSRF cookie when the session is about to change', async () => {
    document.cookie = 'XSRF-TOKEN=old';
    const api = fakeApi({ 'POST /api/login': { status: 204 } });
    await sendJson('/api/login', 'POST', {}, { refreshCsrf: true });

    expect(api.sent('GET /sanctum/csrf-cookie')).toHaveLength(1);
    expect(api.sent('POST /api/login')[0].headers.get('X-XSRF-TOKEN')).toBe('csrf=token');
  });

  it('never repeats a write that the server refused with 419', async () => {
    const api = fakeApi({ 'POST /api/transfers': { status: 419 } });
    expect(await apiRequest('/api/transfers', { method: 'POST', body: {} })).toEqual({ ok: false, status: 'session-changed' });
    expect(api.sent('POST /api/transfers')).toHaveLength(1);
  });

  it('never repeats a write after a network failure', async () => {
    const api = fakeApi({ 'POST /api/transfers': new TypeError('Failed to fetch') });
    await expect(apiRequest('/api/transfers', { method: 'POST', body: {} })).rejects.toMatchObject({ kind: 'offline', unconfirmed: true });
    expect(api.sent('POST /api/transfers')).toHaveLength(1);
  });
});

describe('loadAll', () => {
  it('returns every resource in the order requested and keeps the slot of a skipped one', async () => {
    fakeApi({ 'GET /api/a': ok('A'), 'GET /api/b': ok('B') });
    expect(await loadAll([null, '/api/a', '/api/b'])).toEqual({ status: 'ready', sessionContext: 'session-1', data: [undefined, 'A', 'B'] });
  });

  it('reports the access problem of any resource', async () => {
    fakeApi({ 'GET /api/a': ok('A'), 'GET /api/b': { status: 401 } });
    expect(await loadAll(['/api/a', '/api/b'])).toEqual({ status: 'signed-out', retryAfter: undefined });
  });

  it('does not mix reads from two sessions', async () => {
    fakeApi({ 'GET /api/a': ok('A', 'first user'), 'GET /api/b': ok('B', 'second user') });
    expect(await loadAll(['/api/a', '/api/b'])).toEqual({ status: 'session-changed' });
  });

  it('keeps the code of a refused read so the caller can react to it', async () => {
    fakeApi({ 'GET /api/a': { status: 422, body: { code: 'projection_not_prepared' } } });
    expect(await loadAll(['/api/a'])).toEqual({ status: 'error', code: 'projection_not_prepared' });
  });
});

describe('messages for the user', () => {
  it('tells how long to wait when the server says so', () => {
    expect(rateLimitMessage({ retryAfter: 30 })).toBe('Too many requests. Wait 30 seconds and try again.');
    expect(rateLimitMessage({})).toBe('Too many requests. Wait a moment and try again.');
  });

  it('keeps field errors for a form and a notice for a rate limit', () => {
    expect(formFailure({ status: 'invalid', errors: { name: ['x'] } })).toEqual({ errors: { name: ['x'] }, message: 'Check the highlighted fields and try again.' });
    expect(formFailure({ status: 'rate-limited', retryAfter: 5 })).toEqual({ message: 'Too many requests. Wait 5 seconds and try again.' });
  });

  it('shows an unexpected refusal of a read as an error page', () => {
    expect(failedView({ status: 'invalid' })).toEqual({ status: 'error', code: undefined });
    expect(failedView({ status: 'rate-limited', retryAfter: 9 })).toEqual({ status: 'rate-limited', retryAfter: 9 });
  });
});
