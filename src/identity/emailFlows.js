import { rateLimitMessage, retryAfterSeconds, sendJson } from '../api/client.js';

const rateLimited = (response) => ({ message: rateLimitMessage({ retryAfter: retryAfterSeconds(response) }) });

/** Asks for a new verification email. Resolves to `{}` on success or `{ message }`; throws on other failures. */
export async function resendVerification() {
  const response = await sendJson('/api/email/verification-notification', 'POST');

  if (response.status === 204) return {};
  if (response.status === 429) return rateLimited(response);
  if (response.status === 503) return { message: 'We could not send the email. Try again later.' };
  if (response.status === 401 || response.status === 419) return { message: 'Your session expired. Sign in again.' };

  throw new Error('Verification request failed');
}

/** Asks for a password reset link. The answer is the same for every address. */
export async function requestPasswordReset(email) {
  const response = await sendJson('/api/forgot-password', 'POST', { email }, { refreshCsrf: true });

  if (response.status === 200) return {};
  if (response.status === 429) return rateLimited(response);
  if (response.status === 422) return { errors: (await response.json()).errors ?? {}, message: 'Check the highlighted fields and try again.' };

  throw new Error('Password reset request failed');
}

/** Sets the new password. Resolves to `{}`, `{ errors }`, or `{ message }`; throws on other failures. */
export async function resetPassword(fields) {
  const response = await sendJson('/api/reset-password', 'POST', fields, { refreshCsrf: true });

  if (response.status === 204) return {};
  if (response.status === 429) return rateLimited(response);
  if (response.status === 422) return { errors: (await response.json()).errors ?? {}, message: 'Check the highlighted fields and try again.' };

  throw new Error('Password reset failed');
}
