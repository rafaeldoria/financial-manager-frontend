import { entryOptions } from './entries/entryOptions.js';

/**
 * Reads a `/segment`, `/segment/new`, `/segment/:id`, or `/segment/:id/edit` path.
 * Returns the record id and the page mode, or null when the path has another shape.
 */
function crudRoute(pathname, segment, { editable = true } = {}) {
  const match = new RegExp(`^/${segment}(?:/(new|[0-9]+)(/edit)?)?$`).exec(pathname);
  if (!match) return null;

  const [, target, editing] = match;
  if (editing && (target === 'new' || !editable)) return null;

  const mode = !target ? 'list' : target === 'new' ? 'new' : editing ? 'edit' : 'detail';
  return { id: target === 'new' ? undefined : target, mode };
}

/** Maps a URL path to the page that renders it and that page's props. */
export function resolveRoute(pathname, { development = false } = {}) {
  if (pathname === '/') return { name: 'home', props: {} };
  if (pathname === '/login') return { name: 'login', props: {} };
  if (pathname === '/register') return { name: 'register', props: {} };
  if (pathname === '/account') return { name: 'profile', props: {} };
  if (pathname === '/verify-email') return { name: 'verify-email', props: {} };
  if (pathname === '/forgot-password') return { name: 'forgot-password', props: {} };
  if (pathname === '/dashboard') return { name: 'dashboard', props: {} };
  if (pathname === '/cash-flow') return { name: 'cash-flow', props: {} };
  const reset = /^\/reset-password\/([A-Za-z0-9_-]+)$/.exec(pathname);
  if (reset) return { name: 'reset-password', props: { token: reset[1] } };
  if (development && pathname === '/foundation') return { name: 'foundation', props: {} };

  for (const kind of Object.keys(entryOptions)) {
    const route = crudRoute(pathname, kind);
    if (route) return { name: 'entries', props: { options: entryOptions[kind], entryId: route.id, mode: route.mode } };
  }

  const transfer = crudRoute(pathname, 'transfers');
  if (transfer) return { name: 'transfers', props: { transferId: transfer.id, mode: transfer.mode } };

  const schedule = crudRoute(pathname, 'recurrences');
  if (schedule) return { name: 'schedules', props: { id: schedule.id, mode: schedule.mode } };

  const installment = crudRoute(pathname, 'installments', { editable: false });
  if (installment) return { name: 'installments', props: { id: installment.id, mode: installment.mode } };

  const account = /^\/accounts(?:\/([0-9]+)\/edit)?$/.exec(pathname);
  if (account) return { name: 'accounts', props: { accountId: account[1] } };

  const category = /^\/categories(?:\/([0-9]+)\/edit)?$/.exec(pathname);
  if (category) return { name: 'categories', props: { categoryId: category[1] } };

  return { name: 'not-found', props: {} };
}
