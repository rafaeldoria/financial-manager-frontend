import { useRef, useState } from 'react';
import { useFocusInvalidField, useWrite } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import NegativeBalances from '../components/NegativeBalances.jsx';
import SelectField from '../components/SelectField.jsx';
import { panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';
import CardPurchaseFields from './CardPurchaseFields.jsx';
import { cardPurchaseBody } from './cardPurchaseBody.js';
import { toApiAmount } from '../finance/amount.js';
import { categoryOptions } from '../finance/categories.js';

export default function EntryForm({ options, entry, accounts, categories, sessionContext, onAccessChange }) {
  const { path, type, name, dateKind, settled, settledLabel } = options;
  const formRef = useRef(null);
  const [status, setStatus] = useState(entry?.status ?? 'pending');
  const [actualDate, setActualDate] = useState(entry?.actual_date ?? '');
  const { pending, feedback, confirmation, submit, confirm, cancel } = useWrite({
    sessionContext,
    onAccessChange,
    onSuccess: ({ data }) => window.location.assign(`${path}/${data.id}`),
    failureText: `We could not save the ${name}. Try again.`,
  });
  const activeAccounts = Object.values(accounts).filter((account) => account.status === 'active');
  useFocusInvalidField(formRef, feedback.errors, pending);

  function onSubmit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const body = { ...data, amount: toApiAmount(data.amount), ...(type === 'expense' ? cardPurchaseBody(data) : {}) };
    submit({ path: entry ? `/api${path}/${entry.id}` : `/api${path}`, method: entry ? 'PATCH' : 'POST', body, idempotent: !entry });
  }

  const error = (field) => feedback.errors?.[field]?.[0];
  return (
    <>
      <form ref={formRef} onSubmit={onSubmit} aria-busy={pending} className={`max-w-lg ${panel}`}>
        {activeAccounts.length === 0 && <p className="mb-4 text-muted">Add or reactivate an <a className="text-accent underline" href="/accounts">account</a> before recording an entry.</p>}
        {type === 'expense' && !entry && <p className="mb-4 text-sm text-muted">For a single-payment card purchase, leave the expense pending until you pay it.</p>}
        <fieldset disabled={pending || activeAccounts.length === 0} className="grid gap-4">
          <TextField label="Description" name="description" defaultValue={entry?.description} maxLength={255} required error={error('description')} />
          <TextField label="Amount (BRL)" name="amount" defaultValue={entry?.amount.replace('.', ',')} inputMode="decimal" required error={error('amount')} />
          <SelectField label="Account" name="account_id" defaultValue={entry?.account_id ?? ''} error={error('account_id')}>
            <option value="" disabled>Select an account</option>
            {activeAccounts.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </SelectField>
          <SelectField label="Category" name="category_id" defaultValue={entry?.category_id ?? ''} error={error('category_id')}>
            <option value="" disabled>Select a category</option>
            {categoryOptions(Object.values(categories)).map(({ id, name: categoryName }) => <option key={id} value={id}>{categoryName}</option>)}
          </SelectField>
          {type === 'expense' && <CardPurchaseFields entry={entry} errors={feedback.errors} />}
          <TextField label={`Expected ${dateKind} date`} name="expected_date" type="date" defaultValue={entry?.expected_date} required error={error('expected_date')} />
          <SelectField label="Status" name="status" value={status} onChange={(event) => setStatus(event.target.value)} error={error('status')}>
            <option value="pending">Pending</option>
            <option value={settled}>{settledLabel}</option>
          </SelectField>
          {status === settled && <TextField label={`Actual ${dateKind} date`} name="actual_date" type="date" value={actualDate} onChange={(event) => setActualDate(event.target.value)} required error={error('actual_date')} />}
          <div><Button type="submit" pendingLabel={pending ? 'Saving…' : undefined}>{entry ? 'Save changes' : `Record ${name}`}</Button></div>
        </fieldset>
        <FormFeedback error={feedback.message} pending={pending ? `Saving ${name}…` : undefined} />
      </form>
      <ConfirmDialog open={Boolean(confirmation)} title="Confirm negative balance" confirmLabel="Confirm and save"
        pending={pending} pendingLabel={`Saving ${name}…`} onCancel={cancel} onConfirm={confirm}>
        {confirmation && <NegativeBalances intro={`Saving this ${name} would leave these balances.`} balances={confirmation.balances} accounts={accounts} />}
      </ConfirmDialog>
    </>
  );
}
