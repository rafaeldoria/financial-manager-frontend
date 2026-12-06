import { useEffect, useId, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import TextField from '../components/TextField.jsx';
import { toApiAmount } from '../finance/amount.js';
import { writeEntry } from './entriesApi.js';

function SelectField({ label, error, children, ...props }) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <select {...props} id={id} required aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
        className="min-h-11 w-full rounded-control border border-control bg-surface px-3 py-2 aria-invalid:border-danger">
        {children}
      </select>
      {error && <p id={`${id}-error`} className="text-sm text-danger">{error}</p>}
    </div>
  );
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export default function EntryForm({ options, entry, accounts, categories, sessionContext, onAccessChange }) {
  const { path, type, name, dateKind, settled, settledLabel } = options;
  const [confirmation, setConfirmation] = useState(null);
  const dialog = useRef(null);
  const cancel = useRef(null);
  const saveButton = useRef(null);
  const submission = useRef(null);
  const [status, setStatus] = useState(entry?.status ?? 'pending');
  const [actualDate, setActualDate] = useState(entry?.actual_date ?? '');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState({});
  const formRef = useRef(null);
  const submitting = useRef(false);
  const activeAccounts = accounts.filter((account) => account.status === 'active');

  useEffect(() => {
    if (confirmation && !pending) {
      if (!dialog.current.open) dialog.current.showModal();
      cancel.current.focus();
    }
  }, [confirmation, pending]);

  async function save(fields, confirmedBalance) {
    if (submitting.current) return;

    submitting.current = true;
    setPending(true);
    setFeedback({});
    try {
      const body = confirmedBalance ? { ...fields, confirmed_balance: confirmedBalance } : fields;
      const result = await writeEntry(entry ? `/api${path}/${entry.id}` : `/api${path}`, entry ? 'PATCH' : 'POST', body, sessionContext);
      if (!formRef.current) return;

      if (result.status) {
        onAccessChange(result.status);
      } else if (result.data) {
        window.location.assign(`${path}/${result.data.id}`);
      } else if (result.negativeBalance) {
        setConfirmation({ fields, balance: result.negativeBalance });
      } else {
        if (dialog.current.open) dialog.current.close();
        setFeedback({ errors: result.errors, message: result.errors?.submission_id?.[0] ?? 'Check the highlighted fields and try again.' });
        requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
      }
    } catch {
      if (!formRef.current) return;
      if (dialog.current.open) dialog.current.close();
      setFeedback({ message: `We could not save the ${name}. Try again.` });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    fields.amount = toApiAmount(fields.amount);
    if (type === 'expense' && !entry) {
      submission.current ??= crypto.randomUUID();
      fields.submission_id = submission.current;
    }
    void save(fields);
  }

  const error = (name) => feedback.errors?.[name]?.[0];
  return (
    <>
      <form ref={formRef} onSubmit={submit} aria-busy={pending} className="max-w-lg rounded-panel border border-divider bg-surface p-4 sm:p-6">
        {activeAccounts.length === 0 && <p className="mb-4 text-muted">Add or reactivate an <a className="text-accent underline" href="/accounts">account</a> before recording an entry.</p>}
        {type === 'expense' && !entry && <p className="mb-4 text-sm text-muted">For a single-payment card purchase, leave the expense pending until you pay it.</p>}
        <fieldset disabled={pending || activeAccounts.length === 0} className="grid gap-4">
          <TextField label="Description" name="description" defaultValue={entry?.description} maxLength={255} required error={error('description')} />
          <TextField label="Amount (BRL)" name="amount" defaultValue={entry?.amount.replace('.', ',')} inputMode="decimal" required error={error('amount')} />
          <SelectField label="Account" name="account_id" defaultValue={entry?.account_id ?? ''} error={error('account_id')}>
            <option value="" disabled>Select an account</option>
            {activeAccounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </SelectField>
          <SelectField label="Category" name="category_id" defaultValue={entry?.category_id ?? ''} error={error('category_id')}>
            <option value="" disabled>Select a category</option>
            {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </SelectField>
          <TextField label={`Expected ${dateKind} date`} name="expected_date" type="date" defaultValue={entry?.expected_date} required error={error('expected_date')} />
          <SelectField label="Status" name="status" value={status} onChange={(event) => setStatus(event.target.value)} error={error('status')}>
            <option value="pending">Pending</option>
            <option value={settled}>{settledLabel}</option>
          </SelectField>
          {status === settled && <TextField label={`Actual ${dateKind} date`} name="actual_date" type="date" value={actualDate}
            onChange={(event) => setActualDate(event.target.value)} required error={error('actual_date')} />}
          <div><Button ref={saveButton} type="submit" pendingLabel={pending ? 'Saving…' : undefined}>{entry ? 'Save changes' : `Record ${name}`}</Button></div>
        </fieldset>
        <FormFeedback error={feedback.message} pending={pending ? `Saving ${name}…` : undefined} />
      </form>
      <dialog ref={dialog} aria-labelledby="negative-balance-title" aria-describedby="negative-balance-description"
        onCancel={(event) => { if (pending) event.preventDefault(); }}
        onClose={() => { setConfirmation(null); requestAnimationFrame(() => saveButton.current?.focus()); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-panel border border-divider bg-surface p-4 text-ink shadow-xl backdrop:bg-scrim/40 sm:p-6">
        <h2 id="negative-balance-title" className="text-section font-semibold">Confirm negative balance</h2>
        <p id="negative-balance-description" aria-live="polite" className="mt-3 text-muted">
          This payment would leave the account balance at {confirmation && <strong className="text-warning">{brl.format(confirmation.balance)}</strong>}.
        </p>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (confirmation) void save(confirmation.fields, confirmation.balance);
        }}>
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <Button ref={cancel} variant="secondary" disabled={pending} onClick={() => dialog.current.close()}>Cancel</Button>
            <Button type="submit" pendingLabel={pending ? 'Saving…' : undefined}>Confirm payment</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
