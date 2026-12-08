import { vi } from 'vitest';

/** Replaces `window.location` so a test can read the address and see where the page navigated. */
export function stubLocation(url = 'http://localhost/') {
  const location = Object.assign(new URL(url), { assign: vi.fn(), replace: vi.fn(), reload: vi.fn() });
  vi.stubGlobal('location', location);
  return location;
}
