import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, negativeBalance, ok } from '../test/fakeApi.js';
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
