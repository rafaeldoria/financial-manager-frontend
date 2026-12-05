export const jsonHeaders = { Accept: 'application/json' };

export function postWithCsrf(path, body) {
  return requestWithCsrf(path, 'POST', body);
}

export async function requestWithCsrf(path, method, body, sessionContext) {
  const csrfResponse = await fetch('/sanctum/csrf-cookie', { headers: jsonHeaders });
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-TOKEN='));

  if (!csrfResponse.ok || !cookie) {
    throw new Error('Could not initialize CSRF protection');
  }

  return fetch(path, {
    method,
    headers: {
      ...jsonHeaders,
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)),
      ...(sessionContext ? { 'X-Session-Context': sessionContext } : {}),
    },
    body: JSON.stringify(body),
  });
}
