import { jsonHeaders, requestWithCsrf } from '../identity/csrf.js';
import { protectedAccessStatus, readProtectedData } from '../identity/session.js';

const accountsUrl = '/api/accounts';

export async function loadAccounts(accountId, signal) {
  const path = accountId ? `${accountsUrl}/${accountId}` : accountsUrl;
  const response = await fetch(path, { headers: jsonHeaders, cache: 'no-store', signal });

  const status = protectedAccessStatus(response);
  if (status) return { status };
  if (response.status === 404 && accountId) return { status: 'not-found' };
  if (!response.ok) throw new Error('Could not load account data');

  return readProtectedData(response);
}

export async function saveAccount(account, accountId, sessionContext) {
  const path = accountId ? `${accountsUrl}/${accountId}` : accountsUrl;
  const response = await requestWithCsrf(path, accountId ? 'PATCH' : 'POST', account, sessionContext);
  const status = protectedAccessStatus(response);
  if (status) return { status };

  switch (response.status) {
    case 200:
    case 201: {
      const { data } = await response.json();
      return { account: data };
    }
    case 404:
      if (accountId) return { status: 'not-found' };
      throw new Error('Could not save the account');
    case 422: {
      const { errors } = await response.json();
      return { errors, message: 'Check the highlighted fields and try again.' };
    }
    default:
      throw new Error('Could not save the account');
  }
}

export async function deleteAccount(accountId, sessionContext) {
  const response = await requestWithCsrf(`${accountsUrl}/${accountId}`, 'DELETE', undefined, sessionContext);
  const status = protectedAccessStatus(response);
  if (status) return { status };

  switch (response.status) {
    case 204:
      return { deleted: true };
    case 422: {
      const { errors } = await response.json();
      return { message: errors?.account?.[0] ?? 'This account cannot be deleted.' };
    }
    case 404:
      return { message: 'This account is no longer available. Reload the page to refresh your accounts.' };
    default:
      throw new Error('Could not delete the account');
  }
}

export async function changeAccountStatus(accountId, action, sessionContext) {
  const response = await requestWithCsrf(`${accountsUrl}/${accountId}/${action}`, 'POST', undefined, sessionContext);
  const status = protectedAccessStatus(response);
  if (status) return { status };
  if (response.status === 404) return { message: 'This account is no longer available. Reload the page to refresh your accounts.' };
  if (response.status === 422) {
    const { errors } = await response.json();
    return { message: errors?.account?.[0] ?? 'The account status could not be changed.' };
  }
  if (!response.ok) throw new Error('Could not change the account status');
  const { data } = await response.json();
  return { account: data };
}
