import { useRef, useState } from 'react';
import { loadAll } from '../api/client.js';
import { useFocusInvalidField, useProtectedPage, useWrite } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import NegativeBalances from '../components/NegativeBalances.jsx';
import ProtectedPage from '../components/ProtectedPage.jsx';
import SelectField from '../components/SelectField.jsx';
import { link, panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';
import { accountsById } from '../finance/accounts.js';
import { toApiAmount } from '../finance/amount.js';
import { formatBrl, formatDate } from '../finance/format.js';
import { financialNavigation } from '../layouts/financialNavigation.js';

const path = '/transfers';
const api = '/api/transfers';

function TransferHistory({ history, accounts }) {
  return (
    <section className={panel} aria-labelledby="transfer-history">
      <h2 id="transfer-history" className="text-section font-semibold">Transfer history</h2>
      {history.items.length > 0 ? (
        <ul className="mt-2 divide-y divide-divider">
          {history.items.map((item) => (
            <li key={item.id} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
              <a className={`${link} min-w-0 wrap-anywhere`} href={`${path}/${item.id}`}>
                <span>{accounts[item.source_account_id]?.label} to {accounts[item.destination_account_id]?.label}</span>
              </a>
              <div className="sm:text-end">
                <p className="font-semibold tabular-nums">{formatBrl(item.amount)}</p>
                <p className="text-sm text-muted">{formatDate(item.operation_date)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-muted">{history.page === 1 ? 'No transfers have been recorded yet.' : 'There are no transfers on this page.'}</p>}
      {(history.page > 1 || history.has_more) && (
        <nav aria-label="History pages" className="mt-4 flex flex-wrap items-center gap-x-4 text-sm">
          {history.page > 1 && <a className={link} href={`?page=${history.page - 1}`}>Previous page</a>}
          <span>Page {history.page}</span>
          {history.has_more && <a className={link} href={`?page=${history.page + 1}`}>Next page</a>}
        </nav>
      )}
    </section>
  );
}

function TransferEditor({ mode, item, accounts, sessionContext, onAccessChange }) {
  const form = useRef(null);
  const { pending, feedback, confirmation, submit, confirm, cancel } = useWrite({
    sessionContext,
    onAccessChange,
    onSuccess: ({ data }) => window.location.assign(data ? `${path}/${data.id}` : path),
    failureText: 'We could not change the transfer. Try again.',
  });
  const [asking, setAsking] = useState(false);
  const accountChoices = Object.values(accounts).filter((account) => account.status === 'active');
  const archived = item && [item.source_account_id, item.destination_account_id].some((id) => accounts[id]?.status === 'archived');
  const error = (name) => feedback.errors?.[name]?.[0];
  const message = feedback.errors?.transfer?.[0] ?? feedback.message;
  useFocusInvalidField(form, feedback.errors, pending);

  function onSubmit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    body.amount = toApiAmount(body.amount);
    submit({ path: item ? `${api}/${item.id}` : api, method: item ? 'PATCH' : 'POST', body, idempotent: !item });
  }

  const dismiss = () => { cancel(); setAsking(false); };
  const deleteRequest = { path: `${api}/${item?.id}`, method: 'DELETE', body: { confirmed: true } };
  return (
    <>
      {mode === 'detail' ? (
        <section className={`max-w-2xl ${panel}`} aria-labelledby="transfer-amount">
          <h2 id="transfer-amount" className="text-page font-semibold tabular-nums">{formatBrl(item.amount)}</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            {[
              ['Source account', accounts[item.source_account_id]?.label],
              ['Destination account', accounts[item.destination_account_id]?.label],
              ['Transfer date', formatDate(item.operation_date)],
            ].map(([label, value]) => <div key={label} className="min-w-0 wrap-anywhere"><dt className="text-sm text-muted">{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {archived ? <p className="mt-5 text-muted">Reactivate the archived accounts to edit or delete this transfer.</p> : (
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <a className={link} href={`${path}/${item.id}/edit`}>Edit transfer</a>
              <button type="button" className="min-h-11 font-semibold text-danger underline" onClick={() => setAsking(true)}>Delete transfer</button>
            </div>
          )}
        </section>
      ) : archived ? <FormFeedback error="Reactivate the archived accounts to edit this transfer." /> : (
        <form ref={form} onSubmit={onSubmit} aria-busy={pending} className={`max-w-lg ${panel}`}>
          {accountChoices.length < 2 && <p className="mb-4 text-muted">You need two active <a className="text-accent underline" href="/accounts">accounts</a> to record a transfer.</p>}
          <fieldset disabled={pending || accountChoices.length < 2} className="grid gap-4">
            {[['source_account_id', 'Source account'], ['destination_account_id', 'Destination account']].map(([name, label]) => (
              <SelectField key={name} name={name} label={label} defaultValue={item?.[name] ?? ''} error={error(name)}>
                <option value="" disabled>Select an account</option>
                {accountChoices.map((account) => <option key={account.id} value={account.id}>{account.label}</option>)}
              </SelectField>
            ))}
            <TextField label="Amount (BRL)" name="amount" defaultValue={item?.amount.replace('.', ',')} inputMode="decimal" required error={error('amount')} />
            <TextField label="Transfer date" name="operation_date" defaultValue={item?.operation_date} type="date" required error={error('operation_date')} />
            <div><Button type="submit" pendingLabel={pending ? 'Saving…' : undefined}>{item ? 'Save changes' : 'Record transfer'}</Button></div>
          </fieldset>
          <FormFeedback error={asking ? undefined : message} pending={pending ? 'Saving transfer…' : undefined} />
        </form>
      )}
      <ConfirmDialog open={asking && !confirmation} title="Delete transfer?" variant="danger" confirmLabel="Delete transfer"
        pending={pending} pendingLabel="Deleting transfer…" error={asking ? message : undefined} onCancel={dismiss} onConfirm={() => submit(deleteRequest)}>
        Deleting this transfer removes its effect from both account balances.
      </ConfirmDialog>
      <ConfirmDialog open={Boolean(confirmation)} title="Confirm negative balance" variant={confirmation?.request.method === 'DELETE' ? 'danger' : 'primary'}
        confirmLabel={confirmation?.request.method === 'DELETE' ? 'Delete transfer' : 'Confirm transfer'}
        pending={pending} pendingLabel="Saving transfer…" onCancel={dismiss} onConfirm={confirm}>
        {confirmation && <NegativeBalances accounts={accounts} balances={confirmation.balances}
          intro={confirmation.request.method === 'DELETE' ? 'Deleting this transfer would leave these balances.' : 'Saving this transfer would leave these balances.'} />}
      </ConfirmDialog>
    </>
  );
}

export default function TransfersPage({ transferId, mode }) {
  const page = new URLSearchParams(window.location.search).get('page') || '1';
  const title = { list: 'Transfers', new: 'Record transfer', detail: 'Transfer details', edit: 'Edit transfer' }[mode];

  const [view, setView, retry] = useProtectedPage(async (signal) => {
    const transferPath = transferId ? `${api}/${transferId}` : `${api}?page=${encodeURIComponent(page)}`;
    const loaded = await loadAll(['/api/accounts', mode === 'new' ? null : transferPath], signal);
    if (loaded.status !== 'ready') return loaded;

    const [accountList, data] = loaded.data;
    const accounts = accountsById(accountList);
    const items = mode === 'list' ? data.items : data ? [data] : [];
    if (items.some((item) => !accounts[item.source_account_id] || !accounts[item.destination_account_id])) return { status: 'error' };

    return { status: 'ready', sessionContext: loaded.sessionContext, data, accounts };
  }, [mode, page, transferId]);

  const action = mode === 'list'
    ? <a className={link} href={`${path}/new`}>Record transfer</a>
    : <a className={link} href={mode === 'edit' ? `${path}/${transferId}` : path}>{mode === 'edit' ? 'Back to transfer details' : 'Back to transfers'}</a>;
  return (
    <ProtectedPage view={view} onRetry={retry} title={title} subject="transfers" notFound="This transfer could not be found." navigation={financialNavigation(path)} action={action}>
      {mode === 'list'
        ? <TransferHistory history={view.data} accounts={view.accounts} />
        : <TransferEditor mode={mode} item={view.data} accounts={view.accounts} sessionContext={view.sessionContext} onAccessChange={({ status, retryAfter }) => setView({ status, retryAfter })} />}
    </ProtectedPage>
  );
}
