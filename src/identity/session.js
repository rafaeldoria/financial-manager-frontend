import { jsonHeaders, postWithCsrf } from './csrf.js';

const sessionChannel = 'financial-manager-session';

export function protectedAccessStatus(response) {
  if (response.status === 401) return 'signed-out';
  if (response.status === 403) return 'unverified';
  if (response.status === 409 || response.status === 419) return 'session-changed';
}

export async function readProtectedData(response) {
  const sessionContext = response.headers.get('X-Session-Context');
  if (!sessionContext) throw new Error('Could not confirm the session');

  const { data } = await response.json();
  return { status: 'ready', sessionContext, data };
}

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

export async function getCurrentUser(signal) {
  const response = await fetch('/api/user', { headers: jsonHeaders, cache: 'no-store', signal });

  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Could not check the session');

  return response.json();
}

export async function logIn(credentials) {
  const response = await postWithCsrf('/api/login', credentials);

  switch (response.status) {
    case 204: {
      if (typeof BroadcastChannel === 'function') {
        const channel = new BroadcastChannel(sessionChannel);
        channel.postMessage('signed-in');
        channel.close();
      }
      return {};
    }
    case 401:
      return { message: 'The email address or password is incorrect.' };
    case 419:
      return { message: 'Your session expired. Try signing in again.' };
    case 422: {
      const { errors } = await response.json();
      return { errors, message: 'Check the highlighted fields and try again.' };
    }
    case 429:
      return { message: 'Too many sign-in attempts. Wait a minute and try again.' };
    default:
      throw new Error('Login request failed');
  }
}
