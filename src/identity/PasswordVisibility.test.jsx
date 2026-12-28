import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, invalid } from '../test/fakeApi.js';
import { stubLocation } from '../test/location.js';
import LoginPage from './LoginPage.jsx';
import RegistrationPage from './RegistrationPage.jsx';
import ResetPasswordPage from './ResetPasswordPage.jsx';

const secret = 'Secret passphrase 1';
const email = 'ana@example.test';
const credentials = { email, password: secret };

const forms = [
  {
    name: 'sign in',
    url: 'http://localhost/login',
    page: <LoginPage />,
    label: 'Password',
    autoComplete: 'current-password',
    hint: null,
    submit: 'Sign in',
    endpoint: 'POST /api/login',
    body: credentials,
  },
  {
    name: 'registration',
    url: 'http://localhost/register',
    page: <RegistrationPage />,
    label: 'Password',
    autoComplete: 'new-password',
    hint: 'Use at least 8 characters.',
    submit: 'Create account',
    endpoint: 'POST /api/register',
    body: credentials,
  },
  {
    name: 'password reset',
    url: 'http://localhost/reset-password/tok123?email=ana%40example.test',
    page: <ResetPasswordPage token="tok123" />,
    label: 'New password',
    autoComplete: 'new-password',
    hint: 'Use at least 8 characters.',
    submit: 'Change password',
    endpoint: 'POST /api/reset-password',
    body: { token: 'tok123', ...credentials },
  },
];

async function open(form, reply) {
  const api = fakeApi({ 'GET /api/user': { status: 401 }, [form.endpoint]: reply });
  stubLocation(form.url);
  render(form.page);
  const user = userEvent.setup();
  await screen.findByRole('button', { name: form.submit });
  const emailInput = screen.getByLabelText('Email address');
  if (!emailInput.value) await user.type(emailInput, email);
  const input = screen.getByLabelText(form.label);
  await user.type(input, secret);
  const toggle = screen.getByRole('button', { name: 'Show password' });
  return { api, user, input, toggle };
}

const describedBy = (input) => (input.getAttribute('aria-describedby') ?? '')
  .split(' ')
  .filter(Boolean)
  .map((id) => document.getElementById(id).textContent);

describe.each(forms)('the password field on $name', (form) => {
  it('is hidden at first and toggles without losing the value or sending anything', async () => {
    const { api, user, input, toggle } = await open(form);
    const requests = api.calls.length;

    expect(input.type).toBe('password');
    expect(toggle.type).toBe('button');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    await user.click(toggle);
    expect(input.type).toBe('text');
    expect(input.value).toBe(secret);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    await user.click(toggle);
    expect(input.type).toBe('password');
    expect(input.value).toBe(secret);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(api.calls).toHaveLength(requests);
  });

  it('can be reached and operated with the keyboard', async () => {
    const { api, user, input, toggle } = await open(form);
    const requests = api.calls.length;
    input.focus();

    await user.tab();
    expect(document.activeElement).toBe(toggle);
    await user.keyboard('{Enter}');
    expect(input.type).toBe('text');
    await user.keyboard(' ');
    expect(input.type).toBe('password');
    expect(api.calls).toHaveLength(requests);
  });

  it('keeps the name, autocomplete, and hint in both states', async () => {
    const { user, input, toggle } = await open(form);

    for (const type of ['password', 'text']) {
      expect(input.type).toBe(type);
      expect(input.name).toBe('password');
      expect(input.getAttribute('autocomplete')).toBe(form.autoComplete);
      expect(input.getAttribute('spellcheck')).toBe('false');
      expect(input.getAttribute('autocapitalize')).toBe('none');
      expect(describedBy(input)).toEqual(form.hint ? [form.hint] : []);
      await user.click(toggle);
    }
  });

  it.each([['hidden', 0], ['shown', 1]])('sends the same request body with the password %s', async (_state, clicks) => {
    const { api, user, toggle } = await open(form, invalid({ password: ['The password is not accepted.'] }));
    for (let click = 0; click < clicks; click += 1) await user.click(toggle);

    await user.click(screen.getByRole('button', { name: form.submit }));

    await screen.findByText('The password is not accepted.');
    expect(api.sent(form.endpoint).map((call) => call.body)).toEqual([form.body]);
  });

  it('disables the toggle while the form is pending', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { user, input, toggle } = await open(form, () => gate.then(() => invalid({ password: ['The password is not accepted.'] })));
    expect(toggle.matches(':disabled')).toBe(false);

    await user.click(screen.getByRole('button', { name: form.submit }));

    await waitFor(() => expect(toggle.matches(':disabled')).toBe(true));
    await user.click(toggle);
    expect(input.type).toBe('password');
    release();
    await waitFor(() => expect(toggle.matches(':disabled')).toBe(false));
  });

  it('still focuses the invalid field and describes its error, shown or hidden', async () => {
    const { user, input, toggle } = await open(form, invalid({ password: ['The password is not accepted.'] }));
    await user.click(toggle);

    await user.click(screen.getByRole('button', { name: form.submit }));

    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(input)).toContain('The password is not accepted.');
    expect(input.value).toBe(secret);

    await user.click(toggle);
    expect(input.type).toBe('password');
    expect(describedBy(input)).toContain('The password is not accepted.');
  });
});
