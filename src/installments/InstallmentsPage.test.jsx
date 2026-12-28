import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { created, fakeApi, invalid, ok } from '../test/fakeApi.js';
import { baseReads } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import InstallmentsPage from './InstallmentsPage.jsx';

const plan = { id: 5, description: 'Phone', total_amount: '100.00', installment_count: 3, first_date: '2026-12-20', account_id: 1, category_id: 11 };

async function openNew(routes) {
  const api = fakeApi({ ...baseReads, ...routes });
  const location = stubLocation('http://localhost/installments/new');
  render(<InstallmentsPage mode="new" />);
  const user = userEvent.setup();
  await screen.findByRole('button', { name: 'Create purchase' });
  await user.type(screen.getByLabelText('Description'), 'Phone');
  await user.type(screen.getByLabelText('Total amount (BRL)'), '100');
  await user.type(screen.getByLabelText('Number of installments'), '3');
  await user.type(screen.getByLabelText('First installment date'), '2026-12-20');
  await user.selectOptions(screen.getByLabelText('Account'), '1');
  await user.selectOptions(screen.getByLabelText('Category'), '11');
  return { api, location, user };
}

describe('creating an installment purchase', () => {
  it('sends exact values with a submission id and opens the plan', async () => {
    const { api, location, user } = await openNew({ 'POST /api/installments': created(plan) });
    await user.click(screen.getByRole('button', { name: 'Create purchase' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/installments/5'));
    const [{ body }] = api.sent('POST /api/installments');
    expect(body).toMatchObject({ description: 'Phone', total_amount: '100.00', installment_count: 3, first_date: '2026-12-20', account_id: 1, category_id: 11 });
    expect(body.submission_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('sends the card flag and purchase date for a card purchase', async () => {
    const { api, location, user } = await openNew({ 'POST /api/installments': created(plan) });
    await user.click(screen.getByRole('checkbox', { name: /Credit card purchase/ }));
    await user.type(screen.getByLabelText('Purchase date'), '2026-12-01');
    await user.click(screen.getByRole('button', { name: 'Create purchase' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalled());
    expect(api.sent('POST /api/installments')[0].body).toMatchObject({ is_credit_card: true, purchase_date: '2026-12-01' });
  });

  it('sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = await openNew({ 'POST /api/installments': () => gate.then(() => created(plan)) });

    await user.dblClick(screen.getByRole('button', { name: 'Create purchase' }));
    release();

    await waitFor(() => expect(api.sent('POST /api/installments')).toHaveLength(1));
  });

  it('retries with the same submission id after the connection failed', async () => {
    const { api, user } = await openNew({ 'POST /api/installments': [new TypeError('Failed to fetch'), created(plan)] });

    await user.click(screen.getByRole('button', { name: 'Create purchase' }));
    await screen.findByText(/We could not confirm that your change was saved/);
    await user.click(screen.getByRole('button', { name: 'Create purchase' }));

    await waitFor(() => expect(api.sent('POST /api/installments')).toHaveLength(2));
    const [first, second] = api.sent('POST /api/installments');
    expect(second.body.submission_id).toBe(first.body.submission_id);
  });

  it('shows the field errors of the server and keeps what was typed', async () => {
    const { user } = await openNew({ 'POST /api/installments': invalid({ installment_count: ['The count is too high.'] }) });
    await user.click(screen.getByRole('button', { name: 'Create purchase' }));

    expect(await screen.findByText('The count is too high.')).toBeTruthy();
    expect(screen.getByLabelText('Description').value).toBe('Phone');
  });
});

describe('an installment purchase', () => {
  it('lists the installments due through a date with their exact amounts', async () => {
    const user = userEvent.setup();
    fakeApi({
      ...baseReads,
      'GET /api/installments/5': ok(plan),
      'GET /api/installments/5/items': ok({ items: [
        { id: 1, description: 'Phone 1/3', expected_date: '2026-12-20', amount: '33.33', due: 'future' },
        { id: 3, description: 'Phone 3/3', expected_date: '2027-02-20', amount: '33.34', due: 'future' },
      ], page: 1, has_more: false }),
    });
    stubLocation('http://localhost/installments/5');
    render(<InstallmentsPage id="5" mode="detail" />);

    await user.click(await screen.findByRole('button', { name: 'Load installments' }));

    expect(await screen.findByText('20/12/2026 · Phone 1/3')).toBeTruthy();
    expect(screen.getByText(/R\$\s*33,34/)).toBeTruthy();
  });
});

describe('listing installment purchases', () => {
  it('shows loading first, then each purchase with its total and count, and the next page link', async () => {
    fakeApi({ ...baseReads, 'GET /api/installments': ok({ items: [plan], page: 1, has_more: true }) });
    stubLocation('http://localhost/installments');
    render(<InstallmentsPage mode="list" />);

    expect(screen.getByRole('status').textContent).toMatch(/Loading/);
    expect((await screen.findByRole('link', { name: 'Phone' })).getAttribute('href')).toBe('/installments/5');
    expect(screen.getByText(/R\$\s*100,00 · 3x/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Next page' }).getAttribute('href')).toBe('?page=2');
  });

  it('says so when there are no purchases', async () => {
    fakeApi({ ...baseReads, 'GET /api/installments': ok({ items: [], page: 1, has_more: false }) });
    stubLocation('http://localhost/installments');
    render(<InstallmentsPage mode="list" />);
    expect(await screen.findByText('No installment purchases on this page.')).toBeTruthy();
  });
});
