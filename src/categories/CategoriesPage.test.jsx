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

describe('sorting the category table', () => {
  // Newest first, as the API lists them.
  const unsorted = [
    { id: 27, name: 'Zoo', type: 'expense', origin: 'custom' },
    { id: 26, name: 'água', type: 'income', origin: 'custom' },
    { id: 17, name: 'Other expenses', type: 'expense', origin: 'predefined' },
    { id: 12, name: 'bakery', type: 'expense', origin: 'custom' },
    { id: 10, name: 'Salary', type: 'income', origin: 'predefined' },
  ];
  const asReceived = ['Zoo', 'água', 'Other expenses', 'bakery', 'Salary'];

  const names = () => screen.getAllByRole('rowheader').map((cell) => cell.firstChild.textContent);
  const header = (name) => screen.getByRole('columnheader', { name });
  const sortStates = () => screen.getAllByRole('columnheader').map((cell) => cell.getAttribute('aria-sort'));
  const openUnsorted = (routes = {}) => open({ 'GET /api/categories': ok(unsorted), ...routes });
  const sortBy = (user, name) => user.click(within(header(name)).getByRole('button', { name }));

  it('starts in the order of the API, with no column marked as sorted', async () => {
    await openUnsorted();

    expect(names()).toEqual(asReceived);
    expect(sortStates()).toEqual([null, null, null]);
  });

  it.each([
    ['Name', ['água', 'bakery', 'Other expenses', 'Salary', 'Zoo'], ['Zoo', 'Salary', 'Other expenses', 'bakery', 'água']],
    ['Type', ['bakery', 'Other expenses', 'Zoo', 'água', 'Salary'], ['água', 'Salary', 'bakery', 'Other expenses', 'Zoo']],
    ['Origin', ['água', 'bakery', 'Zoo', 'Other expenses', 'Salary'], ['Other expenses', 'Salary', 'água', 'bakery', 'Zoo']],
  ])('toggles %s between ascending and descending, with ties by name', async (column, ascending, descending) => {
    const { api, user } = await openUnsorted();

    await sortBy(user, column);
    expect(names()).toEqual(ascending);
    expect(header(column).getAttribute('aria-sort')).toBe('ascending');
    expect(sortStates().filter(Boolean)).toHaveLength(1);

    await sortBy(user, column);
    expect(names()).toEqual(descending);
    expect(header(column).getAttribute('aria-sort')).toBe('descending');

    await sortBy(user, column);
    expect(names()).toEqual(ascending);
    expect(api.sent('GET /api/categories')).toHaveLength(1);
  });

  it('starts ascending on another column', async () => {
    const { user } = await openUnsorted();
    await sortBy(user, 'Name');
    await sortBy(user, 'Name');

    await sortBy(user, 'Type');

    expect(header('Type').getAttribute('aria-sort')).toBe('ascending');
    expect(header('Name').getAttribute('aria-sort')).toBeNull();
  });

  it('sorts from the keyboard', async () => {
    const { user } = await openUnsorted();
    within(header('Name')).getByRole('button').focus();

    await user.keyboard('{Enter}');
    expect(header('Name').getAttribute('aria-sort')).toBe('ascending');
    await user.keyboard(' ');
    expect(header('Name').getAttribute('aria-sort')).toBe('descending');
  });

  it('puts a new category in its sorted place', async () => {
    const { user } = await openUnsorted({ 'POST /api/categories': created({ id: 30, name: 'Éclair', type: 'expense', origin: 'custom' }) });
    await sortBy(user, 'Name');

    await user.type(screen.getByLabelText('Category name'), 'Éclair');
    await user.selectOptions(screen.getByLabelText('Type'), 'expense');
    await user.click(screen.getByRole('button', { name: 'Create category' }));
    await screen.findByText('Category created.');

    expect(names()).toEqual(['água', 'bakery', 'Éclair', 'Other expenses', 'Salary', 'Zoo']);
  });

  it('keeps the order after a deletion', async () => {
    const { user } = await openUnsorted({ 'DELETE /api/categories/12': { status: 204 } });
    await sortBy(user, 'Name');

    await user.click(screen.getByRole('button', { name: 'Delete bakery' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete category?' })).getByRole('button', { name: 'Delete category' }));
    await screen.findByText('Category deleted.');

    expect(names()).toEqual(['água', 'Other expenses', 'Salary', 'Zoo']);
    expect(header('Name').getAttribute('aria-sort')).toBe('ascending');
  });

  // Renaming happens on the edit page, so the list is read again with the new name.
  it('places a renamed category by its new name', async () => {
    const renamed = unsorted.map((category) => (category.id === 27 ? { ...category, name: 'Aquarium' } : category));
    const { user } = await openUnsorted({ 'GET /api/categories': ok(renamed) });

    await sortBy(user, 'Name');

    expect(names()).toEqual(['água', 'Aquarium', 'bakery', 'Other expenses', 'Salary']);
  });

  it('shows the empty message when there is nothing to sort', async () => {
    await openUnsorted({ 'GET /api/categories': ok([]) });

    expect(screen.getByText(/No categories are available/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
