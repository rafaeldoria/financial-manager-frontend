import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi, invalid, ok } from '../test/fakeApi.js';
import { stubLocation } from '../test/location.js';
import ProfilePage from './ProfilePage.jsx';

// Backend README (Profile): every field is optional; existing users read null in all of them.
const empty = { email: 'ana@example.test', full_name: null, sex: null, birth_date: null, city: null, state: null };
const filled = { email: 'ana@example.test', full_name: 'Ana Souza', sex: 'female', birth_date: '1990-05-20', city: 'Recife', state: 'PE' };
const labels = ['Full name', 'Sex', 'Birth date', 'City', 'State'];

const values = () => labels.map((label) => screen.getByLabelText(label).value);
const saveButton = () => screen.getByRole('button', { name: 'Save changes' });

async function open(profile = empty, save) {
  const api = fakeApi({ 'GET /api/profile': ok(profile), ...(save && { 'PATCH /api/profile': save }) });
  stubLocation('http://localhost/account');
  render(<ProfilePage />);
  await screen.findByLabelText('Full name');
  return { api, user: userEvent.setup() };
}

const answer = (data) => ({ status: 200, body: { data } });

describe('the account page', () => {
  it('shows the email and empty, optional fields to a user without profile data', async () => {
    await open();

    expect(screen.getByRole('heading', { level: 1, name: 'Account' })).toBeTruthy();
    expect(screen.getByText('ana@example.test')).toBeTruthy();
    expect(values()).toEqual(['', '', '', '', '']);
    for (const label of labels) expect(screen.getByLabelText(label).required).toBe(false);
    expect(saveButton().disabled).toBe(true);
  });

  it('is the Account item of the menu', async () => {
    await open();

    const link = within(screen.getAllByRole('navigation', { name: 'Primary navigation' })[0]).getByRole('link', { name: 'Account' });
    expect(link.getAttribute('href')).toBe('/account');
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('shows the saved values', async () => {
    await open(filled);

    expect(values()).toEqual(['Ana Souza', 'female', '1990-05-20', 'Recife', 'PE']);
    expect(within(screen.getByLabelText('Sex')).getAllByRole('option').map((option) => [option.value, option.textContent]))
      .toEqual([['', 'Not informed'], ['female', 'Female'], ['male', 'Male']]);
  });

  it('limits the birth date to 1900 up to today in the business time zone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 22:00 on 31 December in America/Sao_Paulo, already 1 January in UTC.
    vi.setSystemTime(new Date('2027-01-01T01:00:00Z'));
    await open();

    expect(screen.getByLabelText('Birth date').min).toBe('1900-01-01');
    expect(screen.getByLabelText('Birth date').max).toBe('2026-12-31');
  });

  it('saves only the changed fields in the session that read them, and shows what the server stored', async () => {
    const { api, user } = await open(empty, answer({ ...empty, full_name: 'Ana Souza', birth_date: '1990-05-20', sex: 'male' }));

    await user.type(screen.getByLabelText('Full name'), '  Ana Souza ');
    await user.selectOptions(screen.getByLabelText('Sex'), 'male');
    await user.type(screen.getByLabelText('Birth date'), '1990-05-20');
    await user.click(saveButton());

    expect(await screen.findByText('Profile saved.')).toBeTruthy();
    const [request] = api.sent('PATCH /api/profile');
    expect(request.body).toEqual({ full_name: 'Ana Souza', sex: 'male', birth_date: '1990-05-20' });
    expect(request.headers.get('X-Session-Context')).toBe('session-1');
    expect(request.headers.get('X-XSRF-TOKEN')).toBe('csrf=token');
    expect(values()).toEqual(['Ana Souza', 'male', '1990-05-20', '', '']);
    expect(saveButton().disabled).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Full name')));
  });

  it('clears each field by sending null', async () => {
    const { api, user } = await open(filled, answer(empty));

    await user.clear(screen.getByLabelText('Full name'));
    await user.selectOptions(screen.getByLabelText('Sex'), '');
    await user.clear(screen.getByLabelText('Birth date'));
    await user.clear(screen.getByLabelText('City'));
    await user.type(screen.getByLabelText('State'), '{Control>}a{/Control}   ');
    await user.click(saveButton());

    await screen.findByText('Profile saved.');
    expect(api.sent('PATCH /api/profile')[0].body).toEqual({ full_name: null, sex: null, birth_date: null, city: null, state: null });
    expect(values()).toEqual(['', '', '', '', '']);
  });

  it('has nothing to save when only spaces were added', async () => {
    const { user } = await open(filled);

    await user.type(screen.getByLabelText('City'), '  ');

    expect(saveButton().disabled).toBe(true);
  });

  it('shows the field errors, focuses the first one, and keeps what was typed', async () => {
    const { user } = await open(empty, invalid({
      birth_date: ['The birth date field must be a date before or equal to 2026-12-28.'],
      city: ['The city must not be greater than 255 characters.'],
    }));

    await user.type(screen.getByLabelText('City'), 'Recife');
    await user.click(saveButton());

    expect(await screen.findByText('The birth date field must be a date before or equal to 2026-12-28.')).toBeTruthy();
    expect(screen.getByText('The city must not be greater than 255 characters.')).toBeTruthy();
    expect(screen.getByText('Check the highlighted fields and try again.')).toBeTruthy();
    expect(screen.getByLabelText('City').value).toBe('Recife');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Birth date')));
  });

  it.each([
    ['429', { status: 429, headers: { 'Retry-After': '30' } }, 'Too many requests. Wait 30 seconds and try again.'],
    ['500', { status: 500 }, 'We could not confirm that your change was saved. Check your history before trying again.'],
    ['502', { status: 502 }, 'We could not confirm that your change was saved. Check your history before trying again.'],
    ['a lost connection', new TypeError('Failed to fetch'), 'We could not confirm that your change was saved. Check your history before trying again.'],
  ])('explains %s and sends the change once', async (_, reply, message) => {
    const { api, user } = await open(empty, reply);

    await user.type(screen.getByLabelText('City'), 'Recife');
    await user.click(saveButton());

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByLabelText('City').value).toBe('Recife');
    expect(api.sent('PATCH /api/profile')).toHaveLength(1);
  });

  it.each([
    [401, 'Sign in to see your profile.'],
    [403, 'A verified email is required to see your profile.'],
    [409, 'Reload this page to confirm your current session.'],
    [419, 'Reload this page to confirm your current session.'],
  ])('replaces the form when saving answers %i', async (status, message) => {
    const { user } = await open(empty, { status });

    await user.type(screen.getByLabelText('City'), 'Recife');
    await user.click(saveButton());

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByLabelText('City')).toBeNull();
  });

  it('sends a double click once', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = await open(empty, () => gate.then(() => answer({ ...empty, city: 'Recife' })));

    await user.type(screen.getByLabelText('City'), 'Recife');
    await user.dblClick(saveButton());

    expect(screen.getByRole('button', { name: 'Saving…' }).disabled).toBe(true);
    release();
    await screen.findByText('Profile saved.');
    expect(api.sent('PATCH /api/profile')).toHaveLength(1);
  });

  it.each([
    [401, 'Sign in to see your profile.'],
    [403, 'A verified email is required to see your profile.'],
  ])('shows no form when reading answers %i', async (status, message) => {
    fakeApi({ 'GET /api/profile': { status } });
    stubLocation('http://localhost/account');
    render(<ProfilePage />);

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByLabelText('Full name')).toBeNull();
  });

  it.each([
    ['500', { status: 500 }, 'The server is unavailable right now. Try again in a few moments.'],
    ['429', { status: 429, headers: { 'Retry-After': '30' } }, 'Too many requests. Wait 30 seconds and try again.'],
  ])('explains a read that answers %s and loads on the next try', async (_, reply, message) => {
    fakeApi({ 'GET /api/profile': [reply, ok(filled)] });
    stubLocation('http://localhost/account');
    render(<ProfilePage />);
    const user = userEvent.setup();

    expect(await screen.findByText(message)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect((await screen.findByLabelText('Full name')).value).toBe('Ana Souza');
  });

  it.each([409, 419])('asks to reload when reading answers %i', async (status) => {
    fakeApi({ 'GET /api/profile': { status } });
    stubLocation('http://localhost/account');
    render(<ProfilePage />);

    expect(await screen.findByText('Reload this page to confirm your current session.')).toBeTruthy();
    expect(screen.queryByLabelText('Full name')).toBeNull();
  });

  it('drops the profile when another tab changes the session, even with a save still in flight', async () => {
    let release;
    const gate = new Promise((done) => { release = done; });
    const { api, user } = await open(filled, () => gate.then(() => answer({ ...filled, city: 'Olinda' })));
    await user.clear(screen.getByLabelText('City'));
    await user.type(screen.getByLabelText('City'), 'Olinda');
    await user.click(saveButton());

    const channel = new BroadcastChannel('financial-manager-session');
    channel.postMessage('signed-in');
    channel.close();

    expect(await screen.findByText('Reload this page to confirm your current session.')).toBeTruthy();
    release();
    await new Promise((done) => setTimeout(done, 20));
    expect(screen.queryByLabelText('City')).toBeNull();
    expect(screen.queryByText('ana@example.test')).toBeNull();
    expect(api.sent('PATCH /api/profile')).toHaveLength(1);
  });
});
