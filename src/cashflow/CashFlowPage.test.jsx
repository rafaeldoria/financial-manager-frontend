import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi, invalid, negativeBalance, ok } from '../test/fakeApi.js';
import { baseReads } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import CashFlowPage from './CashFlowPage.jsx';

const summary = {
  month: '2026-12', opening_balance: '100.00', accounts_created_opening_balance: '0.00', completed_income: '30.00', completed_expense: '10.00',
  pending_income: '0.00', pending_expense: '5.00', overdue_income: '0.00', overdue_expense: '0.00', current_balance: '120.00', projected_balance: '115.00',
};
const movements = { items: [], page: 1, has_more: false, subtotals: { income: '30.00', expense: '10.00' } };
const prepared = (complete) => ({ status: 200, body: { data: { complete } } });
const notPrepared = { status: 422, body: { code: 'projection_not_prepared', message: 'Prepare first.' } };

function routes(extra = {}) {
  return {
    ...baseReads,
    'GET /api/cash-flow/summary': ok(summary),
    'GET /api/cash-flow/movements': ok(movements),
    'POST /api/cash-flow/prepare': prepared(true),
    ...extra,
  };
}

const open = (url = 'http://localhost/cash-flow?month=2026-12') => {
  const location = stubLocation(url);
  render(<CashFlowPage />);
  return location;
};

describe('the cash flow projection', () => {
  // Backend README: prepare in batches of up to 1,000 dates and repeat until data.complete is true;
  // reads are refused with 422 projection_not_prepared before that.
  it('prepares every batch before it reads any figure', async () => {
    const api = fakeApi(routes({ 'POST /api/cash-flow/prepare': [prepared(false), prepared(false), prepared(true)] }));
    open();

    expect(await screen.findByText('Projected balance at end of December 2026')).toBeTruthy();
    const order = api.calls.map((call) => call.key);
    const lastPrepare = order.lastIndexOf('POST /api/cash-flow/prepare');
    expect(order.filter((key) => key === 'POST /api/cash-flow/prepare')).toHaveLength(3);
    expect(order.indexOf('GET /api/cash-flow/summary')).toBeGreaterThan(lastPrepare);
    expect(order.indexOf('GET /api/cash-flow/movements')).toBeGreaterThan(lastPrepare);
  });

  it('prepares the month being viewed', async () => {
    const api = fakeApi(routes());
    open('http://localhost/cash-flow?month=2027-03');

    await screen.findByRole('heading', { name: /Cash flow/ });
    await waitFor(() => expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(1));
    expect(api.sent('POST /api/cash-flow/prepare')[0].body).toEqual({ month: '2027-03' });
  });

  it('shows no figures and explains why when the preparation never completes', async () => {
    fakeApi(routes({ 'POST /api/cash-flow/prepare': prepared(false) }));
    open();

    expect(await screen.findByText(/could not prepare your recurring entries in time/i)).toBeTruthy();
    expect(screen.queryByText('Starting balance')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('prepares again when the projection was refused as not prepared, then shows the figures', async () => {
    const api = fakeApi(routes({ 'GET /api/cash-flow/summary': [notPrepared, ok(summary)] }));
    open();

    expect(await screen.findByText('Starting balance')).toBeTruthy();
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(2);
  });

  it('never shows a partial projection when the refusal persists', async () => {
    fakeApi(routes({ 'GET /api/cash-flow/summary': notPrepared }));
    open();

    expect(await screen.findByText(/changed while loading/i)).toBeTruthy();
    expect(screen.queryByText('Starting balance')).toBeNull();
  });

  it('tells how long to wait when preparing is rate limited, and retries on request', async () => {
    const user = userEvent.setup();
    const api = fakeApi(routes({ 'POST /api/cash-flow/prepare': [{ status: 429, headers: { 'Retry-After': '25' } }, prepared(true)] }));
    open();

    expect(await screen.findByText('Too many requests. Wait 25 seconds and try again.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Starting balance')).toBeTruthy();
    expect(api.sent('POST /api/cash-flow/prepare')).toHaveLength(2);
  });

  it('shows the summary figures and the movements of the month', async () => {
    fakeApi(routes({
      'GET /api/cash-flow/movements': ok({
        ...movements,
        items: [{ kind: 'expense', id: 1, description: 'Rent', category_name: 'Home', account: { name: 'Checking' }, amount: '5.00', status: 'pending', due: 'future', date: '2026-12-20', expected_date: '2026-12-20' }],
      }),
    }));
    open();

    expect(await screen.findByText('Rent')).toBeTruthy();
    expect(screen.getByText(/-R\$\s*5,00/)).toBeTruthy();
    expect(screen.getByText(/20\/12\/2026 · Upcoming/)).toBeTruthy();
    expect(screen.getByText('Current balance').parentElement.textContent).toMatch(/R\$\s*120,00/);
  });

  it('asks the user to sign in when the session ended', async () => {
    fakeApi({ 'GET /api/accounts': { status: 401 }, 'GET /api/categories': { status: 401 } });
    open();

    expect(await screen.findByText('Sign in to see cash flow.')).toBeTruthy();
  });

  it('reads nothing from a different session than the one that prepared', async () => {
    fakeApi(routes({ 'GET /api/cash-flow/summary': ok(summary, 'other user') }));
    open();

    expect(await screen.findByText('Reload this page to confirm your current session.')).toBeTruthy();
    expect(screen.queryByText('Starting balance')).toBeNull();
  });
});

describe('credit card purchases', () => {
  const card = { kind: 'expense', id: 1, description: 'TV', category_name: 'Home', account: { name: 'Checking' }, amount: '50.00', status: 'pending', due: 'future', date: '2026-12-20', expected_date: '2026-12-20', is_credit_card: true };
  const group = (date, ids, total) => ({ expected_date: date, count: ids.length, total, expense_ids: ids });
  const bulk = (groups) => ok({ today: '2026-12-08', groups });
  const url = 'http://localhost/cash-flow?month=2026-12&account_id=1&credit_card=1';
  const cardRoutes = (groups, extra = {}) => routes({
    'GET /api/cash-flow/movements': ok({ ...movements, items: [card] }),
    'GET /api/cash-flow/bulk-payment': bulk(groups),
    ...extra,
  });

  it('labels card purchases with text and passes the switch to the API', async () => {
    const api = fakeApi(cardRoutes([]));
    open(url);

    expect(await screen.findByText(/Credit card$/)).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Credit card only' }).checked).toBe(true);
    expect(api.sent('GET /api/cash-flow/movements')[0].search).toContain('credit_card=1');
    expect(api.sent('GET /api/cash-flow/summary')[0].search).not.toContain('credit_card');
  });

  it('keeps the switch off and reads no bulk preview by default', async () => {
    const api = fakeApi(routes());
    open();

    await screen.findByText('Projected balance at end of December 2026');
    expect(screen.getByRole('switch', { name: 'Credit card only' }).checked).toBe(false);
    expect(api.sent('GET /api/cash-flow/bulk-payment')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Mark all as paid' })).toBeNull();
  });

  it.each([
    ['no account', 'http://localhost/cash-flow?month=2026-12&credit_card=1'],
    ['an income-only type', `${url}&type=income`],
  ])('hides the bulk button with %s', async (_, address) => {
    const api = fakeApi(cardRoutes([group('2026-12-20', [1], '50.00')]));
    open(address);

    await screen.findByText('Projected balance at end of December 2026');
    expect(api.sent('GET /api/cash-flow/bulk-payment')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Mark all as paid' })).toBeNull();
  });

  it('still shows the page when the bulk preview fails', async () => {
    fakeApi(cardRoutes([], { 'GET /api/cash-flow/bulk-payment': { status: 500, body: {} } }));
    open(url);

    expect(await screen.findByText('TV')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark all as paid' })).toBeNull();
  });

  it.each([
    ['401', { status: 401, body: {} }, /Sign in to see cash flow/],
    ['403', { status: 403, body: { code: 'email_unverified' } }, /verified email/],
    ['419', { status: 419, body: {} }, /Reload this page to confirm your current session/],
    ['429', { status: 429, body: {}, headers: { 'Retry-After': '30' } }, /30 seconds/],
  ])('shows the access state when the bulk preview answers %s', async (_, reply, message) => {
    fakeApi(cardRoutes([], { 'GET /api/cash-flow/bulk-payment': reply }));
    open(url);

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark all as paid' })).toBeNull();
  });

  it('shows the bulk button for the expense type', async () => {
    fakeApi(cardRoutes([group('2026-12-20', [1], '50.00')]));
    open(`${url}&type=expense`);

    expect(await screen.findByRole('button', { name: 'Mark all as paid' })).toBeTruthy();
  });

  it('toggles the switch with Space and includes credit_card=1 in the form data', async () => {
    fakeApi(routes());
    open();
    const user = userEvent.setup();

    const toggle = await screen.findByRole('switch', { name: 'Credit card only' });
    toggle.focus();
    await user.keyboard(' ');
    expect(toggle.checked).toBe(true);
    expect(new FormData(toggle.form).get('credit_card')).toBe('1');
  });

  it('hides the bulk button when nothing is eligible', async () => {
    fakeApi(cardRoutes([]));
    open(url);

    await screen.findByText('TV');
    expect(screen.queryByRole('button', { name: 'Mark all as paid' })).toBeNull();
  });

  it('confirms the full set and sends exactly the confirmed ids, count, total and one submission id', async () => {
    const api = fakeApi(cardRoutes([group('2026-12-20', [1, 2], '80.00')], { 'POST /api/cash-flow/bulk-payment': ok({}) }));
    const location = open(url);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Mark all as paid' }));
    const dialog = screen.getByRole('dialog', { name: 'Mark all as paid' });
    expect(dialog.textContent).toMatch(/Checking/);
    expect(dialog.textContent).toMatch(/R\$\s*80,00/);
    expect(within(dialog).getByLabelText('Payment date').value).toBe('2026-12-08');
    await user.dblClick(within(dialog).getByRole('button', { name: 'Mark as paid' }));

    await waitFor(() => expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(1));
    const [{ body }] = api.sent('POST /api/cash-flow/bulk-payment');
    expect(body).toMatchObject({ account_id: 1, month: '2026-12', expected_date: '2026-12-20', actual_date: '2026-12-08', expense_ids: [1, 2], count: 2, total: '80.00' });
    expect(body.submission_id).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith(url));
  });

  it('makes the user choose a date when expected dates differ', async () => {
    const api = fakeApi(cardRoutes([group('2026-12-10', [1], '10.00'), group('2026-12-20', [2, 3], '70.00')], { 'POST /api/cash-flow/bulk-payment': ok({}) }));
    open(url);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Mark all as paid' }));
    const dialog = screen.getByRole('dialog', { name: 'Mark all as paid' });
    await user.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    expect(within(dialog).getByText('Select an expected date.')).toBeTruthy();
    expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(0);

    await user.selectOptions(within(dialog).getByLabelText('Expected date'), '2026-12-20');
    await user.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    await waitFor(() => expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(1));
    expect(api.sent('POST /api/cash-flow/bulk-payment')[0].body).toMatchObject({ expected_date: '2026-12-20', expense_ids: [2, 3], total: '70.00' });
  });

  it('asks to confirm a negative balance, then resends with the same submission id and the exact balance', async () => {
    const api = fakeApi(cardRoutes([group('2026-12-20', [1], '50.00')], { 'POST /api/cash-flow/bulk-payment': [negativeBalance({ 1: '-20.00' }), ok({})] }));
    open(url);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Mark all as paid' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Mark all as paid' })).getByRole('button', { name: 'Mark as paid' }));
    const warning = await screen.findByRole('dialog', { name: 'Confirm negative balance' });
    expect(warning.textContent).toMatch(/-R\$\s*20,00/);
    await user.click(within(warning).getByRole('button', { name: 'Confirm and pay' }));

    await waitFor(() => expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(2));
    const [first, second] = api.sent('POST /api/cash-flow/bulk-payment');
    expect(second.body).toEqual({ ...first.body, confirmed_balances: { 1: '-20.00' } });
  });

  it('declining the negative balance sends nothing more', async () => {
    const api = fakeApi(cardRoutes([group('2026-12-20', [1], '50.00')], { 'POST /api/cash-flow/bulk-payment': negativeBalance({ 1: '-20.00' }) }));
    open(url);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Mark all as paid' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Mark all as paid' })).getByRole('button', { name: 'Mark as paid' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Confirm negative balance' })).getByRole('button', { name: 'Cancel' }));

    expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(1);
  });

  it('asks to review again when the set changed, and does not resend it', async () => {
    const api = fakeApi(cardRoutes([group('2026-12-20', [1], '50.00')], {
      'POST /api/cash-flow/bulk-payment': { status: 422, body: { message: 'x', errors: { expense_ids: ['The pending expenses changed. Review them and confirm again.'] } } },
    }));
    open(url);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Mark all as paid' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Mark all as paid' })).getByRole('button', { name: 'Mark as paid' }));

    expect(await screen.findByText('The pending expenses changed. Review them and confirm again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Review again' })).toBeTruthy();
    expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(1);
  });

  describe('when the payment request fails', () => {
    async function pay(reply) {
      const api = fakeApi(cardRoutes([group('2026-12-20', [1], '50.00')], { 'POST /api/cash-flow/bulk-payment': reply }));
      const location = open(url);
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Mark all as paid' }));
      await user.click(within(screen.getByRole('dialog', { name: 'Mark all as paid' })).getByRole('button', { name: 'Mark as paid' }));
      return { api, location };
    }

    it.each([
      ['401', { status: 401, body: {} }, /Sign in to see cash flow/],
      ['403', { status: 403, body: { code: 'email_unverified' } }, /verified email/],
      ['419', { status: 419, body: {} }, /Reload this page to confirm your current session/],
    ])('replaces the page with the access state on %s', async (_, reply, message) => {
      const { api, location } = await pay(reply);

      expect(await screen.findByText(message)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Mark all as paid' })).toBeNull();
      expect(location.assign).not.toHaveBeenCalled();
      expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(1);
    });

    it.each([
      ['429', { status: 429, body: {}, headers: { 'Retry-After': '30' } }, /30 seconds/],
      ['500', { status: 500, body: {} }, /We could not confirm that your change was saved/],
      ['a network failure', new TypeError('Failed to fetch'), /We could not confirm that your change was saved/],
    ])('keeps the dialog open with an error on %s and never reports a payment', async (_, reply, message) => {
      const { api, location } = await pay(reply);
      const dialog = screen.getByRole('dialog', { name: 'Mark all as paid' });

      expect(await within(dialog).findByText(message)).toBeTruthy();
      expect(location.assign).not.toHaveBeenCalled();
      expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(1);
    });
  });
});

// CASHFLOW-006: purchase date filter, page size, and edit links.
describe('purchase date filter, page size, and edit links', () => {
  const rows = [
    { kind: 'expense', id: 21, description: 'TV', category_name: 'Home', account: { name: 'Checking' }, amount: '50.00', status: 'pending', due: 'future', date: '2026-12-20', expected_date: '2026-12-20', is_credit_card: true, purchase_date: '2026-11-15' },
    { kind: 'income', id: 22, description: 'Bonus', category_name: 'Salary', account: { name: 'Checking' }, amount: '30.00', status: 'received', date: '2026-12-02', expected_date: '2026-12-02', actual_date: '2026-12-02', purchase_date: null },
    { kind: 'transfer', id: 23, amount: '5.00', status: 'completed', direction: null, date: '2026-12-03', source_account: { name: 'Checking' }, destination_account: { name: 'Savings' } },
  ];
  const listed = (extra) => ok({ ...movements, items: rows, ...extra });
  const range = 'purchase_from=2026-11-01&purchase_to=2026-11-30';
  const sentQuery = (api, key) => Object.fromEntries(new URLSearchParams(api.sent(key)[0].search));
  const hrefOf = (name) => screen.getByRole('link', { name }).getAttribute('href');
  const submitted = () => Object.fromEntries(new FormData(screen.getByRole('form', { name: 'Filters' })));
  const loaded = () => screen.findByRole('heading', { name: 'Movements' });

  it('asks for 25 movements without a purchase range', async () => {
    const api = fakeApi(routes());
    open();
    await loaded();

    expect(sentQuery(api, 'GET /api/cash-flow/movements')).toEqual({ month: '2026-12', per_page: '25', page: '1' });
    expect(screen.getByLabelText('Items per page').value).toBe('25');
    expect(screen.queryByText(/hidden while a purchase date filter/)).toBeNull();
  });

  it('sends the range and page size to the list, never to the summary', async () => {
    const api = fakeApi(routes());
    open(`http://localhost/cash-flow?month=2026-12&account_id=1&${range}&per_page=50&page=2`);
    await loaded();

    expect(sentQuery(api, 'GET /api/cash-flow/movements')).toEqual({ month: '2026-12', account_id: '1', purchase_from: '2026-11-01', purchase_to: '2026-11-30', per_page: '50', page: '2' });
    expect(sentQuery(api, 'GET /api/cash-flow/summary')).toEqual({ month: '2026-12', account_id: '1' });
    // Submitting the form again carries the filters and no page, so a change starts on the first page.
    expect(submitted()).toMatchObject({ month: '2026-12', purchase_from: '2026-11-01', purchase_to: '2026-11-30', per_page: '50' });
    expect(submitted()).not.toHaveProperty('page');
    expect(screen.getByText('Income and transfers are hidden while a purchase date filter is active.')).toBeTruthy();
  });

  it('ignores unreadable dates and page sizes', async () => {
    const api = fakeApi(routes());
    open('http://localhost/cash-flow?month=2026-12&purchase_from=15/11/2026&purchase_to=&per_page=20');
    await loaded();

    expect(sentQuery(api, 'GET /api/cash-flow/movements')).toEqual({ month: '2026-12', per_page: '25', page: '1' });
  });

  it('keeps the filters and the page size in month navigation and pagination', async () => {
    fakeApi(routes({ 'GET /api/cash-flow/movements': listed({ page: 2, has_more: true }) }));
    open(`http://localhost/cash-flow?month=2026-12&${range}&per_page=10&page=2`);
    await loaded();

    const kept = `${range}&per_page=10`;
    expect(hrefOf('Previous month')).toBe(`?month=2026-11&${kept}`);
    expect(hrefOf('Next month')).toBe(`?month=2027-01&${kept}`);
    expect(hrefOf('Current month')).toBe(`/cash-flow?${kept}`);
    expect(hrefOf('Previous page')).toBe(`?month=2026-12&${kept}&page=1`);
    expect(hrefOf('Next page')).toBe(`?month=2026-12&${kept}&page=3`);
    expect(hrefOf('Clear filters')).toBe('/cash-flow?month=2026-12&per_page=10');
  });

  it('keeps the plain addresses with no filter and the default size', async () => {
    fakeApi(routes());
    open();
    await loaded();

    expect(hrefOf('Current month')).toBe('/cash-flow');
    expect(screen.getAllByRole('link', { name: 'Clear filters' }).map((item) => item.getAttribute('href')))
      .toEqual(['/cash-flow?month=2026-12', '/cash-flow?month=2026-12']);
  });

  it('shows the purchase date and links every row to the edit page of its record', async () => {
    fakeApi(routes({ 'GET /api/cash-flow/movements': listed() }));
    open();
    await loaded();

    expect(hrefOf('TV')).toBe('/expenses/21/edit');
    expect(hrefOf('Bonus')).toBe('/income/22/edit');
    expect(hrefOf('Transfer: Checking to Savings')).toBe('/transfers/23/edit');
    const [expense, income] = screen.getAllByRole('listitem').filter((item) => within(item).queryByRole('link', { name: /^(TV|Bonus)$/ }));
    expect(expense.textContent).toContain('Purchased 15/11/2026');
    expect(income.textContent).not.toContain('Purchased');

    const user = userEvent.setup();
    const row = screen.getByRole('link', { name: 'TV' });
    for (let step = 0; step < 40 && document.activeElement !== row; step += 1) await user.tab();
    expect(document.activeElement).toBe(row);
  });

  it('keeps the form and the balances, and hides the list, when the range is refused', async () => {
    const api = fakeApi(routes({ 'GET /api/cash-flow/movements': invalid({ purchase_to: ['The end must not be before the start.'] }) }));
    open('http://localhost/cash-flow?month=2026-12&account_id=1&credit_card=1&purchase_from=2026-11-30&purchase_to=2026-11-01');

    expect(await screen.findByText('The end must not be before the start.')).toBeTruthy();
    expect(screen.getByLabelText('Purchase date to').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Purchase date to').value).toBe('2026-11-01');
    expect(screen.getByLabelText('Purchase date from').value).toBe('2026-11-30');
    expect(screen.getByText('Starting balance')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Movements' })).toBeNull();
    expect(api.sent('GET /api/cash-flow/bulk-payment')).toHaveLength(0);
  });

  it.each([
    ['signed out', { status: 401 }, /Sign in to see cash flow/],
    ['unverified', { status: 403 }, /verified email/],
    ['rate limited', { status: 429, headers: { 'Retry-After': '30' } }, /30 seconds/],
    ['failing', { status: 500 }, /server is unavailable/],
    ['from another session', ok(movements, 'session-2'), /Reload this page/],
  ])('replaces the page when the list read is %s', async (_, reply, message) => {
    fakeApi(routes({ 'GET /api/cash-flow/movements': reply }));
    open();

    expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Starting balance')).toBeNull();
  });

  it('replaces the page when the list read cannot reach the server after its retries', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const api = fakeApi(routes({ 'GET /api/cash-flow/movements': new TypeError('Failed to fetch') }));
    open();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    vi.useRealTimers();

    expect(await screen.findByText(/could not reach the server/i)).toBeTruthy();
    expect(screen.queryByText('Starting balance')).toBeNull();
    expect(api.sent('GET /api/cash-flow/movements')).toHaveLength(3);
  });

  it.each([
    ['a purchase range', `&${range}`, { purchase_from: '2026-11-01', purchase_to: '2026-11-30' }],
    ['only a start', '&purchase_from=2026-11-01', { purchase_from: '2026-11-01' }],
    ['the word "all" as a search', '&search=all', { search: 'all' }],
    ['no filter beyond the card ones', '', {}],
  ])('previews and pays the set that is listed, with %s', async (_, extra, expected) => {
    const api = fakeApi(routes({
      'GET /api/cash-flow/movements': listed(),
      'GET /api/cash-flow/bulk-payment': ok({ today: '2026-12-08', groups: [{ expected_date: '2026-12-20', count: 1, total: '50.00', expense_ids: [21] }] }),
      'POST /api/cash-flow/bulk-payment': ok({}),
    }));
    open(`http://localhost/cash-flow?month=2026-12&account_id=1&credit_card=1${extra}`);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Mark all as paid' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Mark all as paid' })).getByRole('button', { name: 'Mark as paid' }));
    await waitFor(() => expect(api.sent('POST /api/cash-flow/bulk-payment')).toHaveLength(1));

    const narrowing = ({ purchase_from, purchase_to, search }) => JSON.parse(JSON.stringify({ purchase_from, purchase_to, search }));
    expect(narrowing(sentQuery(api, 'GET /api/cash-flow/movements'))).toEqual(expected);
    expect(narrowing(sentQuery(api, 'GET /api/cash-flow/bulk-payment'))).toEqual(expected);
    expect(narrowing(api.sent('POST /api/cash-flow/bulk-payment')[0].body)).toEqual(expected);
  });
});
