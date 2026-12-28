import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AccountsPage from '../accounts/AccountsPage.jsx';
import { fakeApi, ok } from '../test/fakeApi.js';
import { stubLocation } from '../test/location.js';
import HomePage from './HomePage.jsx';
import LoginPage from './LoginPage.jsx';
import VerifyEmailPage from './VerifyEmailPage.jsx';

const user = { status: 200, body: { email: 'ana@example.test', email_verified: true } };
const reconnecting = 'Connection problem. Reconnecting…';
const offline = 'We could not reach the server. Check your internet connection and try again.';
const unavailable = 'The server is unavailable right now. Try again in a few moments.';
const reload = 'Reload this page to confirm your current session.';

const advance = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open(page, routes) {
  const api = fakeApi(routes);
  const location = stubLocation('http://localhost/');
  const view = render(page);
  await advance(0);
  return { api, location, ...view };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(async () => { await vi.runAllTimersAsync(); });

describe.each([
  ['Home', HomePage],
  ['Login', LoginPage],
  ['Verify Email', VerifyEmailPage],
])('the session check of %s', (_, Page) => {
  const page = <Page />;

  it('says it is reconnecting and then carries on without an error', async () => {
    const { api } = await open(page, { 'GET /api/user': [{ status: 503 }, user] });
    expect(screen.getByText(reconnecting)).toBeTruthy();

    await advance(1000);

    expect(screen.queryByText(reconnecting)).toBeNull();
    expect(screen.queryByText('Error.')).toBeNull();
    expect(api.sent('GET /api/user')).toHaveLength(2);
  });

  it.each([
    ['unreachable', new TypeError('Failed to fetch'), offline, 3],
    ['500', { status: 500 }, unavailable, 1],
    ['502', { status: 502 }, unavailable, 3],
    ['429', { status: 429, headers: { 'Retry-After': '30' } }, 'Too many requests. Wait 30 seconds and try again.', 1],
  ])('explains %s and offers to try again', async (_, reply, message, requests) => {
    const { api, location } = await open(page, { 'GET /api/user': reply });
    await advance(4000);

    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(api.sent('GET /api/user')).toHaveLength(requests);
    expect(location.replace).not.toHaveBeenCalled();
  });

  it.each([409, 419])('asks to reload the page after %i', async (status) => {
    await open(page, { 'GET /api/user': { status } });

    expect(screen.getByText(reload)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeTruthy();
  });

  it('asks nothing more once the page is left', async () => {
    const { api, unmount } = await open(page, { 'GET /api/user': { status: 503 } });

    unmount();
    await advance(60_000);

    expect(api.sent('GET /api/user')).toHaveLength(1);
  });
});

describe('a signed-out visitor', () => {
  it('gets the sign-in form, not an error', async () => {
    await open(<LoginPage />, { 'GET /api/user': { status: 401 } });

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.queryByText('Error.')).toBeNull();
  });
});

describe('a protected page', () => {
  const page = <AccountsPage />;

  it('loads after a momentary failure, saying it is reconnecting meanwhile', async () => {
    await open(page, { 'GET /api/accounts': [new TypeError('Failed to fetch'), ok([])] });
    expect(screen.getByText(reconnecting)).toBeTruthy();

    await advance(1000);

    expect(screen.getByText(/You have no accounts yet/)).toBeTruthy();
    expect(screen.queryByText(reconnecting)).toBeNull();
    expect(screen.queryByText('Error.')).toBeNull();
  });

  it.each([
    ['unreachable', new TypeError('Failed to fetch'), offline],
    ['503', { status: 503 }, unavailable],
  ])('explains %s after the retries', async (_, reply, message) => {
    await open(page, { 'GET /api/accounts': reply });
    await advance(4000);

    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
