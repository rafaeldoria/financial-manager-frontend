export const jsonHeaders = { Accept: 'application/json' };

export async function postWithCsrf(path, body) {
  const csrfResponse = await fetch('/sanctum/csrf-cookie', { headers: jsonHeaders });
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-TOKEN='));

  if (!csrfResponse.ok || !cookie) {
    throw new Error('Could not initialize CSRF protection');
  }

  return fetch(path, {
    method: 'POST',
    headers: {
      ...jsonHeaders,
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)),
    },
    body: JSON.stringify(body),
  });
}
