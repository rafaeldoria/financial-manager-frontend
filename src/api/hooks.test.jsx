import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { created, fakeApi, invalid, negativeBalance } from '../test/fakeApi.js';
import { useGuardedAction, useProtectedPage, useSubmissionId, useWrite } from './hooks.js';

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

describe('useProtectedPage', () => {
  it('starts loading and then shows what the loader returned', async () => {
    const { result } = renderHook(() => useProtectedPage(async () => ({ status: 'ready', data: 'accounts' }), []));
    expect(result.current[0]).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current[0]).toEqual({ status: 'ready', data: 'accounts' }));
  });

  it('shows an error when the loader fails', async () => {
    const { result } = renderHook(() => useProtectedPage(async () => { throw new Error('network'); }, []));
    await waitFor(() => expect(result.current[0]).toEqual({ status: 'error' }));
  });

  it('never lets an old response replace the view of a newer request', async () => {
    const first = deferred();
    const second = deferred();
    const loaders = { 1: () => first.promise, 2: () => second.promise };
    const { result, rerender } = renderHook(({ page }) => useProtectedPage(() => loaders[page](), [page]), { initialProps: { page: 1 } });

    rerender({ page: 2 });
    await act(async () => second.resolve({ status: 'ready', data: 'page 2' }));
    await act(async () => first.resolve({ status: 'ready', data: 'page 1' }));

    expect(result.current[0]).toEqual({ status: 'ready', data: 'page 2' });
  });

  it('aborts the request of the page that was left', async () => {
    let signal;
    const { unmount } = renderHook(() => useProtectedPage((received) => { signal = received; return new Promise(() => {}); }, []));
    await waitFor(() => expect(signal).toBeDefined());

    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('drops the data of the previous user when another tab signs in', async () => {
    const { result } = renderHook(() => useProtectedPage(async () => ({ status: 'ready', data: 'first user' }), []));
    await waitFor(() => expect(result.current[0].status).toBe('ready'));

    const channel = new BroadcastChannel('financial-manager-session');
    await act(async () => { channel.postMessage('signed-in'); await new Promise((done) => setTimeout(done, 20)); });
    channel.close();

    expect(result.current[0]).toEqual({ status: 'session-changed' });
  });

  it('ignores a response that arrives after another tab changed the session', async () => {
    const pending = deferred();
    const { result } = renderHook(() => useProtectedPage(() => pending.promise, []));

    const channel = new BroadcastChannel('financial-manager-session');
    await act(async () => { channel.postMessage('signed-in'); await new Promise((done) => setTimeout(done, 20)); });
    channel.close();
    await act(async () => pending.resolve({ status: 'ready', data: 'first user' }));

    expect(result.current[0]).toEqual({ status: 'session-changed' });
  });

  it('loads again on retry', async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ status: 'ready' });
    const { result } = renderHook(() => useProtectedPage(loader, []));
    await waitFor(() => expect(result.current[0].status).toBe('error'));

    act(() => result.current[2]());
    await waitFor(() => expect(result.current[0].status).toBe('ready'));
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

describe('useGuardedAction', () => {
  it('runs one action at a time', async () => {
    const gate = deferred();
    const action = vi.fn(() => gate.promise);
    const { result } = renderHook(() => useGuardedAction());

    let first;
    await act(async () => {
      first = result.current[1](action);
      void result.current[1](action);
      void result.current[1](action);
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(result.current[0]).toBe(true);

    await act(async () => { gate.resolve(); await first; });
    expect(result.current[0]).toBe(false);
  });

  it('allows the next action after a failure', async () => {
    const { result } = renderHook(() => useGuardedAction());
    await act(async () => { await result.current[1](async () => { throw new Error('boom'); }).catch(() => {}); });

    const action = vi.fn();
    await act(async () => { await result.current[1](action); });
    expect(action).toHaveBeenCalledTimes(1);
  });
});

describe('useSubmissionId', () => {
  it('keeps one UUID until it is reset', () => {
    const { result } = renderHook(() => useSubmissionId());
    const first = result.current.current();

    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(result.current.current()).toBe(first);
    act(() => result.current.reset());
    expect(result.current.current()).not.toBe(first);
  });
});

describe('useWrite', () => {
  const setup = (overrides = {}) => {
    const handlers = { onAccessChange: vi.fn(), onSuccess: vi.fn(), ...overrides };
    const hook = renderHook(() => useWrite({ sessionContext: 'session-1', failureText: 'We could not save. Try again.', ...handlers }));
    return { ...hook, ...handlers };
  };
  const request = { path: '/api/transfers', method: 'POST', body: { amount: '10.00' }, idempotent: true };

  it('sends a creation once with a submission id and reports its success', async () => {
    const api = fakeApi({ 'POST /api/transfers': created({ id: 5 }) });
    const { result, onSuccess } = setup();

    await act(async () => { await result.current.submit(request); });

    const [call] = api.sent('POST /api/transfers');
    expect(call.body.submission_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(call.headers.get('X-Session-Context')).toBe('session-1');
    expect(onSuccess).toHaveBeenCalledWith(expect.objectContaining({ data: { id: 5 } }), request);
  });

  it('stays locked after a success that leaves the page, and unlocks when the page stays', async () => {
    fakeApi({ 'POST /api/transfers': created({ id: 5 }) });
    const leaving = setup({ onSuccess: vi.fn() });
    await act(async () => { await leaving.result.current.submit(request); });
    expect(leaving.result.current.pending).toBe(true);

    const staying = setup({ onSuccess: vi.fn(() => false) });
    await act(async () => { await staying.result.current.submit(request); });
    expect(staying.result.current.pending).toBe(false);
  });

  it('does not add a submission id to a change of an existing record', async () => {
    const api = fakeApi({ 'PATCH /api/transfers/5': created({ id: 5 }) });
    const { result } = setup();

    await act(async () => { await result.current.submit({ path: '/api/transfers/5', method: 'PATCH', body: {} }); });
    expect(api.sent('PATCH /api/transfers/5')[0].body).not.toHaveProperty('submission_id');
  });

  // Backend README: after the user confirms, repeat the request with confirmed_balances.
  it('asks for confirmation on a negative balance and resends nothing by itself', async () => {
    const api = fakeApi({ 'POST /api/transfers': negativeBalance({ 3: '-12.50' }) });
    const { result, onSuccess } = setup();

    await act(async () => { await result.current.submit(request); });

    expect(api.sent('POST /api/transfers')).toHaveLength(1);
    expect(result.current.confirmation.balances).toEqual({ 3: '-12.50' });
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('resends the same request and submission id with the confirmed balances', async () => {
    const api = fakeApi({ 'POST /api/transfers': [negativeBalance({ 3: '-12.50' }), created({ id: 5 })] });
    const { result, onSuccess } = setup();
    await act(async () => { await result.current.submit(request); });

    await act(async () => { await result.current.confirm(); });

    const [first, second] = api.sent('POST /api/transfers');
    expect(second.body).toEqual({ ...first.body, confirmed_balances: { 3: '-12.50' } });
    expect(second.body.submission_id).toBe(first.body.submission_id);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('asks again when the server finds the balance changed meanwhile', async () => {
    fakeApi({ 'POST /api/transfers': [negativeBalance({ 3: '-12.50' }), negativeBalance({ 3: '-20.00' })] });
    const { result } = setup();
    await act(async () => { await result.current.submit(request); });
    await act(async () => { await result.current.confirm(); });

    expect(result.current.confirmation.balances).toEqual({ 3: '-20.00' });
  });

  it('declines without sending anything', async () => {
    const api = fakeApi({ 'POST /api/transfers': negativeBalance({ 3: '-12.50' }) });
    const { result } = setup();
    await act(async () => { await result.current.submit(request); });

    act(() => result.current.cancel());
    expect(result.current.confirmation).toBeNull();
    expect(api.sent('POST /api/transfers')).toHaveLength(1);
  });

  it('keeps the submission id when a network failure leaves the outcome unknown', async () => {
    const api = fakeApi({ 'POST /api/transfers': [new TypeError('Failed to fetch'), created({ id: 5 })] });
    const { result } = setup();

    await act(async () => { await result.current.submit(request); });
    expect(result.current.feedback.message).toBe('We could not confirm that your change was saved. Check your history before trying again.');
    await act(async () => { await result.current.submit(request); });

    const [first, second] = api.sent('POST /api/transfers');
    expect(second.body.submission_id).toBe(first.body.submission_id);
  });

  it('uses a new submission id after the server says the old one belongs to other details', async () => {
    const used = invalid({ submission_id: ['This submission was already used for different details.'] });
    const api = fakeApi({ 'POST /api/transfers': [used, created({ id: 5 })] });
    const { result } = setup();

    await act(async () => { await result.current.submit(request); });
    expect(result.current.feedback.message).toBe('This submission was already used for different details.');
    await act(async () => { await result.current.submit(request); });

    const [first, second] = api.sent('POST /api/transfers');
    expect(second.body.submission_id).not.toBe(first.body.submission_id);
  });

  it('shows field errors from the server', async () => {
    fakeApi({ 'POST /api/transfers': invalid({ amount: ['The amount is invalid.'] }) });
    const { result } = setup();
    await act(async () => { await result.current.submit(request); });

    expect(result.current.feedback.errors).toEqual({ amount: ['The amount is invalid.'] });
    expect(result.current.confirmation).toBeNull();
  });

  it('tells how long to wait after a rate limit and keeps the form', async () => {
    fakeApi({ 'POST /api/transfers': { status: 429, headers: { 'Retry-After': '20' } } });
    const { result, onAccessChange } = setup();
    await act(async () => { await result.current.submit(request); });

    expect(result.current.feedback.message).toBe('Too many requests. Wait 20 seconds and try again.');
    expect(onAccessChange).not.toHaveBeenCalled();
  });

  it.each([[401, 'signed-out'], [403, 'unverified'], [419, 'session-changed'], [404, 'not-found']])('hands a %i answer to the page', async (status, expected) => {
    fakeApi({ 'POST /api/transfers': { status } });
    const { result, onAccessChange } = setup();
    await act(async () => { await result.current.submit(request); });

    expect(onAccessChange).toHaveBeenCalledWith(expect.objectContaining({ status: expected }));
  });

  it('ignores a second submission while the first is still in flight', async () => {
    const gate = deferred();
    const api = fakeApi({ 'POST /api/transfers': () => gate.promise.then(() => created({ id: 5 })) });
    const { result } = setup();

    await act(async () => {
      void result.current.submit(request);
      void result.current.submit(request);
    });
    await act(async () => gate.resolve());

    expect(api.sent('POST /api/transfers')).toHaveLength(1);
  });
});

describe('useSubmissionId without a secure context', () => {
  it('still produces a version 4 UUID', () => {
    const real = crypto;
    vi.stubGlobal('crypto', { getRandomValues: (array) => real.getRandomValues(array) });
    const { result } = renderHook(() => useSubmissionId());
    expect(result.current.current()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
