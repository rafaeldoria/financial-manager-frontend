import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import SelectField from '../components/SelectField.jsx';
import TextField from '../components/TextField.jsx';
import { toApiAmount } from '../finance/amount.js';
import { loadProtectedResource, writeProtectedResource } from '../identity/protectedResource.js';
import { watchSessionChanges } from '../identity/session.js';
import SessionChangedFeedback from '../identity/SessionChangedFeedback.jsx';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';

const path = '/transfers';
const api = '/api/transfers';
const link = 'inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4';
const panel = 'rounded-panel border border-divider bg-surface p-4 sm:p-6';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function displayDate(date) {
  return date.split('-').reverse().join('/');
}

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
                <p className="font-semibold tabular-nums">{brl.format(item.amount)}</p>
                <p className="text-sm text-muted">{displayDate(item.operation_date)}</p>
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
  const dialog = useRef(null);
  const focusTarget = useRef(null);
  const cancel = useRef(null);
  const form = useRef(null);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [feedback, setFeedback] = useState({});
  const accountChoices = Object.values(accounts).filter((account) => account.status === 'active');
  const archived = item && [item.source_account_id, item.destination_account_id].some((id) => accounts[id]?.status === 'archived');

  useEffect(() => {
    if (!confirmation || pending) return;
    if (!dialog.current.open) dialog.current.showModal();
    cancel.current.focus();
  }, [confirmation, pending]);

  useEffect(() => {
    if (!pending && feedback.errors) {
      form.current?.querySelector('[aria-invalid="true"]')?.focus();
    }
  }, [feedback.errors, pending]);

  function closeConfirmation() {
    dialog.current.close();
    setConfirmation(null);
    requestAnimationFrame(() => {
      if (!dialog.current || dialog.current.open) return;
      const invalid = form.current?.querySelector('[aria-invalid="true"]');
      (invalid ?? focusTarget.current)?.focus();
    });
  }

  async function write(method, fields, balances) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setFeedback({});

    try {
      const body = balances ? { ...fields, confirmed_balances: balances } : fields;
      const result = await writeProtectedResource(item ? `${api}/${item.id}` : api, method, body, sessionContext);
      if (!dialog.current) return;

      if (result.status) {
        onAccessChange(result.status);
      } else if (result.negativeBalances) {
        setConfirmation({ method, fields, balances: result.negativeBalances });
      } else if (result.errors) {
        if (dialog.current.open) closeConfirmation();
        setFeedback({
          errors: result.errors,
          message: result.errors.transfer?.[0] ?? 'Check the transfer details and try again.',
        });
      } else if (method === 'DELETE') {
        window.location.assign(path);
      } else {
        window.location.assign(`${path}/${result.data.id}`);
      }
    } catch {
      if (!dialog.current) return;
      if (dialog.current.open) closeConfirmation();
      setFeedback({ message: 'We could not change the transfer. Try again.' });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    fields.amount = toApiAmount(fields.amount);
    void write(item ? 'PATCH' : 'POST', fields);
  }

  const error = (name) => feedback.errors?.[name]?.[0];
  const deleting = confirmation?.method === 'DELETE';
  const warning = Boolean(confirmation?.balances);
  return (
    <>
      {mode === 'detail' ? (
        <section className={`max-w-2xl ${panel}`} aria-labelledby="transfer-amount">
          <h2 id="transfer-amount" className="text-page font-semibold tabular-nums">{brl.format(item.amount)}</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            {[
              ['Source account', accounts[item.source_account_id]?.label],
              ['Destination account', accounts[item.destination_account_id]?.label],
              ['Transfer date', displayDate(item.operation_date)],
            ].map(([label, value]) => <div key={label} className="min-w-0 wrap-anywhere"><dt className="text-sm text-muted">{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {archived ? <p className="mt-5 text-muted">Reactivate the archived accounts to edit or delete this transfer.</p> : (
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <a className={link} href={`${path}/${item.id}/edit`}>Edit transfer</a>
              <button type="button" ref={focusTarget} className="min-h-11 font-semibold text-danger underline"
                onClick={() => { setFeedback({}); setConfirmation({ method: 'DELETE', fields: { confirmed: true } }); }}>Delete transfer</button>
            </div>
          )}
          <FormFeedback error={feedback.message} />
        </section>
      ) : archived ? <FormFeedback error="Reactivate the archived accounts to edit this transfer." /> : (
        <form ref={form} onSubmit={submit} aria-busy={pending} className={`max-w-lg ${panel}`}>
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
            <div><Button type="submit" ref={focusTarget} pendingLabel={pending ? 'Saving…' : undefined}>{item ? 'Save changes' : 'Record transfer'}</Button></div>
          </fieldset>
          <FormFeedback error={feedback.message} pending={pending ? 'Saving transfer…' : undefined} />
        </form>
      )}
      <dialog ref={dialog} aria-labelledby="transfer-dialog-title" aria-describedby="transfer-dialog-description"
        onCancel={(event) => {
          event.preventDefault();
          if (!pending) closeConfirmation();
        }}
        className={`m-auto w-[calc(100%-2rem)] max-w-md text-ink shadow-xl backdrop:bg-scrim/40 ${panel}`}>
        <h2 id="transfer-dialog-title" className="text-section font-semibold">{warning ? 'Confirm negative balance' : 'Delete transfer?'}</h2>
        <div id="transfer-dialog-description" className="mt-3 text-muted" aria-live="polite">
          {warning ? <>
            <p>{deleting ? 'Deleting this transfer would leave these balances.' : 'Saving this transfer would leave these balances.'}</p>
            <ul className="mt-2 grid gap-1">
              {Object.entries(confirmation.balances).map(([id, balance]) => (
                <li key={id} className="wrap-anywhere">{accounts[id]?.label} <strong className="tabular-nums text-warning">{brl.format(balance)}</strong></li>
              ))}
            </ul>
          </> : <p>Deleting this transfer removes its effect from both account balances.</p>}
        </div>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (confirmation) void write(confirmation.method, confirmation.fields, confirmation.balances);
        }}>
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <Button ref={cancel} variant="secondary" disabled={pending} onClick={closeConfirmation}>Cancel</Button>
            <Button type="submit" variant={deleting ? 'danger' : 'primary'} pendingLabel={pending ? 'Saving…' : undefined}>
              {deleting ? 'Delete transfer' : 'Confirm transfer'}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export default function TransfersPage({ transferId, mode }) {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const page = new URLSearchParams(window.location.search).get('page') || '1';
  const title = { list: 'Transfers', new: 'Record transfer', detail: 'Transfer details', edit: 'Edit transfer' }[mode];

  useEffect(() => {
    const controller = new AbortController();
    const stopWatching = watchSessionChanges(() => {
      controller.abort();
      setView({ status: 'session-changed' });
    });
    const transferPath = transferId ? `${api}/${transferId}` : `${api}?page=${encodeURIComponent(page)}`;
    Promise.all([
      loadProtectedResource('/api/accounts', controller.signal),
      mode === 'new' ? null : loadProtectedResource(transferPath, controller.signal),
    ]).then(([accounts, transfers]) => {
      if (controller.signal.aborted) return;
      if (accounts.status !== 'ready') setView(accounts);
      else if (transfers && transfers.status !== 'ready') setView(transfers);
      else if (transfers && transfers.sessionContext !== accounts.sessionContext) setView({ status: 'session-changed' });
      else {
        const nameCounts = new Map();
        for (const account of accounts.data) {
          nameCounts.set(account.name, (nameCounts.get(account.name) ?? 0) + 1);
        }
        const byId = Object.fromEntries(accounts.data.map((account) => [
          account.id, { ...account, label: nameCounts.get(account.name) > 1 ? `${account.name} (#${account.id})` : account.name },
        ]));
        const items = mode === 'list' ? transfers.data.items : transfers ? [transfers.data] : [];
        if (items.some((item) => !byId[item.source_account_id] || !byId[item.destination_account_id])) {
          setView({ status: 'error' });
          return;
        }
        setView({ status: 'ready', sessionContext: accounts.sessionContext, data: transfers?.data, accounts: byId });
      }
    }).catch(() => {
      if (!controller.signal.aborted) setView({ status: 'error' });
    });
    return () => {
      controller.abort();
      stopWatching();
    };
  }, [attempt, mode, page, transferId]);

  if (view.status === 'signed-out') {
    return <PublicLayout title={title}><p className="text-muted">Sign in to manage transfers.</p><a className={link} href="/login">Sign in</a></PublicLayout>;
  }

  const action = mode === 'list'
    ? <a className={link} href={`${path}/new`}>Record transfer</a>
    : <a className={link} href={mode === 'edit' ? `${path}/${transferId}` : path}>{mode === 'edit' ? 'Back to transfer details' : 'Back to transfers'}</a>;
  return (
    <AuthenticatedLayout title={title} navigation={financialNavigation(path)} action={action}>
      {view.status === 'loading' && <p role="status" className="text-muted">Loading transfers…</p>}
      {view.status === 'unverified' && <p role="status" className="text-muted">A verified email is required to manage transfers.</p>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {view.status === 'not-found' && <FormFeedback error="This transfer could not be found." />}
      {view.status === 'error' && <>
        <FormFeedback error="We could not load transfers." />
        <div className="mt-4"><Button variant="secondary" onClick={() => {
          setView({ status: 'loading' });
          setAttempt((previous) => previous + 1);
        }}>Try again</Button></div>
      </>}
      {view.status === 'ready' && (mode === 'list' ? <TransferHistory history={view.data} accounts={view.accounts} /> :
        <TransferEditor mode={mode} item={view.data} accounts={view.accounts} sessionContext={view.sessionContext}
          onAccessChange={(status) => setView({ status })} />)}
    </AuthenticatedLayout>
  );
}
