import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { created, fakeApi, invalid, ok } from '../test/fakeApi.js';
import { stubLocation } from '../test/location.js';
import CategoriesPage from './CategoriesPage.jsx';

const categories = [
  { id: 10, name: 'Salary', type: 'income', origin: 'predefined' },
  { id: 12, name: 'Pets', type: 'expense', origin: 'custom' },
];

async function open(routes = {}) {
  const api = fakeApi({ 'GET /api/categories': ok(categories), ...routes });
  stubLocation('http://localhost/categories');
  render(<CategoriesPage />);
  await screen.findByRole('heading', { name: 'Category list' });
  return { api, user: userEvent.setup() };
}

describe('categories', () => {
  it('lets the user change only custom categories', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Delete Pets' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete Salary' })).toBeNull();
  });

  it('creates a category of the chosen type', async () => {
    const { api, user } = await open({ 'POST /api/categories': created({ id: 13, name: 'Gifts', type: 'expense', origin: 'custom' }) });
    await user.type(screen.getByLabelText('Category name'), 'Gifts');
    await user.selectOptions(screen.getByLabelText('Type'), 'expense');
    await user.click(screen.getByRole('button', { name: 'Create category' }));

    expect(await screen.findByText('Category created.')).toBeTruthy();
    expect(api.sent('POST /api/categories')[0].body).toEqual({ name: 'Gifts', type: 'expense' });
  });

  it('shows the type error beside the field', async () => {
    const { user } = await open({ 'POST /api/categories': invalid({ type: ['Choose a valid type.'] }) });
    await user.type(screen.getByLabelText('Category name'), 'Gifts');
    await user.selectOptions(screen.getByLabelText('Type'), 'income');
    await user.click(screen.getByRole('button', { name: 'Create category' }));

    expect(await screen.findByText('Choose a valid type.')).toBeTruthy();
    expect(screen.getByLabelText('Type').getAttribute('aria-invalid')).toBe('true');
  });

  it('deletes after confirmation, sending the confirmation the server requires', async () => {
    const { api, user } = await open({ 'DELETE /api/categories/12': { status: 204 } });
    await user.click(screen.getByRole('button', { name: 'Delete Pets' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete category?' })).getByRole('button', { name: 'Delete category' }));

    expect(await screen.findByText('Category deleted.')).toBeTruthy();
    expect(api.sent('DELETE /api/categories/12')[0].body).toEqual({ confirmed: true });
  });

  it('keeps a category that is still in use and says why', async () => {
    const { user } = await open({ 'DELETE /api/categories/12': invalid({ category: ['This category is used by entries.'] }) });
    await user.click(screen.getByRole('button', { name: 'Delete Pets' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete category?' })).getByRole('button', { name: 'Delete category' }));

    expect(await screen.findByText(/This category is used by entries\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete Pets' })).toBeTruthy();
  });
});
