import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { created, fakeApi, invalid, ok } from '../test/fakeApi.js';
import { baseReads } from '../test/fixtures.js';
import { stubLocation } from '../test/location.js';
import SchedulesPage from './SchedulesPage.jsx';

const series = {
  id: 8, type: 'expense', description: 'Rent', amount: '900.00', account_id: 1, category_id: 11, frequency: 'monthly',
  start_date: '2026-01-05', end_date: null, cancelled: false,
};

async function fillNewSeries(user) {
  await screen.findByRole('button', { name: 'Create series' });
  await user.selectOptions(screen.getByLabelText('Entry type'), 'expense');
  await user.type(screen.getByLabelText('Description'), 'Rent');
  await user.type(screen.getByLabelText('Amount (BRL)'), '900');
  await user.selectOptions(screen.getByLabelText('Account'), '1');
  await user.selectOptions(screen.getByLabelText('Category'), '11');
  await user.type(screen.getByLabelText('Start date'), '2026-01-05');
}

describe('creating a recurring series', () => {
  const open = (routes) => {
    const api = fakeApi({ ...baseReads, ...routes });
    const location = stubLocation('http://localhost/recurrences/new');
    render(<SchedulesPage mode="new" />);
    return { api, location, user: userEvent.setup() };
  };

  // Backend README: a series creation requires a UUID submission_id and answers 422 on start_date beyond 10 years back.
  it('sends the series with a submission id and opens it', async () => {
    const { api, location, user } = open({ 'POST /api/recurrences': created(series) });
    await fillNewSeries(user);
    await user.click(screen.getByRole('button', { name: 'Create series' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/recurrences/8'));
    const [{ body }] = api.sent('POST /api/recurrences');
    expect(body).toMatchObject({ type: 'expense', description: 'Rent', amount: '900.00', frequency: 'monthly', start_date: '2026-01-05', end_date: null });
    expect(body.submission_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('retries with the same submission id after the connection failed', async () => {
    const { api, location, user } = open({ 'POST /api/recurrences': [new TypeError('Failed to fetch'), created(series)] });
    await fillNewSeries(user);

    await user.click(screen.getByRole('button', { name: 'Create series' }));
    await screen.findByText(/We could not confirm that your change was saved/);
    await user.click(screen.getByRole('button', { name: 'Create series' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/recurrences/8'));
    const [first, second] = api.sent('POST /api/recurrences');
    expect(second.body.submission_id).toBe(first.body.submission_id);
  });

  it('shows the start date refusal beside the field', async () => {
    const { user } = open({ 'POST /api/recurrences': invalid({ start_date: ['The start date must be within the last 10 years.'] }) });
    await fillNewSeries(user);
    await user.click(screen.getByRole('button', { name: 'Create series' }));

    expect(await screen.findByText('The start date must be within the last 10 years.')).toBeTruthy();
    expect(screen.getByLabelText('Start date').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Description').value).toBe('Rent');
  });

  it('sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = open({ 'POST /api/recurrences': () => gate.then(() => created(series)) });
    await fillNewSeries(user);

    await user.dblClick(screen.getByRole('button', { name: 'Create series' }));
    release();

    await waitFor(() => expect(api.sent('POST /api/recurrences')).toHaveLength(1));
  });
});

describe('changing a recurring series', () => {
  const preview = { token: 'a'.repeat(64), effective_date: '2026-12-08', current_schedule: { frequency: 'monthly', start_date: '2026-01-05', end_date: null, next_unresolved_date: null }, affected: [] };

  async function openDetail(routes) {
    const api = fakeApi({ ...baseReads, 'GET /api/recurrences/8': ok(series), ...routes });
    const location = stubLocation('http://localhost/recurrences/8');
    render(<SchedulesPage id="8" mode="detail" />);
    await screen.findByRole('heading', { name: 'Rent' });
    return { api, location, user: userEvent.setup() };
  }

  it('previews a cancellation and confirms it with the token the server issued', async () => {
    const { api, location, user } = await openDetail({
      'POST /api/recurrences/8/preview': ok(preview),
      'PATCH /api/recurrences/8': { status: 200, body: { data: { ...series, cancelled: true } } },
    });

    await user.click(screen.getByRole('button', { name: 'Preview cancellation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirm cancellation' });
    expect(api.sent('PATCH /api/recurrences/8')).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/recurrences/8'));
    expect(api.sent('POST /api/recurrences/8/preview')[0].body).toEqual({ action: 'cancel' });
    expect(api.sent('PATCH /api/recurrences/8')[0].body).toEqual({ action: 'cancel', token: preview.token });
    expect(api.sent('PATCH /api/recurrences/8')[0].body).not.toHaveProperty('submission_id');
  });

  it('keeps the series when the user declines the preview', async () => {
    const { api, user } = await openDetail({ 'POST /api/recurrences/8/preview': ok(preview) });
    await user.click(screen.getByRole('button', { name: 'Preview cancellation' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Confirm cancellation' })).getByRole('button', { name: 'Keep current series' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.sent('PATCH /api/recurrences/8')).toHaveLength(0);
  });

  it('explains a stale preview instead of applying it', async () => {
    const { user } = await openDetail({
      'POST /api/recurrences/8/preview': ok(preview),
      'PATCH /api/recurrences/8': invalid({ token: ['The preview is out of date. Preview the change again.'] }),
    });
    await user.click(screen.getByRole('button', { name: 'Preview cancellation' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Confirm cancellation' })).getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByText(/The preview is out of date/)).toBeTruthy();
  });

  it('resolves occurrences in repeated requests until the server reports them complete', async () => {
    const entry = { id: 31, description: 'Rent', expected_date: '2026-12-05', account_id: 1, category_id: 11, amount: '900.00', due: 'overdue', status: 'pending' };
    const page = (complete) => ({ status: 200, body: { data: { items: [entry], page: 1, has_more: false, complete } } });
    const { api, user } = await openDetail({ 'POST /api/recurrences/8/occurrences': [page(false), page(true)] });

    await user.click(screen.getByRole('button', { name: 'Load occurrences' }));
    await user.click(await screen.findByRole('button', { name: 'Continue resolving occurrences' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Continue resolving occurrences' })).toBeNull());
    expect(api.sent('POST /api/recurrences/8/occurrences')).toHaveLength(2);
    expect(api.sent('POST /api/recurrences/8/occurrences')[0].body.through).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('listing recurring series', () => {
  it('shows loading first, then each series, and the next page link', async () => {
    const series = { id: 8, type: 'expense', description: 'Gym', amount: '50.00', account_id: 1, category_id: 11, frequency: 'monthly', start_date: '2026-01-05', end_date: null };
    fakeApi({ ...baseReads, 'GET /api/recurrences': ok({ items: [series], page: 1, has_more: true }) });
    stubLocation('http://localhost/recurrences');
    render(<SchedulesPage mode="list" />);

    expect(screen.getByRole('status').textContent).toMatch(/Loading/);
    expect((await screen.findByRole('link', { name: /Gym/ })).getAttribute('href')).toBe('/recurrences/8');
    expect(screen.getByRole('link', { name: 'Next page' }).getAttribute('href')).toBe('?page=2');
  });

  it('says so when there are no series', async () => {
    fakeApi({ ...baseReads, 'GET /api/recurrences': ok({ items: [], page: 1, has_more: false }) });
    stubLocation('http://localhost/recurrences');
    render(<SchedulesPage mode="list" />);
    expect(await screen.findByText('No recurring series on this page.')).toBeTruthy();
  });
});
