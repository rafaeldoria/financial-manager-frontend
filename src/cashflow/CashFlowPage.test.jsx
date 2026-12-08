import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, ok } from '../test/fakeApi.js';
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
  stubLocation(url);
  render(<CashFlowPage />);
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
