import { describe, expect, it } from 'vitest';
import { entryOptions } from './entries/entryOptions.js';
import { resolveRoute } from './routes.js';

describe('resolveRoute', () => {
  it.each([
    ['/', 'home'], ['/login', 'login'], ['/verify-email', 'verify-email'], ['/forgot-password', 'forgot-password'], ['/register', 'register'], ['/dashboard', 'dashboard'], ['/cash-flow', 'cash-flow'], ['/account', 'profile'],
  ])('opens %s as %s', (pathname, name) => {
    expect(resolveRoute(pathname)).toEqual({ name, props: {} });
  });

  it('reads the reset token from the path', () => {
    expect(resolveRoute('/reset-password/abc123')).toEqual({ name: 'reset-password', props: { token: 'abc123' } });
  });

  it.each([
    ['/income', { options: entryOptions.income, entryId: undefined, mode: 'list' }],
    ['/income/new', { options: entryOptions.income, entryId: undefined, mode: 'new' }],
    ['/income/12', { options: entryOptions.income, entryId: '12', mode: 'detail' }],
    ['/expenses/12/edit', { options: entryOptions.expenses, entryId: '12', mode: 'edit' }],
  ])('reads %s as an entries page', (pathname, props) => {
    expect(resolveRoute(pathname)).toEqual({ name: 'entries', props });
  });

  it.each([
    ['/transfers/3/edit', 'transfers', { transferId: '3', mode: 'edit' }],
    ['/recurrences/new', 'schedules', { id: undefined, mode: 'new' }],
    ['/installments/9', 'installments', { id: '9', mode: 'detail' }],
    ['/accounts', 'accounts', { accountId: undefined }],
    ['/accounts/5/edit', 'accounts', { accountId: '5' }],
    ['/categories/7/edit', 'categories', { categoryId: '7' }],
  ])('reads %s', (pathname, name, props) => {
    expect(resolveRoute(pathname)).toEqual({ name, props });
  });

  // Shapes no page handles end in "not found" instead of showing a wrong page.
  it.each([
    '/nowhere', '/income/new/edit', '/income/abc', '/income/12/delete', '/transfers/new/edit', '/installments/9/edit', '/accounts/5', '/categories/x/edit', '/account/5', '/login/extra', '/reset-password', '/reset-password/a/b',
  ])('does not know %s', (pathname) => {
    expect(resolveRoute(pathname).name).toBe('not-found');
  });

  it('shows the design preview only during development', () => {
    expect(resolveRoute('/foundation').name).toBe('not-found');
    expect(resolveRoute('/foundation', { development: true }).name).toBe('foundation');
  });
});
