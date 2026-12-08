import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import { fakeApi } from '../test/fakeApi.js';
import { stubLocation } from '../test/location.js';

function openLayout(routes) {
  const api = fakeApi(routes);
  const location = stubLocation('http://localhost/dashboard');
  render(<AuthenticatedLayout title="Dashboard" navigation={[]}><p>Private data</p></AuthenticatedLayout>);
  return { api, location, user: userEvent.setup() };
}

describe('signing out', () => {
  it('is offered in the authenticated layout, ends the session, tells other tabs, and opens the login page', async () => {
    const { api, location, user } = openLayout({ 'POST /api/logout': { status: 204 } });
    const heard = vi.fn();
    const channel = new BroadcastChannel('financial-manager-session');
    channel.addEventListener('message', (event) => heard(event.data));

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/login'));
    await new Promise((done) => setTimeout(done, 20));
    channel.close();
    expect(api.sent('POST /api/logout')).toHaveLength(1);
    expect(heard).toHaveBeenCalledWith('signed-out');
  });

  it('shows a pending state and sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = openLayout({ 'POST /api/logout': () => gate.then(() => ({ status: 204 })) });

    await user.dblClick(screen.getByRole('button', { name: 'Sign out' }));

    expect(screen.getByRole('button', { name: 'Signing out…' }).disabled).toBe(true);
    release();
    await waitFor(() => expect(api.sent('POST /api/logout')).toHaveLength(1));
  });

  it('reports a failure, stays on the page, and can be retried', async () => {
    const { location, user } = openLayout({ 'POST /api/logout': [{ status: 500 }, { status: 204 }] });

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByText('We could not sign you out. Try again.')).toBeTruthy();
    expect(location.assign).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith('/login'));
  });
});
