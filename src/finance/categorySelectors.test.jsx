import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import CashFlowPage from '../cashflow/CashFlowPage.jsx';
import EntriesPage from '../entries/EntriesPage.jsx';
import { entryOptions } from '../entries/entryOptions.js';
import InstallmentsPage from '../installments/InstallmentsPage.jsx';
import SchedulesPage from '../schedules/SchedulesPage.jsx';
import { fakeApi, ok } from '../test/fakeApi.js';
import { baseReads } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';

// Newest first, as the API lists them. The names sort right only when case and accents are ignored.
const categories = [
  { id: 27, name: 'Zoo', type: 'expense', origin: 'custom' },
  { id: 26, name: 'água', type: 'expense', origin: 'custom' },
  { id: 25, name: 'bônus', type: 'income', origin: 'custom' },
  { id: 24, name: 'Other expenses', type: 'expense', origin: 'custom' },
  { id: 23, name: 'Éclair', type: 'expense', origin: 'custom' },
  { id: 17, name: 'Other expenses', type: 'expense', origin: 'predefined' },
  { id: 13, name: 'Other income', type: 'income', origin: 'predefined' },
  { id: 12, name: 'bakery', type: 'expense', origin: 'custom' },
  { id: 10, name: 'Salary', type: 'income', origin: 'predefined' },
];

// The predefined "Other expenses" (17) is last; the custom one (24) sorts by its name.
const expenseIds = ['26', '12', '23', '24', '27', '17'];
const incomeIds = ['25', '13', '10'];
const everyId = ['26', '12', '25', '23', '24', '13', '10', '27', '17'];

const entry = { id: 4, description: 'Lunch', amount: '30.00', account_id: 1, category_id: 24, expected_date: '2026-12-01', actual_date: null, status: 'pending' };
const series = { ...entry, id: 8, type: 'expense', frequency: 'monthly', start_date: '2026-01-05', end_date: null, cancelled: false };
const plan = { id: 5, description: 'Phone', total_amount: '100.00', installment_count: 3, first_date: '2026-12-20', account_id: 1, category_id: 24 };

function open(url, page, routes = {}) {
  fakeApi({ ...baseReads, 'GET /api/categories': ok(categories), ...routes });
  stubLocation(`http://localhost${url}`);
  render(page);
}

const options = () => within(screen.getByLabelText('Category')).getAllByRole('option').map((option) => option.value).filter(Boolean);
const selected = () => screen.getByLabelText('Category').value;
const ready = (button) => screen.findByRole('button', { name: button });

describe('category selectors', () => {
  it('lists the expense categories in order on a new expense', async () => {
    open('/expenses/new', <EntriesPage options={entryOptions.expenses} mode="new" />);
    await ready('Record expense');

    expect(options()).toEqual(expenseIds);
  });

  it('lists the income categories in order on a new income, with "Other income" by its name', async () => {
    open('/income/new', <EntriesPage options={entryOptions.income} mode="new" />);
    await ready('Record income');

    expect(options()).toEqual(incomeIds);
  });

  it('orders the recurrence categories of each entry type', async () => {
    open('/recurrences/new', <SchedulesPage mode="new" />);
    await ready('Create series');
    expect(options()).toEqual(incomeIds);

    await userEvent.setup().selectOptions(screen.getByLabelText('Entry type'), 'expense');

    expect(options()).toEqual(expenseIds);
  });

  it('lists the expense categories in order on a new installment purchase', async () => {
    open('/installments/new', <InstallmentsPage mode="new" />);
    await ready('Create purchase');

    expect(options()).toEqual(expenseIds);
  });

  it('orders the mixed Cash Flow filter and keeps the chosen category', async () => {
    open('/cash-flow?month=2026-12&category_id=24', <CashFlowPage />, {
      'GET /api/cash-flow/summary': ok({ month: '2026-12' }),
      'GET /api/cash-flow/movements': ok({ items: [], page: 1, has_more: false, subtotals: { income: '0.00', expense: '0.00' } }),
      'POST /api/cash-flow/prepare': { status: 200, body: { data: { complete: true } } },
    });
    await ready('Apply filters');

    expect(options()).toEqual(everyId);
    expect(selected()).toBe('24');
  });

  it('keeps the saved category selected when editing an expense', async () => {
    open('/expenses/4/edit', <EntriesPage options={entryOptions.expenses} entryId="4" mode="edit" />, { 'GET /api/expenses/4': ok(entry) });
    await ready('Save changes');

    expect(options()).toEqual(expenseIds);
    expect(selected()).toBe('24');
  });

  it('keeps the saved category selected when editing a series', async () => {
    open('/recurrences/8/edit', <SchedulesPage id="8" mode="edit" />, { 'GET /api/recurrences/8': ok(series) });
    await ready('Preview changes');

    expect(options()).toEqual(expenseIds);
    expect(selected()).toBe('24');
  });

  it('keeps the saved category selected when changing installments', async () => {
    open('/installments/5', <InstallmentsPage id="5" mode="detail" />, { 'GET /api/installments/5': ok(plan) });
    await ready('Preview changes');

    expect(options()).toEqual(expenseIds);
    expect(selected()).toBe('24');
  });
});
