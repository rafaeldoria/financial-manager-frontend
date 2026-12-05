import { jsonHeaders, requestWithCsrf } from '../identity/csrf.js';

const accountsUrl = '/api/accounts';

export async function loadAccounts(accountId, signal) {
  const path = accountId ? `${accountsUrl}/${accountId}` : accountsUrl;
  const response = await fetch(path, { headers: jsonHeaders, cache: 'no-store', signal });

  if (response.status === 401) return { status: 'signed-out' };
  if (response.status === 403) return { status: 'unverified' };
  if (response.status === 404 && accountId) return { status: 'not-found' };
  if (!response.ok) throw new Error('Could not load account data');

  const { data } = await response.json();
  return { status: 'ready', data };
}

export async function saveAccount(account, accountId) {
  const path = accountId ? `${accountsUrl}/${accountId}` : accountsUrl;
  const response = await requestWithCsrf(path, accountId ? 'PATCH' : 'POST', account);

  switch (response.status) {
    case 200:
    case 201: {
      const { data } = await response.json();
      return { account: data };
    }
    case 401:
      return { status: 'signed-out' };
    case 403:
      return { status: 'unverified' };
    case 404:
      if (accountId) return { status: 'not-found' };
      throw new Error('Could not save the account');
    case 419:
      return { message: 'Your session expired. Sign in again and retry.' };
    case 422: {
      const { errors } = await response.json();
      return { errors, message: 'Check the highlighted fields and try again.' };
    }
    default:
      throw new Error('Could not save the account');
  }
}

export async function deleteAccount(accountId) {
  const response = await requestWithCsrf(`${accountsUrl}/${accountId}`, 'DELETE');

  switch (response.status) {
    case 204:
      return { deleted: true };
    case 401:
      return { status: 'signed-out' };
    case 403:
      return { status: 'unverified' };
    case 404:
      return { message: 'This account is no longer available. Reload the page to refresh your accounts.' };
    case 419:
      return { message: 'Your session expired. Sign in again and retry.' };
    default:
      throw new Error('Could not delete the account');
  }
}
