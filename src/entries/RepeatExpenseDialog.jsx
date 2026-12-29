import { useEffect, useRef, useState } from 'react';
import { apiRequest, errorMessage, isPageStatus, rateLimitMessage } from '../api/client.js';
import { useFocusInvalidField, useWrite } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import TextField from '../components/TextField.jsx';
import { formatBrl, formatDate } from '../finance/format.js';

// The server enforces the limit; this only guides the field.
const maxRepetitions = 120;

const expenses = (count) => `${count} ${count === 1 ? 'expense' : 'expenses'}`;

/**
 * Repeats a credit card expense in the following months. The user previews the due dates and the additional total,
 * and confirms exactly that preview: the server refuses it when the outcome has changed meanwhile.
 * Stays mounted while closed, so that a retry after a lost answer keeps its submission id.
 */
export default function RepeatExpenseDialog({ open, entry, sessionContext, onAccessChange, onClose }) {
  const form = useRef(null);
  const field = useRef(null);
  const request = useRef(null);
  const [count, setCount] = useState('');
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState({});
  const path = `/api/expenses/${entry.id}/repetitions`;
  const write = useWrite({
    sessionContext,
    onAccessChange,
    onSuccess: () => window.location.assign('/expenses'),
    onRefused: (result) => {
      // Whatever was refused, the preview no longer stands.
      if (result.errors?.token || result.errors?.count) setPreview(null);
    },
    failureText: 'We could not repeat the expense. Try again.',
  });
  const errors = failure.errors ?? write.feedback.errors;
  const countError = errors?.count?.[0];
  const formError = countError ? undefined
    : failure.message ?? (errors ? Object.values(errors)[0]?.[0] : write.feedback.message);
  useFocusInvalidField(form, errors, loading || write.pending);

  useEffect(() => () => request.current?.abort(), []);

  function close() {
    request.current?.abort();
    request.current = null;
    setLoading(false);
    setCount('');
    setPreview(null);
    setFailure({});
    write.reset();
    onClose();
  }

  async function loadPreview(event) {
    event.preventDefault();
    if (request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setPreview(null);
    setFailure({});
    write.reset();
    try {
      const result = await apiRequest(`${path}?count=${encodeURIComponent(count)}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (result.ok) {
        if (result.sessionContext === sessionContext) setPreview(result.data);
        else onAccessChange({ status: 'session-changed' });
      } else if (isPageStatus(result.status)) {
        onAccessChange(result);
      } else {
        setFailure(result.status === 'rate-limited' ? { message: rateLimitMessage(result) } : { errors: result.errors });
      }
    } catch (error) {
      if (!controller.signal.aborted) setFailure({ message: errorMessage(error, 'We could not load the preview. Try again.') });
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  const duplicates = preview?.occurrences.filter((occurrence) => occurrence.already_recorded).length ?? 0;

  return (
    <ConfirmDialog open={open} title="Repeat expense" confirmLabel={preview ? `Create ${expenses(preview.count)}` : 'Create expenses'}
      confirmDisabled={!preview} initialFocus={field} pending={write.pending} pendingLabel="Creating expenses…" error={formError}
      onCancel={close} onConfirm={() => write.submit({ path, method: 'POST', idempotent: true, body: { count: preview.count, token: preview.token } })}>
      <p>Creates pending copies of {entry.description}, due in each following month.</p>
      <form ref={form} className="mt-4 grid gap-3" onSubmit={loadPreview} aria-busy={loading}>
        <TextField ref={field} label="Number of repetitions" type="number" inputMode="numeric" min={1} max={maxRepetitions} step={1} required
          value={count} disabled={write.pending} readOnly={loading} error={countError}
          onChange={(event) => { setCount(event.target.value); setPreview(null); setFailure({}); }} />
        {/* Not disabled while loading, which would drop the keyboard focus; `loadPreview` ignores a second request. */}
        <Button type="submit" variant="secondary" disabled={write.pending}>{loading ? 'Loading preview…' : 'Preview'}</Button>
      </form>
      {preview && (
        <section className="mt-4" aria-label="Preview">
          <p className="text-ink">
            {preview.count} new pending {preview.count === 1 ? 'expense' : 'expenses'} of {formatBrl(preview.amount)}.{' '}
            <strong className="tabular-nums">Additional total: {formatBrl(preview.total_amount)}</strong>
          </p>
          {duplicates > 0 && (
            <p className="mt-3 rounded-control border border-warning px-3 py-2 text-sm text-warning">
              <strong>Warning. </strong>{duplicates === 1 ? 'An identical expense already exists for 1 of these dates.' : `Identical expenses already exist for ${duplicates} of these dates.`} Confirming creates duplicates.
            </p>
          )}
          <ul className="mt-3 max-h-48 overflow-auto divide-y divide-divider text-sm tabular-nums" tabIndex={0} aria-label="Due dates">
            {preview.occurrences.map((occurrence) => (
              <li key={occurrence.due_date} className="py-1">
                Due {formatDate(occurrence.due_date)}{occurrence.already_recorded && ' · already recorded'}
              </li>
            ))}
          </ul>
        </section>
      )}
    </ConfirmDialog>
  );
}
