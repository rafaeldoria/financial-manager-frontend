import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, invalid } from '../test/fakeApi.js';
import { stubLocation } from '../test/location.js';
import HomePage from './HomePage.jsx';
import LoginPage from './LoginPage.jsx';
import NotFoundPage from './NotFoundPage.jsx';

const signedOut = { 'GET /api/user': { status: 401 } };

async function openLogin(routes) {
  const api = fakeApi({ ...signedOut, ...routes });
  const location = stubLocation('http://localhost/login');
  render(<LoginPage />);
  const user = userEvent.setup();
  await screen.findByRole('button', { name: 'Sign in' });
  await user.type(screen.getByLabelText('Email address'), 'ana@example.test');
  await user.type(screen.getByLabelText('Password'), 'secret-password');
  return { api, location, user };
}

describe('signing in', () => {
  it('confirms the session and opens the dashboard', async () => {
    // The server answers /api/user with the user only once the login request has set the session cookie.
    const { location, user } = await openLogin({
      'GET /api/user': [{ status: 401 }, { status: 200, body: { email: 'ana@example.test', email_verified: true } }],
      'POST /api/login': { status: 204 },
    });

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/dashboard'));
  });

  it('does not open anything when the session cannot be confirmed after signing in', async () => {
    const { location, user } = await openLogin({ 'POST /api/login': { status: 204 } });

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('We could not sign you in. Try again.')).toBeTruthy();
    expect(location.assign).not.toHaveBeenCalled();
  });

  it('says the credentials are wrong without saying which one', async () => {
    const { user } = await openLogin({ 'POST /api/login': { status: 401 } });
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('The email address or password is incorrect.')).toBeTruthy();
  });

  it('shows the field errors', async () => {
    const { user } = await openLogin({ 'POST /api/login': invalid({ email: ['The email must be a valid email address.'] }) });
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('The email must be a valid email address.')).toBeTruthy();
  });

  it('sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = await openLogin({ 'POST /api/login': () => gate.then(() => ({ status: 401 })) });

    await user.dblClick(screen.getByRole('button', { name: 'Sign in' }));
    release();

    await screen.findByText('The email address or password is incorrect.');
    expect(api.sent('POST /api/login')).toHaveLength(1);
  });

  it('offers password recovery', async () => {
    await openLogin({});

    expect(screen.getByRole('link', { name: 'Forgot password?' }).getAttribute('href')).toBe('/forgot-password');
  });

  // PROFILE-001 (D15): the Account page moved to /account.
  it('sends a signed-in user to the account page instead of showing the form', async () => {
    fakeApi({ 'GET /api/user': { status: 200, body: { email: 'ana@example.test', email_verified: true } } });
    const location = stubLocation('http://localhost/login');
    render(<LoginPage />);

    await waitFor(() => expect(location.replace).toHaveBeenCalledWith('/account'));
    expect(screen.queryByLabelText('Password')).toBeNull();
  });
});

describe('an unverified account', () => {
  it('is sent to the verification notice after signing in', async () => {
    const { location, user } = await openLogin({
      'GET /api/user': [{ status: 401 }, { status: 200, body: { email: 'ana@example.test', email_verified: false } }],
      'POST /api/login': { status: 204 },
    });

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/verify-email'));
  });

  it('is sent to the notice instead of the account page when already signed in', async () => {
    fakeApi({ 'GET /api/user': { status: 200, body: { email: 'ana@example.test', email_verified: false } } });
    const location = stubLocation('http://localhost/login');
    render(<LoginPage />);

    await waitFor(() => expect(location.replace).toHaveBeenCalledWith('/verify-email'));
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('is sent to the notice from the start page', async () => {
    fakeApi({ 'GET /api/user': { status: 200, body: { email: 'ana@example.test', email_verified: false } } });
    const location = stubLocation('http://localhost/');
    render(<HomePage />);

    await waitFor(() => expect(location.replace).toHaveBeenCalledWith('/verify-email'));
  });
});

describe('the start page', () => {
  it('sends a signed-in user to the dashboard', async () => {
    fakeApi({ 'GET /api/user': { status: 200, body: { email: 'ana@example.test', email_verified: true } } });
    const location = stubLocation('http://localhost/');
    render(<HomePage />);

    await waitFor(() => expect(location.replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('sends a visitor to sign in', async () => {
    fakeApi({ 'GET /api/user': { status: 401 } });
    const location = stubLocation('http://localhost/');
    render(<HomePage />);

    await waitFor(() => expect(location.replace).toHaveBeenCalledWith('/login'));
  });

  it('does not guess when the session cannot be checked', async () => {
    fakeApi({ 'GET /api/user': { status: 500 } });
    const location = stubLocation('http://localhost/');
    render(<HomePage />);

    expect(await screen.findByText('The server is unavailable right now. Try again in a few moments.')).toBeTruthy();
    expect(location.replace).not.toHaveBeenCalled();
  });
});

describe('the not found page', () => {
  it('says so and leads back to the start page', () => {
    render(<NotFoundPage />);

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the start page' }).getAttribute('href')).toBe('/');
  });
});
