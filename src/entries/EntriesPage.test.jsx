import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { created, fakeApi, invalid, negativeBalance, ok } from '../test/fakeApi.js';
import { accounts, baseReads, receivedIncome } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import EntriesPage from './EntriesPage.jsx';
import { entryOptions } from './entryOptions.js';

const income = entryOptions.income;
const expenses = entryOptions.expenses;
const text = (element) => element.textContent.replace(/\s/g, ' ');

async function openDetail(routes, entry = receivedIncome) {
  const api = fakeApi({ ...baseReads, [`GET /api/income/${entry.id}`]: ok(entry), ...routes });
  const location = stubLocation(`http://localhost/income/${entry.id}`);
  render(<EntriesPage options={income} entryId={String(entry.id)} mode="detail" />);
  await screen.findByRole('heading', { name: entry.description });
  return { api, location };
}

describe('deleting an entry', () => {
  // Backend README (Expenses): deleting a received income that would leave an account negative answers
  // 422 negative_balance; resend DELETE with confirmed_balances after the user confirms.
  it('asks to confirm the negative balance instead of treating the refusal as a deletion', async () => {
    const user = userEvent.setup();
    const { api, location } = await openDetail({ 'DELETE /api/income/4': negativeBalance({ 1: '-30.00' }) });

    await user.click(screen.getByRole('button', { name: 'Delete income' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete income?' })).getByRole('button', { name: 'Delete income' }));

    const balances = await screen.findByRole('dialog', { name: 'Confirm negative balance' });
    expect(text(balances)).toMatch(/Checking\s*-R\$\s*30,00/);
    expect(api.sent('DELETE /api/income/4')).toHaveLength(1);
    expect(api.sent('DELETE /api/income/4')[0].body).toEqual({ confirmed: true });
    expect(location.assign).not.toHaveBeenCalled();
  });

  it('deletes after the user confirms, sending the balances the server reported', async () => {
    const user = userEvent.setup();
    const { api, location } = await openDetail({ 'DELETE /api/income/4': [negativeBalance({ 1: '-30.00' }), { status: 204 }] });

    await user.click(screen.getByRole('button', { name: 'Delete income' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete income?' })).getByRole('button', { name: 'Delete income' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Confirm negative balance' })).getByRole('button', { name: 'Delete income' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/income'));
    expect(api.sent('DELETE /api/income/4')[1].body).toEqual({ confirmed: true, confirmed_balances: { 1: '-30.00' } });
  });

  it('keeps the income when the user declines the negative balance', async () => {
    const user = userEvent.setup();
    const { api, location } = await openDetail({ 'DELETE /api/income/4': negativeBalance({ 1: '-30.00' }) });

    await user.click(screen.getByRole('button', { name: 'Delete income' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete income?' })).getByRole('button', { name: 'Delete income' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Confirm negative balance' })).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.sent('DELETE /api/income/4')).toHaveLength(1);
    expect(location.assign).not.toHaveBeenCalled();
  });

  it('sends no second deletion while the page is leaving', async () => {
    const user = userEvent.setup();
    const { api, location } = await openDetail({ 'DELETE /api/income/4': { status: 204 } });
    await user.click(screen.getByRole('button', { name: 'Delete income' }));
    const confirm = within(screen.getByRole('dialog', { name: 'Delete income?' })).getByRole('button', { name: 'Delete income' });

    await user.click(confirm);
    await waitFor(() => expect(location.assign).toHaveBeenCalled());
    expect(confirm.disabled).toBe(true);
    await user.click(confirm);
    expect(api.sent('DELETE /api/income/4')).toHaveLength(1);
  });

  it('deletes straight away when no balance goes negative', async () => {
    const user = userEvent.setup();
    const { api, location } = await openDetail({ 'DELETE /api/income/4': { status: 204 } });

    await user.click(screen.getByRole('button', { name: 'Delete income' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete income?' })).getByRole('button', { name: 'Delete income' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/income'));
    expect(api.sent('DELETE /api/income/4')).toHaveLength(1);
  });

  it('shows the reason when the server refuses the deletion', async () => {
    const user = userEvent.setup();
    await openDetail({ 'DELETE /api/income/4': invalid({ account: ['Reactivate the account first.'] }) });

    await user.click(screen.getByRole('button', { name: 'Delete income' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete income?' })).getByRole('button', { name: 'Delete income' }));

    expect(await screen.findByText(/Reactivate the account first\./)).toBeTruthy();
  });

  it('offers no change for an entry of an archived account', async () => {
    await openDetail({}, { ...receivedIncome, account_id: 3 });

    expect(screen.getByText(/Reactivate the account to edit or delete this income/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete income' })).toBeNull();
  });
});

describe('editing an entry', () => {
  async function openEdit(routes) {
    const api = fakeApi({ ...baseReads, 'GET /api/income/4': ok(receivedIncome), ...routes });
    const location = stubLocation('http://localhost/income/4/edit');
    render(<EntriesPage options={income} entryId="4" mode="edit" />);
    await screen.findByRole('button', { name: 'Save changes' });
    return { api, location };
  }

  it('confirms every account a move would leave negative and resends all the balances', async () => {
    const user = userEvent.setup();
    const reported = { 1: '-30.00', 2: '-5.00' };
    const { api, location } = await openEdit({ 'PATCH /api/income/4': [negativeBalance(reported), { status: 200, body: { data: receivedIncome } }] });

    await user.selectOptions(screen.getByLabelText('Account'), '2');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    const dialog = await screen.findByRole('dialog', { name: 'Confirm negative balance' });
    expect(text(dialog)).toMatch(/Checking\s*-R\$\s*30,00/);
    expect(text(dialog)).toMatch(/Savings\s*-R\$\s*5,00/);

    await user.click(within(dialog).getByRole('button', { name: 'Confirm and save' }));
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/income/4'));

    const [first, second] = api.sent('PATCH /api/income/4');
    expect(first.body).not.toHaveProperty('confirmed_balances');
    expect(first.body.account_id).toBe('2');
    expect(second.body).toEqual({ ...first.body, confirmed_balances: reported });
    expect(second.body).not.toHaveProperty('confirmed_balance');
  });

  // Backend README: the submission id is accepted on creation only.
  it('sends no submission id when changing an existing entry', async () => {
    const user = userEvent.setup();
    const { api } = await openEdit({ 'PATCH /api/income/4': { status: 200, body: { data: receivedIncome } } });

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(api.sent('PATCH /api/income/4')).toHaveLength(1));
    expect(api.sent('PATCH /api/income/4')[0].body).not.toHaveProperty('submission_id');
  });

  it('refuses to edit an entry of an archived account', async () => {
    fakeApi({ ...baseReads, 'GET /api/income/4': ok({ ...receivedIncome, account_id: 3 }) });
    stubLocation('http://localhost/income/4/edit');
    render(<EntriesPage options={income} entryId="4" mode="edit" />);

    expect(await screen.findByText('Reactivate the account to edit this income.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });
});

describe('recording an entry', () => {
  async function openNew(options, routes) {
    const path = options.path;
    const api = fakeApi({ ...baseReads, ...routes });
    const location = stubLocation(`http://localhost${path}/new`);
    render(<EntriesPage options={options} mode="new" />);
    await screen.findByRole('button', { name: `Record ${options.name}` });
    return { api, location, user: userEvent.setup() };
  }

  async function fill(user, category, amount = '12,5') {
    await user.type(screen.getByLabelText('Description'), 'Lunch');
    await user.type(screen.getByLabelText('Amount (BRL)'), amount);
    await user.selectOptions(screen.getByLabelText('Account'), '1');
    await user.selectOptions(screen.getByLabelText('Category'), category);
    await user.type(screen.getByLabelText(/Expected .* date/), '2026-12-08');
  }

  // Backend README: every creation of income or an expense requires a UUID `submission_id`.
  it.each([
    [income, '10', '/api/income', '/income/9'],
    [expenses, '11', '/api/expenses', '/expenses/9'],
  ])('sends the %# kind with an exact amount and a submission id', async (options, category, endpoint, destination) => {
    const { api, location, user } = await openNew(options, { [`POST ${endpoint}`]: created({ id: 9 }) });
    await fill(user, category);

    await user.click(screen.getByRole('button', { name: `Record ${options.name}` }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith(destination));
    const [{ body }] = api.sent(`POST ${endpoint}`);
    expect(body).toMatchObject({ description: 'Lunch', amount: '12.50', account_id: '1', category_id: category, expected_date: '2026-12-08', status: 'pending' });
    expect(body.submission_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('sends the card flag with its purchase date, and nothing for an ordinary expense', async () => {
    const { api, location, user } = await openNew(expenses, { 'POST /api/expenses': created({ id: 9 }) });
    await fill(user, '11');
    await user.click(screen.getByRole('button', { name: 'Record expense' }));
    await waitFor(() => expect(location.assign).toHaveBeenCalled());
    expect(api.sent('POST /api/expenses')[0].body).toMatchObject({ is_credit_card: false });
    expect(api.sent('POST /api/expenses')[0].body.purchase_date).toBeUndefined();
  });

  it('requires a purchase date for a card purchase and sends it', async () => {
    const { api, location, user } = await openNew(expenses, { 'POST /api/expenses': created({ id: 9 }) });
    await fill(user, '11');
    await user.click(screen.getByRole('checkbox', { name: /Credit card purchase/ }));
    await user.type(screen.getByLabelText('Purchase date'), '2026-11-20');
    await user.click(screen.getByRole('button', { name: 'Record expense' }));
    await waitFor(() => expect(location.assign).toHaveBeenCalled());
    expect(api.sent('POST /api/expenses')[0].body).toMatchObject({ is_credit_card: true, purchase_date: '2026-11-20' });
  });

  it('offers no card fields for income', async () => {
    await openNew(income, {});
    expect(screen.queryByRole('checkbox', { name: /Credit card purchase/ })).toBeNull();
  });

  it('retries with the same submission id after the connection failed', async () => {
    const { api, location, user } = await openNew(income, { 'POST /api/income': [new TypeError('Failed to fetch'), created({ id: 9 })] });
    await fill(user, '10');

    await user.click(screen.getByRole('button', { name: 'Record income' }));
    expect(await screen.findByText(/We could not confirm that your change was saved/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Record income' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/income/9'));
    const [first, second] = api.sent('POST /api/income');
    expect(second.body.submission_id).toBe(first.body.submission_id);
  });

  it('sends the write once on 502 and reuses the submission id when the user retries', async () => {
    const { api, location, user } = await openNew(income, { 'POST /api/income': [{ status: 502 }, created({ id: 9 })] });
    await fill(user, '10');

    await user.click(screen.getByRole('button', { name: 'Record income' }));
    expect(await screen.findByText(/Check your history before trying again/)).toBeTruthy();
    expect(api.sent('POST /api/income')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Record income' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/income/9'));
    const [first, second] = api.sent('POST /api/income');
    expect(second.body.submission_id).toBe(first.body.submission_id);
  });

  it('asks to confirm a payment that leaves the account negative, then resends with the same submission id', async () => {
    const { api, location, user } = await openNew(expenses, { 'POST /api/expenses': [negativeBalance({ 1: '-12.50' }), created({ id: 9 })] });
    await fill(user, '11');
    await user.click(screen.getByRole('button', { name: 'Record expense' }));

    const dialog = await screen.findByRole('dialog', { name: 'Confirm negative balance' });
    expect(text(dialog)).toMatch(/Checking\s*-R\$\s*12,50/);
    expect(location.assign).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and save' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/expenses/9'));
    const [first, second] = api.sent('POST /api/expenses');
    expect(second.body).toEqual({ ...first.body, confirmed_balances: { 1: '-12.50' } });
  });

  it('sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = await openNew(income, { 'POST /api/income': () => gate.then(() => created({ id: 9 })) });
    await fill(user, '10');

    await user.dblClick(screen.getByRole('button', { name: 'Record income' }));
    release();

    await waitFor(() => expect(api.sent('POST /api/income')).toHaveLength(1));
  });

  it('shows the server field errors beside the fields and keeps what was typed', async () => {
    const { user } = await openNew(income, { 'POST /api/income': invalid({ amount: ['The amount must be greater than zero.'] }) });
    await fill(user, '10', '0');

    await user.click(screen.getByRole('button', { name: 'Record income' }));

    expect(await screen.findByText('The amount must be greater than zero.')).toBeTruthy();
    expect(screen.getByLabelText('Amount (BRL)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Amount (BRL)').value).toBe('0');
    expect(screen.getByLabelText('Description').value).toBe('Lunch');
  });

  it('tells how long to wait after too many requests, without leaving the form', async () => {
    const { user } = await openNew(income, { 'POST /api/income': { status: 429, headers: { 'Retry-After': '30' } } });
    await fill(user, '10');

    await user.click(screen.getByRole('button', { name: 'Record income' }));

    expect(await screen.findByText(/Wait 30 seconds and try again/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record income' })).toBeTruthy();
  });

  it('offers only active accounts and the categories of its type', async () => {
    await openNew(income, {});

    const accountOptions = within(screen.getByLabelText('Account')).getAllByRole('option').map((option) => option.textContent);
    expect(accountOptions).toEqual(['Select an account', 'Checking', 'Savings']);
    const categoryOptions = within(screen.getByLabelText('Category')).getAllByRole('option').map((option) => option.textContent);
    expect(categoryOptions).toEqual(['Select a category', 'Salary']);
  });
});

describe('the entries list and the page states', () => {
  it('lists the history with formatted amounts and a link to the next page', async () => {
    fakeApi({ ...baseReads, 'GET /api/income': ok({ items: [{ ...receivedIncome, amount: '1234.50' }], page: 1, has_more: true }) });
    stubLocation('http://localhost/income');
    render(<EntriesPage options={income} mode="list" />);

    expect(await screen.findByRole('link', { name: 'Bonus' })).toBeTruthy();
    expect(text(screen.getByText(/1\.234,50/))).toMatch(/R\$\s*1\.234,50/);
    expect(screen.getByText(/Received · 02\/12\/2026/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Next page' }).getAttribute('href')).toBe('?page=2');
  });

  it('asks the user to sign in when the session ended', async () => {
    fakeApi({ 'GET /api/income': { status: 401 }, 'GET /api/accounts': { status: 401 }, 'GET /api/categories': { status: 401 } });
    stubLocation('http://localhost/income');
    render(<EntriesPage options={income} mode="list" />);

    expect(await screen.findByText('Sign in to see income.')).toBeTruthy();
  });

  it('offers to try again when loading fails', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ ...baseReads, 'GET /api/income': [{ status: 500 }, ok({ items: [], page: 1, has_more: false })] });
    stubLocation('http://localhost/income');
    render(<EntriesPage options={income} mode="list" />);

    expect(await screen.findByText('The server is unavailable right now. Try again in a few moments.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('No income has been recorded yet.')).toBeTruthy();
    expect(api.sent('GET /api/income')).toHaveLength(2);
  });

  it('never mixes reads that came from two different sessions', async () => {
    fakeApi({ ...baseReads, 'GET /api/accounts': ok(accounts, 'other user'), 'GET /api/income': ok({ items: [receivedIncome], page: 1, has_more: false }) });
    stubLocation('http://localhost/income');
    render(<EntriesPage options={income} mode="list" />);

    expect(await screen.findByText('Reload this page to confirm your current session.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Bonus' })).toBeNull();
  });

  it('drops the data on screen when another tab signs in', async () => {
    fakeApi({ ...baseReads, 'GET /api/income': ok({ items: [receivedIncome], page: 1, has_more: false }) });
    stubLocation('http://localhost/income');
    render(<EntriesPage options={income} mode="list" />);
    await screen.findByRole('link', { name: 'Bonus' });

    const channel = new BroadcastChannel('financial-manager-session');
    channel.postMessage('signed-in');
    channel.close();

    expect(await screen.findByText('Reload this page to confirm your current session.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Bonus' })).toBeNull();
  });
});
