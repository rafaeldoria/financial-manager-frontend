import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../test/fakeApi.js';
import { loadProjection, prepareProjection } from './projection.js';

const prepare = (complete) => ({ status: 200, body: { data: { complete } } });

// Backend README, Recurring entries: "repeat [prepare] until data.complete is true"; reads are refused with
// 422 projection_not_prepared until then.
describe('prepareProjection', () => {
  it('repeats the preparation until the server reports it complete', async () => {
    const api = fakeApi({ 'POST /api/cash-flow/prepare': [prepare(false), prepare(false), prepare(true)] });

    expect(await prepareProjection('2026-12', 'session-1')).toEqual({ status: 'ready' });
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(3);
    expect(api.sent('POST /api/cash-flow/prepare').every((call) => call.body.month === '2026-12')).toBe(true);
  });

  it('prepares once when the first answer is complete', async () => {
    const api = fakeApi({ 'POST /api/cash-flow/prepare': prepare(true) });
    await prepareProjection('2026-12', 'session-1');
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(1);
  });

  it('gives up with an explanation after a bounded number of batches', async () => {
    const api = fakeApi({ 'POST /api/cash-flow/prepare': prepare(false) });
    const result = await prepareProjection('2026-12', 'session-1');

    expect(result.status).toBe('error');
    expect(result.message).toMatch(/could not prepare/i);
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(20);
  });

  it.each([
    [401, 'signed-out'], [403, 'unverified'], [419, 'session-changed'], [429, 'rate-limited'],
  ])('stops at the first %i answer', async (status, expected) => {
    const api = fakeApi({ 'POST /api/cash-flow/prepare': [{ status }, prepare(true)] });

    expect((await prepareProjection('2026-12', 'session-1')).status).toBe(expected);
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(1);
  });

  it('keeps the wait the server asked for', async () => {
    fakeApi({ 'POST /api/cash-flow/prepare': { status: 429, headers: { 'Retry-After': '12' } } });
    expect(await prepareProjection('2026-12', 'session-1')).toEqual({ status: 'rate-limited', retryAfter: 12 });
  });

  it('stops preparing when the page is left', async () => {
    const api = fakeApi({ 'POST /api/cash-flow/prepare': prepare(false) });
    const controller = new AbortController();
    controller.abort();

    await expect(prepareProjection('2026-12', 'session-1', controller.signal)).rejects.toThrow();
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(0);
  });
});

describe('loadProjection', () => {
  const notPrepared = { status: 'error', code: 'projection_not_prepared' };

  it('reads only after the preparation is complete', async () => {
    const order = [];
    fakeApi({ 'POST /api/cash-flow/prepare': () => { order.push('prepare'); return prepare(order.length > 1); } });
    const read = vi.fn(async () => { order.push('read'); return { status: 'ready', data: [] }; });

    await loadProjection({ month: '2026-12', sessionContext: 's', read });
    expect(order).toEqual(['prepare', 'prepare', 'read']);
  });

  it('never reads when the preparation failed', async () => {
    fakeApi({ 'POST /api/cash-flow/prepare': { status: 500 } });
    const read = vi.fn();

    await expect(loadProjection({ month: '2026-12', sessionContext: 's', read })).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
  });

  it('prepares again once when a read is refused as not prepared', async () => {
    const api = fakeApi({ 'POST /api/cash-flow/prepare': prepare(true) });
    const read = vi.fn().mockResolvedValueOnce(notPrepared).mockResolvedValueOnce({ status: 'ready', data: ['summary'] });

    expect(await loadProjection({ month: '2026-12', sessionContext: 's', read })).toEqual({ status: 'ready', data: ['summary'] });
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(2);
  });

  it('shows an error instead of an incomplete projection when the refusal persists', async () => {
    fakeApi({ 'POST /api/cash-flow/prepare': prepare(true) });
    const read = vi.fn().mockResolvedValue(notPrepared);

    const result = await loadProjection({ month: '2026-12', sessionContext: 's', read });
    expect(result.status).toBe('error');
    expect(result.message).toMatch(/changed while loading/i);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not retry other failures', async () => {
    const api = fakeApi({ 'POST /api/cash-flow/prepare': prepare(true) });
    const read = vi.fn().mockResolvedValue({ status: 'signed-out' });

    expect(await loadProjection({ month: '2026-12', sessionContext: 's', read })).toEqual({ status: 'signed-out' });
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(1);
  });
});
