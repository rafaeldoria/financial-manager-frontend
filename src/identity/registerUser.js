const jsonHeaders = { Accept: 'application/json' };

export async function registerUser(credentials) {
  const csrfResponse = await fetch('/sanctum/csrf-cookie', { headers: jsonHeaders });
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-TOKEN='));

  if (!csrfResponse.ok || !cookie) {
    throw new Error('Could not initialize CSRF protection');
  }

  const response = await fetch('/api/register', {
    method: 'POST',
    headers: {
      ...jsonHeaders,
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)),
    },
    body: JSON.stringify(credentials),
  });

  if (response.status === 201) return null;
  if (response.status === 422) {
    const { errors } = await response.json();
    if (errors?.email?.length || errors?.password?.length) return errors;
  }

  throw new Error('Registration request failed');
}
