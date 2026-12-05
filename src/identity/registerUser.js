import { postWithCsrf } from './csrf.js';

export async function registerUser(credentials) {
  const response = await postWithCsrf('/api/register', credentials);

  if (response.status === 201) return null;
  if (response.status === 429) return { message: 'Too many registration attempts. Wait a minute and try again.' };
  if (response.status === 422) {
    const { errors } = await response.json();
    if (errors?.email?.length || errors?.password?.length) return { errors };
  }

  throw new Error('Registration request failed');
}
