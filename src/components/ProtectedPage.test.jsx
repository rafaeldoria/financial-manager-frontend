import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { stubLocation } from '../test/location.js';
import ProtectedPage from './ProtectedPage.jsx';

const show = (view, props = {}) => {
  stubLocation('http://localhost/accounts');
  render(<ProtectedPage view={view} onRetry={() => {}} title="Accounts" subject="your accounts" navigation={[]} {...props}><p>Page content</p></ProtectedPage>);
};

describe('ProtectedPage', () => {
  it('sends an unverified user to the verification notice', () => {
    show({ status: 'unverified' });
    expect(screen.getByRole('link', { name: 'Verify your email' }).getAttribute('href')).toBe('/verify-email');
  });

  it('shows the content only when the data is ready', () => {
    show({ status: 'ready' });
    expect(screen.getByText('Page content')).toBeTruthy();
  });

  it.each([
    [{ status: 'loading' }, 'Loading your accounts…'],
    [{ status: 'unverified' }, 'A verified email is required to see your accounts.'],
    [{ status: 'session-changed' }, 'Reload this page to confirm your current session.'],
    [{ status: 'not-found' }, 'We could not find your accounts.'],
    [{ status: 'error' }, 'We could not load your accounts.'],
    [{ status: 'error', message: 'Custom failure.' }, 'Custom failure.'],
    [{ status: 'rate-limited', retryAfter: 30 }, 'Too many requests. Wait 30 seconds and try again.'],
    [{ status: 'rate-limited' }, 'Too many requests. Wait a moment and try again.'],
  ])('answers %j without the content', (view, message) => {
    show(view);

    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText('Page content')).toBeNull();
  });

  it('sends a signed-out visitor to sign in', () => {
    show({ status: 'signed-out' });

    expect(screen.getByText('Sign in to see your accounts.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
    expect(screen.queryByText('Page content')).toBeNull();
  });

  it('lets the user try again after an error or a rate limit', async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    show({ status: 'rate-limited', retryAfter: 5 }, { onRetry });

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
