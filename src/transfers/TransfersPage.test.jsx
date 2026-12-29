import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { created, fakeApi, invalid, negativeBalance, ok } from '../test/fakeApi.js';
import { accounts } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import TransfersPage from './TransfersPage.jsx';

const transfer = { id: 6, source_account_id: 1, destination_account_id: 2, amount: '20.00', operation_date: '2026-12-08' };
const text = (element) => element.textContent.replace(/\s/g, ' ');

async function open(mode, routes = {}, url = 'http://localhost/transfers/new') {
  const api = fakeApi({ 'GET /api/accounts': ok(accounts), ...routes });
  const location = stubLocation(url);
  render(<TransfersPage transferId={mode === 'new' ? undefined : '6'} mode={mode} />);
  await screen.findByRole('heading', { level: 1 });
  return { api, location, user: userEvent.setup() };
}

async function fillAndSend(user) {
  await screen.findByRole('button', { name: 'Record transfer' });
  await user.selectOptions(screen.getByLabelText('Source account'), '1');
  await user.selectOptions(screen.getByLabelText('Destination account'), '2');
  await user.type(screen.getByLabelText('Amount (BRL)'), '20');
  await user.type(screen.getByLabelText('Transfer date'), '2026-12-08');
  await user.click(screen.getByRole('button', { name: 'Record transfer' }));
}

describe('recording a transfer', () => {
  // Backend README (Transfers): creation requires a UUID submission_id; both accounts must be distinct and active.
  it('sends the exact amount with a submission id and opens the new transfer', async () => {
    const { api, location, user } = await open('new', { 'POST /api/transfers': created(transfer) });
    await fillAndSend(user);

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/transfers/6'));
    const [{ body }] = api.sent('POST /api/transfers');
    expect(body).toMatchObject({ source_account_id: '1', destination_account_id: '2', amount: '20.00', operation_date: '2026-12-08' });
    expect(body.submission_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('offers only active accounts', async () => {
    await open('new');
    const names = within(screen.getByLabelText('Source account')).getAllByRole('option').map((option) => option.textContent);
    expect(names).toEqual(['Select an account', 'Checking', 'Savings']);
  });

  it('asks before leaving an account negative and resends both the confirmation and the same submission id', async () => {
    const { api, location, user } = await open('new', { 'POST /api/transfers': [negativeBalance({ 1: '-15.00' }), created(transfer)] });
    await fillAndSend(user);

    const dialog = await screen.findByRole('dialog', { name: 'Confirm negative balance' });
    expect(text(dialog)).toMatch(/Checking\s*-R\$\s*15,00/);
    expect(location.assign).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Confirm transfer' }));
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/transfers/6'));
    const [first, second] = api.sent('POST /api/transfers');
    expect(second.body).toEqual({ ...first.body, confirmed_balances: { 1: '-15.00' } });
  });

  it('shows the transfer-level refusal from the server', async () => {
    const { user } = await open('new', { 'POST /api/transfers': invalid({ transfer: ['This transfer cannot be recorded.'] }) });
    await fillAndSend(user);

    expect(await screen.findByText(/This transfer cannot be recorded\./)).toBeTruthy();
  });

  it('sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = await open('new', { 'POST /api/transfers': () => gate.then(() => created(transfer)) });
    await screen.findByRole('button', { name: 'Record transfer' });
    await user.selectOptions(screen.getByLabelText('Source account'), '1');
    await user.selectOptions(screen.getByLabelText('Destination account'), '2');
    await user.type(screen.getByLabelText('Amount (BRL)'), '20');
    await user.type(screen.getByLabelText('Transfer date'), '2026-12-08');

    await user.dblClick(screen.getByRole('button', { name: 'Record transfer' }));
    release();

    await waitFor(() => expect(api.sent('POST /api/transfers')).toHaveLength(1));
  });
});

describe('an existing transfer', () => {
  const detail = { 'GET /api/transfers/6': ok(transfer) };

  it('asks to confirm the negative balance of a deletion before deleting', async () => {
    const { api, location, user } = await open('detail', { ...detail, 'DELETE /api/transfers/6': [negativeBalance({ 2: '-5.00' }), { status: 204 }] }, 'http://localhost/transfers/6');
    await user.click(screen.getByRole('button', { name: 'Delete transfer' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete transfer?' })).getByRole('button', { name: 'Delete transfer' }));

    const dialog = await screen.findByRole('dialog', { name: 'Confirm negative balance' });
    expect(text(dialog)).toMatch(/Deleting this transfer would leave these balances/);
    expect(text(dialog)).toMatch(/Savings\s*-R\$\s*5,00/);
    expect(location.assign).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Delete transfer' }));
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/transfers'));
    expect(api.sent('DELETE /api/transfers/6')[1].body).toEqual({ confirmed: true, confirmed_balances: { 2: '-5.00' } });
  });

  it('keeps the transfer when the user declines', async () => {
    const { api, location, user } = await open('detail', { ...detail, 'DELETE /api/transfers/6': negativeBalance({ 2: '-5.00' }) }, 'http://localhost/transfers/6');
    await user.click(screen.getByRole('button', { name: 'Delete transfer' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete transfer?' })).getByRole('button', { name: 'Delete transfer' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Confirm negative balance' })).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.sent('DELETE /api/transfers/6')).toHaveLength(1);
    expect(location.assign).not.toHaveBeenCalled();
  });

  it('does not change a transfer that touches an archived account', async () => {
    await open('detail', { 'GET /api/transfers/6': ok({ ...transfer, destination_account_id: 3 }) }, 'http://localhost/transfers/6');

    expect(screen.getByText(/Reactivate the archived accounts to edit or delete this transfer/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete transfer' })).toBeNull();
  });

  it('asks to reactivate instead of showing the edit form of a transfer with an archived account', async () => {
    fakeApi({ 'GET /api/accounts': ok(accounts), 'GET /api/transfers/6': ok({ ...transfer, destination_account_id: 3 }) });
    stubLocation('http://localhost/transfers/6/edit');
    render(<TransfersPage transferId="6" mode="edit" />);

    expect(await screen.findByText('Reactivate the archived accounts to edit this transfer.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('shows an error instead of guessing when a transfer points to an unknown account', async () => {
    fakeApi({ 'GET /api/accounts': ok(accounts), 'GET /api/transfers/6': ok({ ...transfer, destination_account_id: 99 }) });
    stubLocation('http://localhost/transfers/6');
    render(<TransfersPage transferId="6" mode="detail" />);

    expect(await screen.findByText('We could not load transfers.')).toBeTruthy();
  });

  it('labels two accounts with the same name by id', async () => {
    const twins = [{ ...accounts[0] }, { ...accounts[1], name: 'Checking' }];
    fakeApi({ 'GET /api/accounts': ok(twins), 'GET /api/transfers/6': ok(transfer) });
    stubLocation('http://localhost/transfers/6');
    render(<TransfersPage transferId="6" mode="detail" />);

    expect(await screen.findByText('Checking (#1)')).toBeTruthy();
    expect(screen.getByText('Checking (#2)')).toBeTruthy();
  });
});
