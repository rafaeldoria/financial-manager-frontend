import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, invalid, ok } from '../test/fakeApi.js';
import { baseReads } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import EntriesPage from './EntriesPage.jsx';
import { entryOptions } from './entryOptions.js';

const expenses = entryOptions.expenses;
const text = (element) => element.textContent.replace(/\s/g, ' ');

const cardExpense = {
  id: 7, description: 'Headphones', amount: '204.00', account_id: 1, category_id: 11,
  expected_date: '2027-01-08', actual_date: null, status: 'pending', due: 'future',
  is_credit_card: true, payment_method: 'credit_card', purchase_date: '2026-12-20',
};

const preview = (count, { recorded = [], token = 'a'.repeat(64) } = {}) => {
  const dates = ['2027-02-08', '2027-03-08', '2027-04-08', '2027-05-08', '2027-06-08'].slice(0, count);
  return ok({
    count, amount: '204.00', total_amount: `${204 * count}.00`, token,
    occurrences: dates.map((due_date) => ({ due_date, already_recorded: recorded.includes(due_date) })),
  });
};

const previewKey = 'GET /api/expenses/7/repetitions';
const createKey = 'POST /api/expenses/7/repetitions';
const done = (count) => ({ status: 201, body: { data: { source_id: 7, count } } });

async function openDetail(routes = {}, entry = cardExpense) {
  const api = fakeApi({ ...baseReads, 'GET /api/expenses/7': ok(entry), ...routes });
  const location = stubLocation('http://localhost/expenses/7');
  render(<EntriesPage options={expenses} entryId="7" mode="detail" />);
  await screen.findByRole('heading', { name: entry.description });
  return { api, location };
}

async function openDialog(user) {
  await user.click(screen.getByRole('button', { name: 'Repeat expense' }));
  return within(screen.getByRole('dialog', { name: 'Repeat expense' }));
}

async function ask(user, dialog, count) {
  const field = dialog.getByLabelText('Number of repetitions');
  await user.clear(field);
  await user.type(field, String(count));
  await user.click(dialog.getByRole('button', { name: 'Preview' }));
}

const createButton = (dialog) => dialog.getByRole('button', { name: /^Create/ });

describe('offering to repeat an expense', () => {
  it.each([
    ['Pix', { payment_method: 'pix', is_credit_card: false }],
    ['Debit card', { payment_method: 'debit_card', is_credit_card: false }],
    ['not informed', { payment_method: null, is_credit_card: false }],
    ['an archived account', { account_id: 3 }],
  ])('is not offered for %s', async (_, change) => {
    await openDetail({}, { ...cardExpense, ...change });

    expect(screen.queryByRole('button', { name: 'Repeat expense' })).toBeNull();
  });

  it('is offered for a credit card expense, paid or pending', async () => {
    await openDetail({}, { ...cardExpense, status: 'paid', due: null, actual_date: '2026-12-28' });

    expect(screen.getByRole('button', { name: 'Repeat expense' })).toBeTruthy();
  });

  it('is not offered for income', async () => {
    const income = { ...cardExpense, description: 'Bonus', category_id: 10, payment_method: 'credit_card' };
    fakeApi({ ...baseReads, 'GET /api/income/7': ok(income) });
    render(<EntriesPage options={entryOptions.income} entryId="7" mode="detail" />);
    await screen.findByRole('heading', { name: 'Bonus' });

    expect(screen.queryByRole('button', { name: 'Repeat expense' })).toBeNull();
  });
});

describe('repeating a credit card expense', () => {
  it('asks for the quantity and creates nothing before a preview', async () => {
    const user = userEvent.setup();
    const { api } = await openDetail();

    const dialog = await openDialog(user);

    expect(document.activeElement).toBe(dialog.getByLabelText('Number of repetitions'));
    expect(createButton(dialog).disabled).toBe(true);
    expect(api.sent(previewKey)).toHaveLength(0);
    expect(api.sent(createKey)).toHaveLength(0);
  });

  it.each(['0', '121', '1.5'])('sends no request for the quantity %s', async (count) => {
    const user = userEvent.setup();
    const { api } = await openDetail();
    const dialog = await openDialog(user);

    await ask(user, dialog, count);

    expect(api.sent(previewKey)).toHaveLength(0);
    expect(createButton(dialog).disabled).toBe(true);
  });

  it.each(['1', '120'])('asks for the preview of the limit quantity %s', async (count) => {
    const user = userEvent.setup();
    const { api } = await openDetail({ [previewKey]: preview(1) });
    const dialog = await openDialog(user);

    await ask(user, dialog, count);

    expect(await dialog.findByRole('region', { name: 'Preview' })).toBeTruthy();
    expect(api.sent(previewKey).map((call) => call.search)).toEqual([`?count=${count}`]);
  });

  it('previews the due dates and the additional total, then creates exactly that preview', async () => {
    const user = userEvent.setup();
    const { api, location } = await openDetail({ [previewKey]: preview(5), [createKey]: done(5) });
    const dialog = await openDialog(user);

    await ask(user, dialog, 5);

    const shown = await dialog.findByRole('region', { name: 'Preview' });
    expect(api.sent(previewKey)[0].search).toBe('?count=5');
    expect(text(shown)).toMatch(/5 new pending expenses of R\$ 204,00/);
    expect(text(shown)).toMatch(/Additional total: R\$ 1\.020,00/);
    expect(within(shown).getAllByRole('listitem').map(text)).toEqual(['Due 08/02/2027', 'Due 08/03/2027', 'Due 08/04/2027', 'Due 08/05/2027', 'Due 08/06/2027']);
    expect(dialog.queryByText(/Warning/)).toBeNull();
    expect(api.sent(createKey)).toHaveLength(0);

    await user.click(dialog.getByRole('button', { name: 'Create 5 expenses' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/expenses'));
    expect(api.sent(createKey)).toHaveLength(1);
    expect(api.sent(createKey)[0].body).toEqual({ count: 5, token: 'a'.repeat(64), submission_id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(createButton(dialog).disabled).toBe(true);
  });

  it('warns about dates that already have an identical expense', async () => {
    const user = userEvent.setup();
    await openDetail({ [previewKey]: preview(3, { recorded: ['2027-02-08', '2027-03-08'] }) });
    const dialog = await openDialog(user);

    await ask(user, dialog, 3);

    expect(await dialog.findByText(/Identical expenses already exist for 2 of these dates\./)).toBeTruthy();
    expect(dialog.getAllByRole('listitem').map(text)).toEqual(['Due 08/02/2027 · already recorded', 'Due 08/03/2027 · already recorded', 'Due 08/04/2027']);
  });

  it('drops the preview when the quantity changes', async () => {
    const user = userEvent.setup();
    const { api } = await openDetail({ [previewKey]: preview(2) });
    const dialog = await openDialog(user);
    await ask(user, dialog, 2);
    await dialog.findByRole('region', { name: 'Preview' });

    await user.type(dialog.getByLabelText('Number of repetitions'), '4');

    expect(dialog.queryByRole('region', { name: 'Preview' })).toBeNull();
    expect(createButton(dialog).disabled).toBe(true);
    expect(api.sent(createKey)).toHaveLength(0);
  });

  it('asks for a new preview when the server refuses the outdated one', async () => {
    const user = userEvent.setup();
    const message = 'This expense or its repetitions changed. Review a new preview before confirming.';
    const { api, location } = await openDetail({
      [previewKey]: [preview(2), preview(2, { token: 'b'.repeat(64) })],
      [createKey]: [invalid({ token: [message] }), done(2)],
    });
    const dialog = await openDialog(user);
    await ask(user, dialog, 2);
    await user.click(await dialog.findByRole('button', { name: 'Create 2 expenses' }));

    expect(await dialog.findByText(new RegExp(message))).toBeTruthy();
    expect(dialog.queryByRole('region', { name: 'Preview' })).toBeNull();
    expect(createButton(dialog).disabled).toBe(true);
    expect(location.assign).not.toHaveBeenCalled();

    await user.click(dialog.getByRole('button', { name: 'Preview' }));
    await user.click(await dialog.findByRole('button', { name: 'Create 2 expenses' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalled());
    expect(api.sent(createKey)[1].body.token).toBe('b'.repeat(64));
  });

  it('retries with the same submission id after a lost answer, even after closing the dialog', async () => {
    const user = userEvent.setup();
    const { api, location } = await openDetail({
      [previewKey]: preview(2),
      [createKey]: [new TypeError('network'), { status: 502 }, done(2)],
    });
    let dialog = await openDialog(user);
    await ask(user, dialog, 2);
    await user.click(await dialog.findByRole('button', { name: 'Create 2 expenses' }));
    expect(await dialog.findByText(/could not confirm that your change was saved/)).toBeTruthy();
    expect(api.sent(createKey)).toHaveLength(1);

    await user.click(dialog.getByRole('button', { name: 'Create 2 expenses' }));
    await waitFor(() => expect(api.sent(createKey)).toHaveLength(2));
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    dialog = await openDialog(user);
    expect(dialog.getByLabelText('Number of repetitions').value).toBe('');
    expect(dialog.queryByText(/could not confirm/)).toBeNull();
    await ask(user, dialog, 2);
    await user.click(await dialog.findByRole('button', { name: 'Create 2 expenses' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalled());
    expect(new Set(api.sent(createKey).map((call) => call.body.submission_id)).size).toBe(1);
  });

  it('takes a new submission id when the old one belongs to other details', async () => {
    const user = userEvent.setup();
    const message = 'This submission was already used for different details.';
    const { api } = await openDetail({ [previewKey]: preview(1), [createKey]: [invalid({ submission_id: [message] }), done(1)] });
    const dialog = await openDialog(user);
    await ask(user, dialog, 1);
    await user.click(await dialog.findByRole('button', { name: 'Create 1 expense' }));
    expect(await dialog.findByText(new RegExp(message))).toBeTruthy();

    await user.click(dialog.getByRole('button', { name: 'Create 1 expense' }));

    await waitFor(() => expect(api.sent(createKey)).toHaveLength(2));
    const [first, second] = api.sent(createKey).map((call) => call.body.submission_id);
    expect(second).not.toBe(first);
  });

  it('sends one creation while it is pending', async () => {
    const user = userEvent.setup();
    let answer;
    const { api } = await openDetail({ [previewKey]: preview(2), [createKey]: () => new Promise((resolve) => { answer = resolve; }) });
    const dialog = await openDialog(user);
    await ask(user, dialog, 2);
    const create = await dialog.findByRole('button', { name: 'Create 2 expenses' });

    await user.dblClick(create);
    await user.click(create);

    expect(create.disabled).toBe(true);
    expect(dialog.getByRole('button', { name: 'Cancel' }).disabled).toBe(true);
    expect(api.sent(createKey)).toHaveLength(1);
    await act(async () => answer(done(2)));
  });

  it('keeps the focus on the preview button while loading and sends one request', async () => {
    const user = userEvent.setup();
    let answer;
    const { api } = await openDetail({ [previewKey]: () => new Promise((resolve) => { answer = resolve; }) });
    const dialog = await openDialog(user);

    await ask(user, dialog, 2);
    const loading = dialog.getByRole('button', { name: 'Loading preview…' });
    await user.click(loading);

    expect(loading.disabled).toBe(false);
    expect(document.activeElement).toBe(loading);
    expect(api.sent(previewKey)).toHaveLength(1);
    await act(async () => answer(preview(2)));
    expect(document.activeElement).toBe(dialog.getByRole('button', { name: 'Preview' }));
  });

  it('shows the field error of a refused quantity', async () => {
    const user = userEvent.setup();
    const message = 'The repetitions would pass the year 9999. Repeat fewer times.';
    await openDetail({ [previewKey]: invalid({ count: [message] }) });
    const dialog = await openDialog(user);

    await ask(user, dialog, 2);

    expect(await dialog.findByText(message)).toBeTruthy();
    expect(dialog.getByLabelText('Number of repetitions').getAttribute('aria-invalid')).toBe('true');
    expect(createButton(dialog).disabled).toBe(true);
  });

  it.each([
    ['a rate limit', { status: 429, headers: { 'Retry-After': '30' } }, /Wait 30 seconds/],
    ['a server failure', { status: 500 }, /server is unavailable/],
  ])('explains %s on the preview and lets the user try again', async (_, failure, message) => {
    const user = userEvent.setup();
    await openDetail({ [previewKey]: [failure, preview(2)] });
    const dialog = await openDialog(user);

    await ask(user, dialog, 2);
    expect(await dialog.findByText(message)).toBeTruthy();
    await user.click(dialog.getByRole('button', { name: 'Preview' }));

    expect(await dialog.findByRole('region', { name: 'Preview' })).toBeTruthy();
    expect(dialog.queryByText(message)).toBeNull();
  });

  it('replaces the page when the expense no longer exists', async () => {
    const user = userEvent.setup();
    await openDetail({ [previewKey]: { status: 404 } });
    const dialog = await openDialog(user);

    await ask(user, dialog, 2);

    expect(await screen.findByText('This expense could not be found.')).toBeTruthy();
  });

  it('ignores the answer of a preview the user cancelled', async () => {
    const user = userEvent.setup();
    let answer;
    await openDetail({ [previewKey]: () => new Promise((resolve) => { answer = resolve; }) });
    let dialog = await openDialog(user);
    await ask(user, dialog, 2);

    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await act(async () => answer(preview(2)));
    dialog = await openDialog(user);

    expect(dialog.queryByRole('region', { name: 'Preview' })).toBeNull();
    expect(createButton(dialog).disabled).toBe(true);
  });
});
