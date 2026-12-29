import { useState } from 'react';
import { useWrite } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import NegativeBalances from '../components/NegativeBalances.jsx';
import SelectField from '../components/SelectField.jsx';
import TextField from '../components/TextField.jsx';
import { formatBrl, formatDate } from '../finance/format.js';

/** "Mark all as paid" for the pending card purchases of the selected account, one expected date at a time. */
export default function BulkPayment({ bulk, account, month, filters, sessionContext, onAccessChange }) {
  const { groups, today } = bulk;
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(groups.length === 1 ? groups[0].expected_date : '');
  const [actualDate, setActualDate] = useState(today);
  const [missing, setMissing] = useState(false);
  const { pending, feedback, confirmation, submit, confirm, cancel } = useWrite({
    sessionContext,
    onAccessChange,
    onSuccess: () => window.location.assign(window.location.href),
    failureText: 'We could not mark these expenses as paid. Try again.',
  });
  const group = groups.find((item) => item.expected_date === date);
  const stale = Boolean(feedback.errors?.expense_ids);
  const accounts = { [account.id]: { label: account.name } };

  function pay() {
    if (!group) {
      setMissing(true);
      return;
    }
    submit({
      path: '/api/cash-flow/bulk-payment',
      method: 'POST',
      idempotent: true,
      body: {
        account_id: account.id,
        month,
        ...(filters.category_id ? { category_id: Number(filters.category_id) } : {}),
        ...(filters.search ? { search: filters.search } : {}),
        ...(filters.purchase_from ? { purchase_from: filters.purchase_from } : {}),
        ...(filters.purchase_to ? { purchase_to: filters.purchase_to } : {}),
        expected_date: group.expected_date,
        actual_date: actualDate,
        expense_ids: group.expense_ids,
        count: group.count,
        total: group.total,
      },
    });
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={pending}>Mark all as paid</Button>
      <ConfirmDialog open={open && !confirmation && !stale} title="Mark all as paid" confirmLabel="Mark as paid" pending={pending} pendingLabel="Marking expenses as paid…"
        error={missing && !group ? 'Select an expected date.' : feedback.errors?.actual_date?.[0] ?? feedback.message}
        onCancel={() => { setOpen(false); setMissing(false); }} onConfirm={pay}>
        <div className="grid gap-4">
          <p>Credit card expenses of <strong>{account.name}</strong>.</p>
          {groups.length > 1 && (
            <SelectField label="Expected date" value={date} onChange={(event) => { setDate(event.target.value); setMissing(false); }}>
              <option value="" disabled>Select an expected date</option>
              {groups.map((item) => <option key={item.expected_date} value={item.expected_date}>{formatDate(item.expected_date)} · {item.count} expenses</option>)}
            </SelectField>
          )}
          {group && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt>Expected date</dt><dd className="font-semibold">{formatDate(group.expected_date)}</dd>
              <dt>Expenses</dt><dd className="font-semibold tabular-nums">{group.count}</dd>
              <dt>Total</dt><dd className="font-semibold tabular-nums">{formatBrl(group.total)}</dd>
            </dl>
          )}
          <TextField label="Payment date" type="date" value={actualDate} max={today} required onChange={(event) => setActualDate(event.target.value)} />
        </div>
      </ConfirmDialog>
      <ConfirmDialog open={Boolean(confirmation)} title="Confirm negative balance" confirmLabel="Confirm and pay" pending={pending} pendingLabel="Marking expenses as paid…" onCancel={cancel} onConfirm={confirm}>
        {confirmation && <NegativeBalances intro="Paying these expenses would leave this balance." balances={confirmation.balances} accounts={accounts} />}
      </ConfirmDialog>
      {stale && (
        <div className="basis-full">
          <FormFeedback error={feedback.errors.expense_ids[0]} />
          <div className="mt-3"><Button variant="secondary" onClick={() => window.location.assign(window.location.href)}>Review again</Button></div>
        </div>
      )}
    </>
  );
}
