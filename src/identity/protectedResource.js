import { jsonHeaders, requestWithCsrf } from './csrf.js';
import { protectedAccessStatus, readProtectedData } from './session.js';

export async function loadProtectedResource(path, signal) {
  const response = await fetch(path, { headers: jsonHeaders, cache: 'no-store', signal });
  const status = protectedAccessStatus(response);
  if (status) return { status };
  if (response.status === 404) return { status: 'not-found' };
  if (!response.ok) throw new Error('Could not load protected data');
  return readProtectedData(response);
}

export async function writeProtectedResource(path, method, body, sessionContext) {
  const response = await requestWithCsrf(path, method, body, sessionContext);
  const status = protectedAccessStatus(response);
  if (status) return { status };
  if (response.status === 404) return { status: 'not-found' };
  if (response.status === 422) {
    const { code, errors, resulting_balance, resulting_balances } = await response.json();
    return code === 'negative_balance' ? { negativeBalance: resulting_balance, negativeBalances: resulting_balances } : { errors };
  }
  if (!response.ok) throw new Error('Could not change protected data');
  if (response.status === 204) return {};
  return response.json();
}
