import { describe, expect, it, vi } from 'vitest';
import { fakeApi, invalid } from '../test/fakeApi.js';
import { registerUser } from './registerUser.js';
import { getCurrentUser, logIn, logOut, watchSessionChanges } from './session.js';

describe('logIn', () => {
  const credentials = { email: 'ana@example.test', password: 'secret-password' };

  it('succeeds on 204, after renewing CSRF protection, and tells the other tabs', async () => {
    const api = fakeApi({ 'POST /api/login': { status: 204 } });
    const heard = vi.fn();
    const channel = new BroadcastChannel('financial-manager-session');
    channel.addEventListener('message', heard);

    expect(await logIn(credentials)).toEqual({});
    await new Promise((done) => setTimeout(done, 20));
    channel.close();

    expect(api.sent('GET /sanctum/csrf-cookie')).toHaveLength(1);
    expect(api.sent('POST /api/login')[0].body).toEqual(credentials);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('does not tell the other tabs when the sign-in failed', async () => {
    fakeApi({ 'POST /api/login': { status: 401 } });
    const heard = vi.fn();
    const channel = new BroadcastChannel('financial-manager-session');
    channel.addEventListener('message', heard);

    await logIn(credentials);
    await new Promise((done) => setTimeout(done, 20));
    channel.close();

    expect(heard).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'The email address or password is incorrect.'],
    [419, 'Your session expired. Try signing in again.'],
  ])('explains a %i answer', async (status, message) => {
    fakeApi({ 'POST /api/login': { status } });
    expect(await logIn(credentials)).toEqual({ message });
  });

  it('keeps the field errors of a 422', async () => {
    fakeApi({ 'POST /api/login': invalid({ email: ['The email field is required.'] }) });
    expect(await logIn(credentials)).toEqual({ errors: { email: ['The email field is required.'] }, message: 'Check the highlighted fields and try again.' });
  });

  it('tells how long to wait after too many attempts', async () => {
    fakeApi({ 'POST /api/login': { status: 429, headers: { 'Retry-After': '45' } } });
    expect(await logIn(credentials)).toEqual({ message: 'Too many requests. Wait 45 seconds and try again.' });
  });

  it('fails loudly on any other answer', async () => {
    fakeApi({ 'POST /api/login': { status: 500 } });
    await expect(logIn(credentials)).rejects.toThrow();
  });
});

describe('registerUser', () => {
  const credentials = { email: 'ana@example.test', password: 'secret-password' };

  it('succeeds on 201', async () => {
    const api = fakeApi({ 'POST /api/register': { status: 201 } });
    expect(await registerUser(credentials)).toBeNull();
    expect(api.sent('GET /sanctum/csrf-cookie')).toHaveLength(1);
  });

  it('keeps the email and password errors of a 422', async () => {
    fakeApi({ 'POST /api/register': invalid({ email: ['The email has already been taken.'] }) });
    expect(await registerUser(credentials)).toEqual({ errors: { email: ['The email has already been taken.'] } });
  });

  it('treats a 422 about something else as a failure', async () => {
    fakeApi({ 'POST /api/register': invalid({ other: ['x'] }) });
    await expect(registerUser(credentials)).rejects.toThrow();
  });

  it('tells how long to wait after too many attempts', async () => {
    fakeApi({ 'POST /api/register': { status: 429, headers: { 'Retry-After': '60' } } });
    expect(await registerUser(credentials)).toEqual({ message: 'Too many requests. Wait 60 seconds and try again.' });
  });
});

describe('getCurrentUser', () => {
  it('answers null for a signed-out visitor', async () => {
    fakeApi({ 'GET /api/user': { status: 401 } });
    expect(await getCurrentUser()).toBeNull();
  });

  it('returns the signed-in user', async () => {
    fakeApi({ 'GET /api/user': { status: 200, body: { email: 'ana@example.test' } } });
    expect(await getCurrentUser()).toEqual({ email: 'ana@example.test' });
  });

  it('fails on a server error instead of pretending to be signed out', async () => {
    fakeApi({ 'GET /api/user': { status: 500 } });
    await expect(getCurrentUser()).rejects.toThrow();
  });
});

describe('watchSessionChanges', () => {
  it('reports a sign-in made in another tab', async () => {
    const onChange = vi.fn();
    const stop = watchSessionChanges(onChange);
    const other = new BroadcastChannel('financial-manager-session');
    other.postMessage('signed-in');
    await new Promise((done) => setTimeout(done, 20));

    expect(onChange).toHaveBeenCalledTimes(1);
    other.close();
    stop();
  });

  it('reports a page restored from the back/forward cache, whose data may belong to a previous user', () => {
    const onChange = vi.fn();
    const stop = watchSessionChanges(onChange);

    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
    expect(onChange).not.toHaveBeenCalled();
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it('stops listening once the page is left', async () => {
    const onChange = vi.fn();
    watchSessionChanges(onChange)();
    const other = new BroadcastChannel('financial-manager-session');
    other.postMessage('signed-in');
    await new Promise((done) => setTimeout(done, 20));
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));

    expect(onChange).not.toHaveBeenCalled();
    other.close();
  });
});

describe('logOut', () => {
  it('posts the logout with renewed CSRF protection and resolves on 204', async () => {
    const api = fakeApi({ 'POST /api/logout': { status: 204 } });

    await expect(logOut()).resolves.toBeUndefined();

    expect(api.sent('GET /sanctum/csrf-cookie')).toHaveLength(1);
    expect(api.sent('POST /api/logout')).toHaveLength(1);
  });

  it('does not tell the other tabs when the logout failed', async () => {
    fakeApi({ 'POST /api/logout': { status: 419 } });
    const heard = vi.fn();
    const channel = new BroadcastChannel('financial-manager-session');
    channel.addEventListener('message', heard);

    await expect(logOut()).rejects.toThrow();
    await new Promise((done) => setTimeout(done, 20));
    channel.close();

    expect(heard).not.toHaveBeenCalled();
  });
});
