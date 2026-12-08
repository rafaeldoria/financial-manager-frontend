import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { created, fakeApi, invalid, ok } from '../test/fakeApi.js';
import { accounts } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import AccountsPage from './AccountsPage.jsx';

async function open(routes = {}) {
  const api = fakeApi({ 'GET /api/accounts': ok(accounts), ...routes });
  stubLocation('http://localhost/accounts');
  render(<AccountsPage />);
  await screen.findByRole('heading', { name: 'Your accounts' });
  return { api, user: userEvent.setup() };
}

describe('accounts', () => {
  it('shows each balance in BRL', async () => {
    await open();
    expect(screen.getByRole('row', { name: /Checking/ }).textContent).toMatch(/R\$\s*100,00/);
  });

  it('creates an account with an exact opening balance and lists it first', async () => {
    const { api, user } = await open({ 'POST /api/accounts': created({ id: 9, name: 'Wallet', status: 'active', current_balance: '12.50', opening_balance: '12.50', can_archive: true }) });

    await user.type(screen.getByLabelText('Account name'), 'Wallet');
    await user.type(screen.getByLabelText('Opening balance (BRL)'), '12,5');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Account created.')).toBeTruthy();
    expect(api.sent('POST /api/accounts')[0].body).toEqual({ name: 'Wallet', opening_balance: '12.50' });
    expect(screen.getAllByRole('row')[1].textContent).toMatch(/Wallet/);
  });

  it('sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = await open({ 'POST /api/accounts': () => gate.then(() => created({ id: 9, name: 'Wallet', status: 'active', current_balance: '0.00', opening_balance: '0.00', can_archive: true })) });
    await user.type(screen.getByLabelText('Account name'), 'Wallet');
    await user.type(screen.getByLabelText('Opening balance (BRL)'), '0');

    await user.dblClick(screen.getByRole('button', { name: 'Create account' }));
    release();

    await screen.findByText('Account created.');
    expect(api.sent('POST /api/accounts')).toHaveLength(1);
  });

  it('shows the field errors of the server', async () => {
    const { user } = await open({ 'POST /api/accounts': invalid({ name: ['The name has already been taken.'] }) });
    await user.type(screen.getByLabelText('Account name'), 'Checking');
    await user.type(screen.getByLabelText('Opening balance (BRL)'), '0');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('The name has already been taken.')).toBeTruthy();
  });

  it('tells how long to wait after too many requests and keeps what was typed', async () => {
    const { user } = await open({ 'POST /api/accounts': { status: 429, headers: { 'Retry-After': '15' } } });
    await user.type(screen.getByLabelText('Account name'), 'Wallet');
    await user.type(screen.getByLabelText('Opening balance (BRL)'), '0');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText(/Wait 15 seconds/)).toBeTruthy();
    expect(screen.getByLabelText('Account name').value).toBe('Wallet');
  });

  it('deletes only after confirmation', async () => {
    const { api, user } = await open({ 'DELETE /api/accounts/2': { status: 204 } });

    await user.click(screen.getByRole('button', { name: 'Delete Savings' }));
    expect(api.sent('DELETE /api/accounts/2')).toHaveLength(0);
    await user.click(within(screen.getByRole('dialog', { name: 'Delete account?' })).getByRole('button', { name: 'Delete account' }));

    expect(await screen.findByText('Account deleted.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete Savings' })).toBeNull();
  });

  it('keeps the account and shows the reason when the server refuses to delete it', async () => {
    const { user } = await open({ 'DELETE /api/accounts/2': invalid({ account: ['This account has financial entries.'] }) });
    await user.click(screen.getByRole('button', { name: 'Delete Savings' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete account?' })).getByRole('button', { name: 'Delete account' }));

    expect(await screen.findByText(/This account has financial entries\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete Savings' })).toBeTruthy();
  });

  it('says the account is gone when it no longer exists', async () => {
    const { user } = await open({ 'POST /api/accounts/2/archive': { status: 404 } });
    await user.click(screen.getByRole('button', { name: 'Archive Savings' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Archive account?' })).getByRole('button', { name: 'Archive account' }));

    expect(await screen.findByText(/no longer available/)).toBeTruthy();
  });

  it('archives and updates the row', async () => {
    const { user } = await open({ 'POST /api/accounts/2/archive': ok({ ...accounts[1], status: 'archived' }) });
    await user.click(screen.getByRole('button', { name: 'Archive Savings' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Archive account?' })).getByRole('button', { name: 'Archive account' }));

    expect(await screen.findByText('Account archived.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reactivate Savings' })).toBeTruthy();
  });

  it('asks to sign in when the session ended', async () => {
    fakeApi({ 'GET /api/accounts': { status: 401 } });
    stubLocation('http://localhost/accounts');
    render(<AccountsPage />);

    expect(await screen.findByText('Sign in to see your accounts.')).toBeTruthy();
  });

  it('shows not found for an account that does not exist', async () => {
    fakeApi({ 'GET /api/accounts/77': { status: 404 } });
    stubLocation('http://localhost/accounts/77/edit');
    render(<AccountsPage accountId="77" />);

    await waitFor(() => expect(screen.getByText('This account could not be found.')).toBeTruthy());
  });
});
