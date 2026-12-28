import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, invalid, ok } from '../test/fakeApi.js';
import { accounts, baseReads, categories, receivedIncome } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import EntriesPage from './EntriesPage.jsx';
import { entryOptions } from './entryOptions.js';

const rent = {
  id: 20, description: 'Rent', amount: '900.00', account_id: 1, category_id: 11,
  expected_date: '2026-12-10', actual_date: null, purchase_date: null, is_credit_card: false, status: 'pending', due: 'future',
};
const market = { ...rent, id: 21, description: 'Market', purchase_date: '2026-11-15' };
const listOf = (items, extra) => ok({ items, page: 1, has_more: false, ...extra });
const listReply = (items, extra) => ({ ...baseReads, 'GET /api/expenses': listOf(items, extra) });

async function openList(address = '/expenses', routes = listReply([market, rent]), options = entryOptions.expenses) {
  const api = fakeApi(routes);
  stubLocation(`http://localhost${address}`);
  render(<EntriesPage options={options} mode="list" />);
  await screen.findByRole('heading', { name: `${options.type === 'expense' ? 'Expense' : 'Income'} history` });
  return api;
}

const query = (api) => Object.fromEntries(new URLSearchParams(api.sent('GET /api/expenses')[0].search));
const form = () => screen.getByRole('form', { name: 'Filters' });
const submitted = () => Object.fromEntries(new FormData(form()));
const optionTexts = (label) => within(screen.getByLabelText(label)).getAllByRole('option').map((option) => option.textContent);
const hrefOf = (name) => screen.getByRole('link', { name }).getAttribute('href');

describe('expense list', () => {
  it('asks for 25 expenses of the first page without filters', async () => {
    const api = await openList();

    expect(query(api)).toEqual({ per_page: '25', page: '1' });
    expect(screen.getByLabelText('Items per page').value).toBe('25');
    expect(optionTexts('Items per page')).toEqual(['10', '25', '50', '100']);
  });

  it('shows the purchase date only for the expenses that have one', async () => {
    await openList();

    const [first, second] = screen.getAllByRole('listitem').filter((item) => within(item).queryByRole('link', { name: /^(Market|Rent)$/ }));
    expect(first.textContent).toContain('Purchased 15/11/2026');
    expect(second.textContent).not.toContain('Purchased');
    expect(within(first).getByRole('link', { name: 'Market' }).getAttribute('href')).toBe('/expenses/21');
  });

  it('sends every filter of the address to the API and shows it in the form', async () => {
    const chosen = {
      search: 'rent', account_id: '3', category_id: '11', status: 'paid',
      purchase_from: '2026-11-01', purchase_to: '2026-11-30', expected_from: '2026-12-01', expected_to: '2026-12-31',
    };
    const api = await openList(`/expenses?${new URLSearchParams({ ...chosen, per_page: '50', page: '2' })}`);

    expect(query(api)).toEqual({ ...chosen, per_page: '50', page: '2' });
    // Submitting the form again carries the filters and no page, so a change starts on the first page.
    expect(submitted()).toEqual({ ...chosen, per_page: '50' });
    expect(form().getAttribute('method')).toBe('get');
    expect(form().getAttribute('action')).toBe('/expenses');
  });

  it('returns to the first page with the new filter and size', async () => {
    const user = userEvent.setup();
    await openList('/expenses?page=3');

    await user.selectOptions(screen.getByLabelText('Status'), 'pending');
    await user.selectOptions(screen.getByLabelText('Items per page'), '10');

    expect(submitted()).toMatchObject({ status: 'pending', per_page: '10' });
    expect(submitted()).not.toHaveProperty('page');
    expect(screen.getByRole('button', { name: 'Apply filters' }).getAttribute('type')).toBe('submit');
  });

  it('ignores empty and unreadable parameters', async () => {
    const api = await openList('/expenses?search=+&account_id=abc&category_id=0&status=received&purchase_from=01/11/2026&per_page=20&expected_to=');

    expect(query(api)).toEqual({ per_page: '25', page: '1' });
  });

  it.each(['abc', '0', '-1', '1.5', '100000001'])('reads the first page when the address asks for page %s', async (page) => {
    const api = await openList(`/expenses?page=${page}`);

    expect(query(api)).toEqual({ per_page: '25', page: '1' });
  });

  it('keeps the filters and the page size in the page links', async () => {
    await openList('/expenses?status=pending&per_page=10&page=2', listReply([rent], { page: 2, has_more: true }));

    expect(hrefOf('Previous page')).toBe('?status=pending&per_page=10&page=1');
    expect(hrefOf('Next page')).toBe('?status=pending&per_page=10&page=3');
  });

  it('clears the filters and keeps the page size', async () => {
    await openList('/expenses?status=pending&per_page=50');
    expect(hrefOf('Clear filters')).toBe('/expenses?per_page=50');
  });

  it('clears to the plain address with the default size', async () => {
    await openList('/expenses?status=pending');
    expect(hrefOf('Clear filters')).toBe('/expenses');
  });

  it('offers archived accounts and the expense categories only', async () => {
    const own = { id: 12, name: 'Bills', type: 'expense', origin: 'custom' };
    await openList('/expenses', { ...listReply([rent]), 'GET /api/categories': ok([...categories, own]) });

    expect(optionTexts('Account')).toEqual(['All accounts', ...accounts.map(({ name, status }) => (status === 'archived' ? `${name} (archived)` : name))]);
    expect(optionTexts('Category')).toEqual(['All categories', 'Bills', 'Groceries']);
    expect(optionTexts('Status')).toEqual(['All statuses', 'Pending', 'Paid']);
  });

  it('keeps the form and shows the error on the refused filter', async () => {
    const api = fakeApi({ ...baseReads, 'GET /api/expenses': invalid({ purchase_to: ['The end must not be before the start.'] }) });
    stubLocation('http://localhost/expenses?purchase_from=2026-12-02&purchase_to=2026-12-01');
    render(<EntriesPage options={entryOptions.expenses} mode="list" />);

    expect(await screen.findByText('The end must not be before the start.')).toBeTruthy();
    expect(screen.getByLabelText('Purchase date to').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Purchase date to').value).toBe('2026-12-01');
    expect(screen.getByLabelText('Purchase date from').value).toBe('2026-12-02');
    expect(screen.getByText(/Check the highlighted filters/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Expense history' })).toBeNull();
    expect(api.sent('GET /api/expenses')).toHaveLength(1);
  });

  it.each([
    ['no expense at all', '/expenses', 1, 'No expenses have been recorded yet.'],
    ['nothing matches', '/expenses?status=paid', 1, 'No expenses match these filters.'],
    ['a page past the end', '/expenses?page=4', 4, 'There are no entries on this page.'],
  ])('explains an empty list: %s', async (_case, address, page, message) => {
    await openList(address, listReply([], { page }));

    expect(screen.getByText(message, { exact: false })).toBeTruthy();
  });

  it.each([
    ['signed out', { status: 401 }, /Sign in to see expenses/],
    ['unverified', { status: 403 }, /A verified email is required/],
    ['rate limited', { status: 429, headers: { 'Retry-After': '30' } }, /Wait 30 seconds/],
    ['failing', { status: 500 }, /server is unavailable/],
    ['from another session', ok({ items: [rent], page: 1, has_more: false }, 'session-2'), /session/i],
  ])('replaces the list when the read is %s', async (_case, reply, message) => {
    fakeApi({ ...baseReads, 'GET /api/expenses': reply });
    stubLocation('http://localhost/expenses');
    render(<EntriesPage options={entryOptions.expenses} mode="list" />);

    expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('form', { name: 'Filters' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Rent' })).toBeNull();
  });
});

describe('income list', () => {
  it('keeps asking for a page alone, without filters or page size', async () => {
    const api = await openList('/income?per_page=50&status=paid&page=2',
      { ...baseReads, 'GET /api/income': listOf([receivedIncome], { page: 2, has_more: true }) }, entryOptions.income);

    expect(api.sent('GET /api/income')[0].search).toBe('?page=2');
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByLabelText('Items per page')).toBeNull();
    expect(hrefOf('Next page')).toBe('?page=3');
  });
});
