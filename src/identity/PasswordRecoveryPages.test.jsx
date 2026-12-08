import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, invalid } from '../test/fakeApi.js';
import { stubLocation } from '../test/location.js';
import ForgotPasswordPage from './ForgotPasswordPage.jsx';
import ResetPasswordPage from './ResetPasswordPage.jsx';

const generic = 'If the address belongs to a verified account, a reset link is on its way. It expires in 60 minutes.';

async function openForgot(routes) {
  const api = fakeApi(routes);
  stubLocation('http://localhost/forgot-password');
  render(<ForgotPasswordPage />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email address'), 'ana@example.test');
  return { api, user };
}

describe('forgot password', () => {
  it('sends the address and shows the generic answer', async () => {
    const { api, user } = await openForgot({ 'POST /api/forgot-password': { status: 200, body: { message: 'x' } } });

    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText(generic)).toBeTruthy();
    expect(api.sent('POST /api/forgot-password')[0].body).toEqual({ email: 'ana@example.test' });
    expect(screen.queryByLabelText('Email address')).toBeNull();
  });

  it('shows validation, rate limit, and failure states', async () => {
    const { user } = await openForgot({
      'POST /api/forgot-password': [
        invalid({ email: ['The email must be a valid email address.'] }),
        { status: 429, headers: { 'Retry-After': '30' } },
        { status: 500 },
      ],
    });
    const send = () => user.click(screen.getByRole('button', { name: 'Send reset link' }));

    await send();
    expect(await screen.findByText('The email must be a valid email address.')).toBeTruthy();
    await send();
    expect(await screen.findByText('Too many requests. Wait 30 seconds and try again.')).toBeTruthy();
    await send();
    expect(await screen.findByText('We could not send the request. Try again.')).toBeTruthy();
  });

  it('never reports a 422 without an address error as sent', async () => {
    const { user } = await openForgot({ 'POST /api/forgot-password': { status: 422, body: {} } });

    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText('Check the highlighted fields and try again.')).toBeTruthy();
    expect(screen.queryByText(generic)).toBeNull();
  });

  it('sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = await openForgot({ 'POST /api/forgot-password': () => gate.then(() => ({ status: 200 })) });

    await user.dblClick(screen.getByRole('button', { name: 'Send reset link' }));
    release();

    await screen.findByText(generic);
    expect(api.sent('POST /api/forgot-password')).toHaveLength(1);
  });
});

async function openReset(routes) {
  const api = fakeApi(routes);
  stubLocation('http://localhost/reset-password/tok123?email=ana%40example.test');
  render(<ResetPasswordPage token="tok123" />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('New password'), 'new account passphrase');
  return { api, user };
}

describe('reset password', () => {
  it.each([
    ['a refused token', invalid({ token: ['The token must not be greater than 255 characters.'] })],
    ['a 422 without field errors', { status: 422, body: { message: 'Invalid.' } }],
  ])('never reports %s as a changed password', async (_name, reply) => {
    const { user } = await openReset({ 'POST /api/reset-password': reply });

    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByText('Check the highlighted fields and try again.')).toBeTruthy();
    expect(screen.queryByText('Your password has been changed. You can sign in with it now.')).toBeNull();
  });

  it('prefills the address, sends the token, and offers sign in', async () => {
    const { api, user } = await openReset({ 'POST /api/reset-password': { status: 204 } });
    expect(screen.getByLabelText('Email address').value).toBe('ana@example.test');

    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByText('Your password has been changed. You can sign in with it now.')).toBeTruthy();
    expect(api.sent('POST /api/reset-password')[0].body).toEqual({ token: 'tok123', email: 'ana@example.test', password: 'new account passphrase' });
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
  });

  it('shows an invalid or expired link and offers a new one', async () => {
    const { user } = await openReset({
      'POST /api/reset-password': invalid({ email: ['This password reset link is invalid or has expired.'] }),
    });

    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByText('This password reset link is invalid or has expired.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Request a new link' }).getAttribute('href')).toBe('/forgot-password');
  });

  it('shows password policy errors, rate limits, and failures', async () => {
    const { user } = await openReset({
      'POST /api/reset-password': [
        invalid({ password: ['The password must be at least 8 characters.'] }),
        { status: 429 },
        { status: 500 },
      ],
    });
    const change = () => user.click(screen.getByRole('button', { name: 'Change password' }));

    await change();
    expect(await screen.findByText('The password must be at least 8 characters.')).toBeTruthy();
    await change();
    expect(await screen.findByText('Too many requests. Wait a moment and try again.')).toBeTruthy();
    await change();
    expect(await screen.findByText('We could not change your password. Try again.')).toBeTruthy();
  });
});
