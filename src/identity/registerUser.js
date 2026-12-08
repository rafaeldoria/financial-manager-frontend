import { rateLimitMessage, retryAfterSeconds, sendJson } from '../api/client.js';

export async function registerUser(credentials) {
  const response = await sendJson('/api/register', 'POST', credentials, { refreshCsrf: true });

  if (response.status === 201) return null;
  if (response.status === 429) return { message: rateLimitMessage({ retryAfter: retryAfterSeconds(response) }) };
  if (response.status === 422) {
    const { errors } = await response.json();
    if (errors?.email?.length || errors?.password?.length) return { errors };
  }

  throw new Error('Registration request failed');
}
