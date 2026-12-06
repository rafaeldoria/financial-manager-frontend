import { jsonHeaders, requestWithCsrf } from '../identity/csrf.js';
import { protectedAccessStatus, readProtectedData } from '../identity/session.js';

export async function loadEntryData(path, signal) {
  const response = await fetch(path, { headers: jsonHeaders, cache: 'no-store', signal });
  const status = protectedAccessStatus(response);
  if (status) return { status };
  if (response.status === 404) return { status: 'not-found' };
  if (!response.ok) throw new Error('Could not load entry data');
  return readProtectedData(response);
}

export async function writeEntry(path, method, body, sessionContext) {
  const response = await requestWithCsrf(path, method, body, sessionContext);
  const status = protectedAccessStatus(response);
  if (status) return { status };
  if (response.status === 404) return { status: 'not-found' };
  if (response.status === 422) {
    const { code, errors, resulting_balance } = await response.json();
    return code === 'negative_balance' ? { negativeBalance: resulting_balance } : { errors };
  }
  if (!response.ok) throw new Error('Could not save the entry');
  if (response.status === 204) return {};
  return response.json();
}
