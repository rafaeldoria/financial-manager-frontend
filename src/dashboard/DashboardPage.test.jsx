import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi, ok } from '../test/fakeApi.js';
import { baseReads } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import DashboardPage from './DashboardPage.jsx';

const summary = { month: '2026-12', current_balance: '120.00', projected_balance: '115.00', income: '30.00', expense: '10.00', result: '20.00' };
const comparison = {
  from: '2026-07', to: '2026-12',
  months: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].map((month) => ({ month, income: '0.00', expense: '0.00', result: '0.00' })),
};
const breakdown = { month: '2026-12', total: '10.00', categories: [{ category_id: 11, name: 'Groceries', total: '10.00', share: 100 }] };
const prepared = (complete) => ({ status: 200, body: { data: { complete } } });

const routes = (extra = {}) => ({
  ...baseReads,
  'POST /api/cash-flow/prepare': prepared(true),
  'GET /api/dashboard/summary': ok(summary),
  'GET /api/dashboard/comparison': ok(comparison),
  'GET /api/dashboard/categories': ok(breakdown),
  ...extra,
});

describe('the dashboard', () => {
  it('prepares the current business month completely before reading any figure', async () => {
    // 02:00 UTC on 1 December is 23:00 on 30 November in São Paulo, so the business month is still November.
    vi.useFakeTimers({ now: new Date('2026-12-01T02:00:00Z'), toFake: ['Date'] });
    const api = fakeApi(routes({ 'POST /api/cash-flow/prepare': [prepared(false), prepared(true)] }));
    stubLocation('http://localhost/dashboard');
    render(<DashboardPage />);

    expect(await screen.findByText(/Balances and result/)).toBeTruthy();
    const order = api.calls.map((call) => call.key);
    expect(api.sent('POST /api/cash-flow/prepare').map((call) => call.body.month)).toEqual(['2026-11', '2026-11']);
    expect(order.indexOf('GET /api/dashboard/summary')).toBeGreaterThan(order.lastIndexOf('POST /api/cash-flow/prepare'));
  });

  it('shows the figures as BRL with the monthly result named', async () => {
    fakeApi(routes());
    stubLocation('http://localhost/dashboard');
    render(<DashboardPage />);

    expect(await screen.findByText('Surplus', { exact: false })).toBeTruthy();
    expect(screen.getByText('Projected balance').parentElement.textContent).toMatch(/R\$\s*115,00/);
  });

  it('shows an error and no figures when the projection stays unprepared', async () => {
    fakeApi(routes({ 'GET /api/dashboard/summary': { status: 422, body: { code: 'projection_not_prepared' } } }));
    stubLocation('http://localhost/dashboard');
    render(<DashboardPage />);

    expect(await screen.findByText(/changed while loading/i)).toBeTruthy();
    expect(screen.queryByText('Current balance')).toBeNull();
  });

  it('does not read the dashboard when preparing was refused', async () => {
    const api = fakeApi(routes({ 'POST /api/cash-flow/prepare': { status: 429, headers: { 'Retry-After': '10' } } }));
    stubLocation('http://localhost/dashboard');
    render(<DashboardPage />);

    expect(await screen.findByText('Too many requests. Wait 10 seconds and try again.')).toBeTruthy();
    expect(api.sent('GET /api/dashboard/summary')).toHaveLength(0);
  });
});
