import { jsonHeaders, postWithCsrf } from '../identity/csrf.js';

const accountsUrl = '/api/accounts';

export async function listAccounts(signal) {
  const response = await fetch(accountsUrl, { headers: jsonHeaders, cache: 'no-store', signal });

  if (response.status === 401) return { status: 'signed-out' };
  if (response.status === 403) return { status: 'unverified' };
  if (!response.ok) throw new Error('Could not load accounts');

  const { data } = await response.json();
  return { status: 'ready', accounts: data };
}

export async function createAccount(account) {
  const response = await postWithCsrf(accountsUrl, account);

  switch (response.status) {
    case 201: {
      const { data } = await response.json();
      return { account: data };
    }
    case 401:
      return { status: 'signed-out' };
    case 403:
      return { status: 'unverified' };
    case 419:
      return { message: 'Your session expired. Sign in again and retry.' };
    case 422: {
      const { errors } = await response.json();
      return { errors, message: 'Check the highlighted fields and try again.' };
    }
    default:
      throw new Error('Could not create the account');
  }
}
