import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi } from '../test/fakeApi.js';
import { stubLocation } from '../test/location.js';
import VerifyEmailPage from './VerifyEmailPage.jsx';

const unverified = { status: 200, body: { email: 'ana@example.test', email_verified: false } };
const verified = { status: 200, body: { email: 'ana@example.test', email_verified: true } };

function open(routes, search = '') {
  const api = fakeApi(routes);
  stubLocation(`http://localhost/verify-email${search}`);
  render(<VerifyEmailPage />);
  return { api, user: userEvent.setup() };
}

describe('the verification notice', () => {
  it('tells an unverified user where the link went and resends it', async () => {
    const { api, user } = open({ 'GET /api/user': unverified, 'POST /api/email/verification-notification': { status: 204 } });

    expect(await screen.findByText('ana@example.test')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Resend verification email' }));

    expect(await screen.findByText('A new verification link is on its way.')).toBeTruthy();
    expect(api.sent('POST /api/email/verification-notification')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('says how long to wait when the resend is rate limited', async () => {
    const { user } = open({
      'GET /api/user': unverified,
      'POST /api/email/verification-notification': { status: 429, headers: { 'Retry-After': '40' } },
    });

    await user.click(await screen.findByRole('button', { name: 'Resend verification email' }));

    expect(await screen.findByText('Too many requests. Wait 40 seconds and try again.')).toBeTruthy();
  });

  it.each([
    [503, 'We could not send the email. Try again later.'],
    [500, 'We could not send the email. Try again.'],
  ])('reports a %i failure and allows another try', async (status, message) => {
    const { user } = open({ 'GET /api/user': unverified, 'POST /api/email/verification-notification': { status } });

    await user.click(await screen.findByRole('button', { name: 'Resend verification email' }));

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resend verification email' }).disabled).toBe(false);
  });

  it('confirms a verified link and leads a signed-out visitor to sign in', async () => {
    open({ 'GET /api/user': { status: 401 } }, '?status=verified');

    expect(await screen.findByText('Your email address is verified.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
  });

  it('leads a signed-in verified user to the dashboard', async () => {
    open({ 'GET /api/user': verified }, '?status=verified');

    expect(await screen.findByRole('link', { name: 'Open the dashboard' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Resend verification email' })).toBeNull();
  });

  it('explains an invalid or expired link and offers a new one to a signed-in user', async () => {
    open({ 'GET /api/user': unverified }, '?status=invalid');

    expect(await screen.findByText('This verification link is invalid or has expired.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resend verification email' })).toBeTruthy();
  });

  it('asks a signed-out visitor to sign in to get a new link', async () => {
    open({ 'GET /api/user': { status: 401 } }, '?status=invalid');

    expect(await screen.findByText('This verification link is invalid or has expired.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
  });

  it.each([401, 419])('asks to sign in again when the resend answers %i', async (status) => {
    const { user } = open({ 'GET /api/user': unverified, 'POST /api/email/verification-notification': { status } });

    await user.click(await screen.findByRole('button', { name: 'Resend verification email' }));

    expect(await screen.findByText('Your session expired. Sign in again.')).toBeTruthy();
  });

  it('reloads when another tab signs in or out', async () => {
    open({ 'GET /api/user': unverified });
    await screen.findByText('ana@example.test');
    const channel = new BroadcastChannel('financial-manager-session');

    channel.postMessage('signed-out');
    await new Promise((done) => setTimeout(done, 20));
    channel.close();

    expect(window.location.reload).toHaveBeenCalled();
  });

  it('does not guess when the session cannot be checked', async () => {
    open({ 'GET /api/user': { status: 500 } });

    expect(await screen.findByText('The server is unavailable right now. Try again in a few moments.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Resend verification email' })).toBeNull();
  });
});
