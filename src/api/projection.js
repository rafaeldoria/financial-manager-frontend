import { apiRequest, failedView } from './client.js';

// The server prepares at most 1,000 due occurrences per request and answers `complete` when none remain.
const maxBatches = 20;

/** Creates the recurring occurrences due through `month`, repeating until the server reports it is complete. */
export async function prepareProjection(month, sessionContext, signal) {
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const result = await apiRequest('/api/cash-flow/prepare', { method: 'POST', body: { month }, sessionContext, signal, saves: false });
    if (!result.ok) return failedView(result);
    if (result.data.complete) return { status: 'ready' };
  }

  return { status: 'error', message: 'We could not prepare your recurring entries in time. Try again.' };
}

/**
 * Prepares the projection, then runs `read`, which resolves like `loadAll`. A read refused with
 * `projection_not_prepared` means a series changed in the meantime, so it prepares once more before giving up.
 */
export async function loadProjection({ month, sessionContext, signal, read }) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prepared = await prepareProjection(month, sessionContext, signal);
    if (prepared.status !== 'ready') return prepared;

    const loaded = await read();
    if (loaded.code !== 'projection_not_prepared') return loaded;
  }

  return { status: 'error', message: 'Your recurring entries changed while loading. Try again.' };
}
