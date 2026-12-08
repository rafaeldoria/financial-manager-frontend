import { rateLimitMessage, retryAfterSeconds, sendJson } from '../api/client.js';

const sessionChannel = 'financial-manager-session';

export function watchSessionChanges(onChange) {
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(sessionChannel) : null;
  channel?.addEventListener('message', onChange);

  function restorePage(event) {
    if (event.persisted) onChange();
  }

  window.addEventListener('pageshow', restorePage);
  return () => {
    channel?.close();
    window.removeEventListener('pageshow', restorePage);
  };
}

function announceSessionChange(message) {
  if (typeof BroadcastChannel !== 'function') return;

  const channel = new BroadcastChannel(sessionChannel);
  channel.postMessage(message);
  channel.close();
}

export async function getCurrentUser(signal) {
  const response = await fetch('/api/user', { headers: { Accept: 'application/json' }, cache: 'no-store', signal });

  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Could not check the session');

  return response.json();
}

export async function logIn(credentials) {
  const response = await sendJson('/api/login', 'POST', credentials, { refreshCsrf: true });

  switch (response.status) {
    case 204:
      announceSessionChange('signed-in');
      return {};
    case 401:
      return { message: 'The email address or password is incorrect.' };
    case 419:
      return { message: 'Your session expired. Try signing in again.' };
    case 422: {
      const { errors } = await response.json();
      return { errors, message: 'Check the highlighted fields and try again.' };
    }
    case 429:
      return { message: rateLimitMessage({ retryAfter: retryAfterSeconds(response) }) };
    default:
      throw new Error('Login request failed');
  }
}

/** Ends the session. The other tabs are told so they stop showing the previous user's data. Throws when it fails. */
export async function logOut() {
  const response = await sendJson('/api/logout', 'POST', undefined, { refreshCsrf: true });
  if (response.status !== 204) throw new Error('Logout request failed');

  announceSessionChange('signed-out');
}
