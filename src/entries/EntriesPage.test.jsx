import { act, render, screen, waitFor, within } from '@testing-library/react';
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
    if (screen.queryByLabelText('Payment method')) await user.selectOptions(screen.getByLabelText('Payment method'), 'pix');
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

const cardSettings = { has_credit_card: true, card_due_day: 10, card_best_purchase_day: 3 };
// Account 1 has a card and account 2 has none.
const withCard = ok([{ ...accounts[0], ...cardSettings }, accounts[1], accounts[2]]);
const suggestion = 'GET /api/accounts/1/card-due-date';
const suggestionNote = 'Suggested from the card settings. You can change it.';

// Gives a late answer the time to reach the form before asserting that it changed nothing.
const settle = () => act(() => new Promise((done) => { setTimeout(done, 20); }));
const method = () => screen.getByLabelText('Payment method');
const methodOptions = () => within(method()).getAllByRole('option').map((option) => option.textContent);
const purchaseDate = () => screen.getByLabelText('Purchase date');
const dueDate = () => screen.getByLabelText('Expected payment date');
const choose = (user, value) => user.selectOptions(method(), value);
const setDate = async (user, field, value) => {
  await user.clear(field());
  if (value) await user.type(field(), value);
};
const suggestions = (api) => api.calls.filter((call) => call.path.endsWith('/card-due-date')).map((call) => call.path + call.search);

async function openExpense(routes = {}) {
  const api = fakeApi({ ...baseReads, 'GET /api/accounts': withCard, 'POST /api/expenses': created({ id: 9 }), ...routes });
  const location = stubLocation('http://localhost/expenses/new');
  render(<EntriesPage options={expenses} mode="new" />);
  await screen.findByRole('button', { name: 'Record expense' });
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Description'), 'Lunch');
  await user.type(screen.getByLabelText('Amount (BRL)'), '10');
  await user.selectOptions(screen.getByLabelText('Account'), '1');
  await user.selectOptions(screen.getByLabelText('Category'), '11');
  return { api, location, user };
}

async function save(user, location, api) {
  await user.click(screen.getByRole('button', { name: 'Record expense' }));
  await waitFor(() => expect(location.assign).toHaveBeenCalled());
  return api.sent('POST /api/expenses')[0].body;
}

describe('the payment method of a new expense', () => {
  it('is required and offers the card only for an account that has one', async () => {
    const { api, user } = await openExpense();
    expect(method().required).toBe(true);
    expect(methodOptions()).toEqual(['Select a method', 'Pix', 'Debit card', 'Credit card']);
    await user.type(dueDate(), '2026-12-08');
    await user.click(screen.getByRole('button', { name: 'Record expense' }));
    expect(api.sent('POST /api/expenses')).toHaveLength(0);

    await user.selectOptions(screen.getByLabelText('Account'), '2');
    expect(methodOptions()).toEqual(['Select a method', 'Pix', 'Debit card']);
  });

  it.each(['pix', 'debit_card'])('sends %s with a manual due date and no purchase date', async (value) => {
    const { api, location, user } = await openExpense();
    await choose(user, value);
    expect(purchaseDate().required).toBe(false);
    await user.type(dueDate(), '2026-12-08');

    const body = await save(user, location, api);
    expect(body).toMatchObject({ payment_method: value, is_credit_card: false, expected_date: '2026-12-08' });
    expect(body).not.toHaveProperty('purchase_date');
    expect(suggestions(api)).toEqual([]);
  });

  it('forgets the card when the account changes to one without it', async () => {
    const { user } = await openExpense({ [suggestion]: ok({ due_date: '2027-01-10' }) });
    await choose(user, 'credit_card');
    await user.selectOptions(screen.getByLabelText('Account'), '2');

    expect(method().value).toBe('');
    expect(purchaseDate().required).toBe(false);

    // Coming back does not choose the card again.
    await user.selectOptions(screen.getByLabelText('Account'), '1');
    expect(method().value).toBe('');
  });

  it('requires a purchase date for the card, fills the due date, and sends what is saved', async () => {
    const { api, location, user } = await openExpense({ [suggestion]: ok({ due_date: '2027-01-10' }) });
    await choose(user, 'credit_card');
    expect(purchaseDate().required).toBe(true);
    expect(suggestions(api)).toEqual([]);

    await user.type(purchaseDate(), '2026-12-05');

    await waitFor(() => expect(dueDate().value).toBe('2027-01-10'));
    expect(screen.getByText(suggestionNote)).toBeTruthy();
    expect(suggestions(api)).toEqual(['/api/accounts/1/card-due-date?purchase_date=2026-12-05']);
    expect(await save(user, location, api)).toMatchObject({
      payment_method: 'credit_card', is_credit_card: true, purchase_date: '2026-12-05', expected_date: '2027-01-10',
    });
  });

  it('keeps the due date the user typed when the purchase date changes', async () => {
    const { api, location, user } = await openExpense({ [suggestion]: ok({ due_date: '2027-01-10' }) });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');
    await waitFor(() => expect(dueDate().value).toBe('2027-01-10'));

    await setDate(user, dueDate, '2027-01-22');
    await setDate(user, purchaseDate, '2026-12-06');

    expect(dueDate().value).toBe('2027-01-22');
    expect(screen.queryByText(suggestionNote)).toBeNull();
    expect(suggestions(api)).toHaveLength(1);
    expect(await save(user, location, api)).toMatchObject({ purchase_date: '2026-12-06', expected_date: '2027-01-22' });
  });

  it('does not let a slow suggestion overwrite what was typed', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { user } = await openExpense({ [suggestion]: () => gate.then(() => ok({ due_date: '2027-01-10' })) });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');
    await user.type(dueDate(), '2027-01-22');

    release();
    await settle();

    expect(dueDate().value).toBe('2027-01-22');
    expect(screen.queryByText(suggestionNote)).toBeNull();
    expect(screen.queryByText(/could not suggest/)).toBeNull();
  });

  it('does not keep the suggestion for another purchase date while the next one is pending', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, location, user } = await openExpense({
      [suggestion]: [ok({ due_date: '2027-01-10' }), () => gate.then(() => ok({ due_date: '2027-02-10' }))],
    });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');
    await waitFor(() => expect(dueDate().value).toBe('2027-01-10'));
    await setDate(user, purchaseDate, '2027-01-05');
    expect(dueDate().value).toBe('');

    // Saving does not wait for the answer: the user can type the date, and the late answer changes nothing.
    await user.type(dueDate(), '2027-02-22');
    const body = await save(user, location, api);
    release();
    await settle();

    expect(body).toMatchObject({ purchase_date: '2027-01-05', expected_date: '2027-02-22' });
    expect(dueDate().value).toBe('2027-02-22');
  });

  it.each([
    ['refused', invalid({ account: ['This account has no credit card.'] })],
    ['failing', { status: 500 }],
  ])('drops an earlier suggestion when the next one is %s', async (_, reply) => {
    const { user } = await openExpense({ [suggestion]: [ok({ due_date: '2027-01-10' }), reply] });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');
    await waitFor(() => expect(dueDate().value).toBe('2027-01-10'));

    await setDate(user, purchaseDate, '2026-12-20');

    expect(await screen.findByText('We could not suggest the due date. Enter it yourself.')).toBeTruthy();
    expect(dueDate().value).toBe('');
  });

  it.each([
    ['the method', (user) => choose(user, 'pix')],
    ['the account', (user) => user.selectOptions(screen.getByLabelText('Account'), '2')],
    ['the purchase date to none', (user) => user.clear(purchaseDate())],
  ])('drops the suggestion when the user changes %s', async (_, change) => {
    const { user } = await openExpense({ [suggestion]: ok({ due_date: '2027-01-10' }) });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');
    await waitFor(() => expect(dueDate().value).toBe('2027-01-10'));

    await change(user);

    expect(dueDate().value).toBe('');
    expect(screen.queryByText(suggestionNote)).toBeNull();
  });

  it('announces the note about the suggestion', async () => {
    const { user } = await openExpense({ [suggestion]: ok({ due_date: '2027-01-10' }) });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');

    await waitFor(() => expect(screen.getAllByRole('status').map((region) => region.textContent)).toContain(suggestionNote));
  });

  it('uses only the answer for the latest purchase date', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { user } = await openExpense({
      [suggestion]: ({ url }) => (url.searchParams.get('purchase_date') === '2026-12-05'
        ? gate.then(() => ok({ due_date: '2027-01-10' }))
        : ok({ due_date: '2027-02-10' })),
    });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');
    await setDate(user, purchaseDate, '2027-01-05');
    await waitFor(() => expect(dueDate().value).toBe('2027-02-10'));
    release();
    await settle();

    expect(dueDate().value).toBe('2027-02-10');
  });

  it.each([
    ['refused', invalid({ account: ['This account has no credit card.'] })],
    ['failing', { status: 500 }],
  ])('keeps the form usable when the suggestion is %s', async (_, reply) => {
    const { api, location, user } = await openExpense({ [suggestion]: reply });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');

    expect(await screen.findByText('We could not suggest the due date. Enter it yourself.')).toBeTruthy();
    expect(dueDate().value).toBe('');
    await user.type(dueDate(), '2027-01-10');
    expect(await save(user, location, api)).toMatchObject({ expected_date: '2027-01-10' });
  });

  it('shows the refusal of the card on the method field', async () => {
    const message = 'This account has no credit card. Choose another account or payment method.';
    const { user } = await openExpense({ [suggestion]: ok({ due_date: '2027-01-10' }), 'POST /api/expenses': invalid({ payment_method: [message] }) });
    await choose(user, 'credit_card');
    await user.type(purchaseDate(), '2026-12-05');
    await waitFor(() => expect(dueDate().value).toBe('2027-01-10'));
    await user.click(screen.getByRole('button', { name: 'Record expense' }));

    expect(await screen.findByText(message)).toBeTruthy();
    expect(method().getAttribute('aria-invalid')).toBe('true');
  });

  it('is not asked of income', async () => {
    fakeApi(baseReads);
    stubLocation('http://localhost/income/new');
    render(<EntriesPage options={income} mode="new" />);
    await screen.findByRole('button', { name: 'Record income' });

    expect(screen.queryByLabelText('Payment method')).toBeNull();
    expect(screen.queryByLabelText('Purchase date')).toBeNull();
  });
});

const expense = {
  id: 7, description: 'Sofa', amount: '30.00', account_id: 2, category_id: 11,
  expected_date: '2026-12-20', actual_date: null, status: 'pending', due: 'future',
  is_credit_card: false, payment_method: null, purchase_date: null,
};
// A card expense recorded on an account that has no card settings.
const cardExpense = { ...expense, is_credit_card: true, payment_method: 'credit_card', purchase_date: '2026-11-20' };

async function editExpense(entry, routes = {}) {
  const api = fakeApi({ ...baseReads, 'GET /api/accounts': withCard, 'GET /api/expenses/7': ok(entry), 'PATCH /api/expenses/7': ok(entry), ...routes });
  const location = stubLocation('http://localhost/expenses/7/edit');
  render(<EntriesPage options={expenses} entryId="7" mode="edit" />);
  await screen.findByRole('button', { name: 'Save changes' });
  return { api, location, user: userEvent.setup() };
}

async function saveEdit(user, location, api) {
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(location.assign).toHaveBeenCalled());
  return api.sent('PATCH /api/expenses/7')[0].body;
}

describe('editing the payment of an expense', () => {
  it('saves an expense recorded without a method without choosing one', async () => {
    const { api, location, user } = await editExpense(expense);
    expect(methodOptions()).toEqual(['Not informed', 'Pix', 'Debit card']);
    expect(method().value).toBe('');
    expect(method().required).toBe(false);

    const body = await saveEdit(user, location, api);
    expect(body).not.toHaveProperty('payment_method');
    expect(body).toMatchObject({ is_credit_card: false, expected_date: '2026-12-20' });
  });

  it('keeps Credit card listed for a card expense on an account without a card, and suggests nothing', async () => {
    const { api, location, user } = await editExpense(cardExpense);
    expect(methodOptions()).toEqual(['Select a method', 'Pix', 'Debit card', 'Credit card']);
    expect(method().value).toBe('credit_card');

    await setDate(user, purchaseDate, '2026-11-25');

    expect(dueDate().value).toBe('2026-12-20');
    expect(suggestions(api)).toEqual([]);
    expect(await saveEdit(user, location, api)).toMatchObject({
      payment_method: 'credit_card', is_credit_card: true, purchase_date: '2026-11-25', expected_date: '2026-12-20',
    });
  });

  it('asks for no due date until the purchase date, account, or method changes', async () => {
    const { api, location, user } = await editExpense({ ...cardExpense, account_id: 1 });
    await user.clear(screen.getByLabelText('Description'));
    await user.type(screen.getByLabelText('Description'), 'Couch');

    expect(await saveEdit(user, location, api)).toMatchObject({ payment_method: 'credit_card', expected_date: '2026-12-20' });
    expect(suggestions(api)).toEqual([]);
  });

  it.each([
    ['the purchase date', { ...cardExpense, account_id: 1 }, (user) => setDate(user, purchaseDate, '2026-12-05')],
    ['the method', { ...expense, account_id: 1, purchase_date: '2026-12-05' }, (user) => choose(user, 'credit_card')],
    ['the account', { ...cardExpense, account_id: 2 }, (user) => user.selectOptions(screen.getByLabelText('Account'), '1')],
  ])('replaces the due date when the user changes %s', async (_, entry, change) => {
    const { user } = await editExpense(entry, { [suggestion]: ok({ due_date: '2027-01-10' }) });

    await change(user);

    await waitFor(() => expect(dueDate().value).toBe('2027-01-10'));
  });

  it('returns to the stored due date when the next suggestion fails', async () => {
    const { user } = await editExpense({ ...cardExpense, account_id: 1 }, { [suggestion]: [ok({ due_date: '2027-01-10' }), { status: 500 }] });
    await setDate(user, purchaseDate, '2026-12-05');
    await waitFor(() => expect(dueDate().value).toBe('2027-01-10'));

    await setDate(user, purchaseDate, '2026-12-06');

    expect(await screen.findByText('We could not suggest the due date. Enter it yourself.')).toBeTruthy();
    expect(dueDate().value).toBe('2026-12-20');
  });

  it('switches a method without a suggestion and keeps the due date', async () => {
    const { api, location, user } = await editExpense({ ...cardExpense, account_id: 1 });
    await choose(user, 'pix');

    expect(await saveEdit(user, location, api)).toMatchObject({ payment_method: 'pix', is_credit_card: false, expected_date: '2026-12-20' });
    expect(suggestions(api)).toEqual([]);
  });

  it('records the payment of a card expense without changing its method', async () => {
    const { api, location, user } = await editExpense(cardExpense);
    await user.selectOptions(screen.getByLabelText('Status'), 'paid');
    await user.type(screen.getByLabelText('Actual payment date'), '2026-12-08');

    expect(await saveEdit(user, location, api)).toMatchObject({ status: 'paid', payment_method: 'credit_card', expected_date: '2026-12-20' });
  });
});

describe('the payment method in the details', () => {
  async function openExpenseDetail(entry) {
    fakeApi({ ...baseReads, 'GET /api/expenses/7': ok(entry) });
    stubLocation('http://localhost/expenses/7');
    render(<EntriesPage options={expenses} entryId="7" mode="detail" />);
    await screen.findByRole('heading', { name: entry.description });
    return screen.getByText('Payment method').nextElementSibling.textContent;
  }

  it.each([
    ['pix', 'Pix'], ['debit_card', 'Debit card'], ['credit_card', 'Credit card'], [null, 'Not informed'],
  ])('shows %s as %s', async (value, label) => {
    expect(await openExpenseDetail({ ...expense, payment_method: value })).toBe(label);
  });

  it('shows none for income', async () => {
    await openDetail({});
    expect(screen.queryByText('Payment method')).toBeNull();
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
