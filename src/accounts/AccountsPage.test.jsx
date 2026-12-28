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

const noCard = { has_credit_card: false, card_due_day: null, card_best_purchase_day: null };
const withCard = { has_credit_card: true, card_due_day: 10, card_best_purchase_day: 3 };
const checking = { ...accounts[0], opening_balance_editable: true, ...noCard };

const cardBox = () => screen.getByLabelText('This account has a credit card');
const dueDay = () => screen.getByLabelText('Due day');
const bestDay = () => screen.getByLabelText('Best purchase day');

async function edit(account, saved = account) {
  const api = fakeApi({ 'GET /api/accounts/1': ok(account), 'PATCH /api/accounts/1': ok(saved) });
  stubLocation('http://localhost/accounts/1/edit');
  render(<AccountsPage accountId="1" />);
  await screen.findByRole('heading', { name: 'Account details' });
  return { api, user: userEvent.setup() };
}

const patched = (api) => api.sent('PATCH /api/accounts/1').map((call) => call.body);

describe('account credit card settings', () => {
  it('asks for both days only when the account has a card', async () => {
    const { user } = await open();
    expect(cardBox().checked).toBe(false);
    expect(screen.queryByLabelText('Due day')).toBeNull();
    expect(screen.queryByLabelText('Best purchase day')).toBeNull();

    await user.click(cardBox());

    for (const field of [dueDay(), bestDay()]) {
      expect(field.required).toBe(true);
      expect(field.getAttribute('min')).toBe('1');
      expect(field.getAttribute('max')).toBe('31');
    }
  });

  it('creates a card account with both days', async () => {
    const saved = { ...accounts[0], id: 9, name: 'Card', ...withCard };
    const { api, user } = await open({ 'POST /api/accounts': created(saved) });
    await user.type(screen.getByLabelText('Account name'), 'Card');
    await user.type(screen.getByLabelText('Opening balance (BRL)'), '0');
    await user.click(cardBox());
    await user.type(dueDay(), '10');
    await user.type(bestDay(), '3');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await screen.findByText('Account created.');
    expect(api.sent('POST /api/accounts')[0].body).toEqual({ name: 'Card', opening_balance: '0.00', ...withCard });
    expect(cardBox().checked).toBe(false);
  });

  it('does not send a card account without both days', async () => {
    const { api, user } = await open();
    await user.type(screen.getByLabelText('Account name'), 'Card');
    await user.type(screen.getByLabelText('Opening balance (BRL)'), '0');
    await user.click(cardBox());
    await user.type(dueDay(), '10');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(api.sent('POST /api/accounts')).toHaveLength(0);
  });

  it('enables the card of an existing account without resending other fields', async () => {
    const { api, user } = await edit(checking, { ...checking, ...withCard });
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);

    await user.click(cardBox());
    await user.type(dueDay(), '10');
    await user.type(bestDay(), '3');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await screen.findByText('Account updated.');
    expect(patched(api)).toEqual([withCard]);
    expect(dueDay().value).toBe('10');
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  it('enables the card with the stored days', async () => {
    const stored = { ...checking, ...withCard, has_credit_card: false };
    const { api, user } = await edit(stored, { ...stored, has_credit_card: true });
    await user.click(cardBox());
    expect(dueDay().value).toBe('10');
    expect(bestDay().value).toBe('3');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await screen.findByText('Account updated.');
    expect(patched(api)).toEqual([{ has_credit_card: true }]);
  });

  it('turns the card off without sending the days, which the server keeps', async () => {
    const stored = { ...checking, ...withCard };
    const { api, user } = await edit(stored, { ...stored, has_credit_card: false });
    await user.click(cardBox());
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await screen.findByText('Account updated.');
    expect(patched(api)).toEqual([{ has_credit_card: false }]);
    expect(screen.queryByLabelText('Due day')).toBeNull();
  });

  it('turns the card on again with the days the server kept', async () => {
    const stored = { ...checking, ...withCard };
    const off = { ...stored, has_credit_card: false };
    const api = fakeApi({ 'GET /api/accounts/1': ok(stored), 'PATCH /api/accounts/1': [ok(off), ok(stored)] });
    stubLocation('http://localhost/accounts/1/edit');
    render(<AccountsPage accountId="1" />);
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Account details' });

    await user.click(cardBox());
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Account updated.');
    await user.click(cardBox());
    expect(dueDay().value).toBe('10');
    expect(bestDay().value).toBe('3');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(patched(api)).toEqual([{ has_credit_card: false }, { has_credit_card: true }]));
  });

  it('renames a card account without touching its card', async () => {
    const stored = { ...checking, ...withCard };
    const { api, user } = await edit(stored, { ...stored, name: 'Main' });
    await user.clear(screen.getByLabelText('Account name'));
    await user.type(screen.getByLabelText('Account name'), 'Main');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await screen.findByText('Account updated.');
    expect(patched(api)).toEqual([{ name: 'Main' }]);
  });

  it('shows the server errors on the day fields and focuses the first one', async () => {
    const errors = { card_due_day: ['Enter the due day of the credit card.'], card_best_purchase_day: ['Enter the best purchase day of the credit card.'] };
    const api = fakeApi({ 'GET /api/accounts/1': ok({ ...checking, ...withCard }), 'PATCH /api/accounts/1': invalid(errors) });
    stubLocation('http://localhost/accounts/1/edit');
    render(<AccountsPage accountId="1" />);
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Account details' });
    await user.clear(dueDay());
    await user.type(dueDay(), '11');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(errors.card_due_day[0])).toBeTruthy();
    expect(screen.getByText(errors.card_best_purchase_day[0])).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(dueDay()));
    expect(api.sent('PATCH /api/accounts/1')).toHaveLength(1);

    // Turning the card off removes the fields, so no error can stay behind.
    expect(screen.getByText('Check the highlighted fields and try again.')).toBeTruthy();
    await user.click(cardBox());
    expect(screen.queryByText('Check the highlighted fields and try again.')).toBeNull();
  });
});
