import { jsonHeaders, postWithCsrf } from './csrf.js';

export async function getCurrentUser(signal) {
  const response = await fetch('/api/user', { headers: jsonHeaders, cache: 'no-store', signal });

  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Could not check the session');

  return response.json();
}

export async function logIn(credentials) {
  const response = await postWithCsrf('/api/login', credentials);

  switch (response.status) {
    case 204:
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
      return { message: 'Too many sign-in attempts. Wait a minute and try again.' };
    default:
      throw new Error('Login request failed');
  }
}
