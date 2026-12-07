import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import SessionChangedFeedback from '../identity/SessionChangedFeedback.jsx';
import { watchSessionChanges } from '../identity/session.js';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';
import AccountForm from './AccountForm.jsx';
import { changeAccountStatus, deleteAccount, loadAccounts } from './accountsApi.js';

const navigation = financialNavigation('/accounts');
const linkStyle = 'font-semibold text-accent underline underline-offset-4';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function AccountList({ accounts, sessionContext, onDelete, onUpdate, onAccessChange }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const headingRef = useRef(null);
  const [target, setTarget] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const action = target?.action ?? 'delete';
  const verb = { delete: 'Delete', archive: 'Archive', reactivate: 'Reactivate' }[action];
  const message = { delete: 'will be permanently deleted.', archive: 'will be archived and its history will be retained.', reactivate: 'will be available for new entries.' }[action];

  function openDialog(account, action) {
    // Commit the account name before the dialog moves focus and announces its description.
    flushSync(() => {
      setTarget({ ...account, action });
      setError('');
      setSuccess('');
    });
    dialogRef.current.showModal();
    cancelRef.current.focus();
  }

  async function confirmChange(event) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError('');
    try {
      const result = action === 'delete' ? await deleteAccount(target.id, sessionContext) : await changeAccountStatus(target.id, action, sessionContext);
      if (!dialogRef.current) return;
      if (result.status) {
        dialogRef.current.close();
        onAccessChange(result.status);
      } else if (result.deleted) {
        dialogRef.current.close();
        headingRef.current.focus();
        onDelete(target.id);
        setSuccess('Account deleted.');
      } else if (result.account) {
        dialogRef.current.close();
        headingRef.current.focus();
        onUpdate(result.account);
        setSuccess(action === 'archive' ? 'Account archived.' : 'Account reactivated.');
      } else {
        setError(result.message);
      }
    } catch {
      setError(`We could not ${action} the account. Try again.`);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="account-list-title" className="min-w-0 self-start rounded-panel border border-divider bg-surface p-4 sm:p-6">
      <h2 ref={headingRef} tabIndex={-1} id="account-list-title" className="mb-4 text-section font-semibold">Your accounts</h2>
      {accounts.length === 0 ? (
        <p className="text-muted">You have no accounts yet. Create an account to see its current balance here.</p>
      ) : (
        <table aria-labelledby="account-list-title" className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-divider text-muted">
              <th scope="col" className="py-2 pe-2 text-start font-medium">Account</th>
              <th scope="col" className="w-44 py-2 text-end font-medium sm:w-3/5">Current balance</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map(({ id, name, current_balance, status, can_archive }) => (
              <tr key={id} className="border-b border-divider last:border-0">
                <th scope="row" className="wrap-anywhere py-3 pe-2 text-start font-medium">
                  {name}
                  <p className="text-sm font-normal text-muted">{status === 'archived' ? 'Archived' : 'Active'}</p>
                  <div className="flex flex-wrap items-center gap-x-3">
                    <a className={`${linkStyle} inline-flex min-h-11 items-center`} aria-label={`Edit ${name}`} href={`/accounts/${id}/edit`}>Edit</a>
                    <button
                      type="button"
                      className="min-h-11 font-semibold text-danger underline underline-offset-4"
                      aria-label={`Delete ${name}`}
                      onClick={() => openDialog({ id, name }, 'delete')}
                    >
                      Delete
                    </button>
                    {(can_archive || status === 'archived') && <button type="button"
                      className={linkStyle + ' min-h-11'}
                      aria-label={`${status === 'archived' ? 'Reactivate' : 'Archive'} ${name}`}
                      onClick={() => openDialog({ id, name }, status === 'archived' ? 'reactivate' : 'archive')}>
                      {status === 'archived' ? 'Reactivate' : 'Archive'}
                    </button>}
                  </div>
                </th>
                <td className="py-3 text-end font-semibold whitespace-nowrap tabular-nums">{brl.format(current_balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <FormFeedback success={success} />
      <dialog
        ref={dialogRef}
        aria-labelledby="delete-account-title"
        aria-describedby="delete-account-description"
        onCancel={(event) => { if (pending) event.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-panel border border-divider bg-surface p-4 text-ink shadow-xl backdrop:bg-scrim/40 sm:p-6"
      >
        <h2 id="delete-account-title" className="text-section font-semibold">{verb} account?</h2>
        <p id="delete-account-description" className="mt-3 wrap-anywhere text-muted">
          <strong className="text-ink">{target?.name}</strong> {message}
        </p>
        <form onSubmit={confirmChange}>
          <FormFeedback error={error} pending={pending ? 'Updating accounts…' : undefined} />
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Button ref={cancelRef} variant="secondary" disabled={pending} onClick={() => dialogRef.current.close()}>Cancel</Button>
            <Button type="submit" variant={action === 'delete' ? 'danger' : 'primary'} disabled={pending}>
              {verb} account
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

export default function AccountsPage({ accountId }) {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const stopWatching = watchSessionChanges(() => {
      controller.abort();
      setView({ status: 'session-changed' });
    });

    loadAccounts(accountId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setView(result);
    }).catch(() => {
      if (!controller.signal.aborted) setView({ status: 'error' });
    });
    return () => {
      controller.abort();
      stopWatching();
    };
  }, [accountId, attempt]);

  function retry() {
    setView({ status: 'loading' });
    setAttempt((previous) => previous + 1);
  }

  if (view.status === 'signed-out') {
    return (
      <PublicLayout title="Accounts">
        <p className="text-muted">Sign in to manage your accounts.</p>
        <a className="mt-4 inline-block font-semibold text-accent underline" href="/login">Sign in</a>
      </PublicLayout>
    );
  }

  const backLink = accountId && <a className={linkStyle} href="/accounts">Back to accounts</a>;

  return (
    <AuthenticatedLayout title={accountId ? 'Edit account' : 'Accounts'} navigation={navigation} action={backLink}>
      {view.status === 'loading' && (
        <p role="status" className="text-muted">{accountId ? 'Loading account…' : 'Loading your accounts…'}</p>
      )}
      {view.status === 'error' && (
        <>
          <FormFeedback error={accountId ? 'We could not load this account.' : 'We could not load your accounts.'} />
          <div className="mt-4"><Button variant="secondary" onClick={retry}>Try again</Button></div>
        </>
      )}
      {view.status === 'unverified' && <p role="status" className="text-muted">A verified email address is required to manage accounts.</p>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {view.status === 'not-found' && <FormFeedback error="This account could not be found." />}
      {view.status === 'ready' && accountId && (
        <div className="max-w-md">
          <AccountForm
            account={view.data}
            sessionContext={view.sessionContext}
            onSave={(account) => setView((current) => current.status === 'ready' ? { ...current, data: account } : current)}
            onAccessChange={(status) => setView({ status })}
          />
        </div>
      )}
      {view.status === 'ready' && !accountId && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-6">
          <AccountForm
            sessionContext={view.sessionContext}
            onSave={(account) => setView((current) => current.status === 'ready' ? { ...current, data: [account, ...current.data] } : current)}
            onAccessChange={(status) => setView({ status })}
          />
          <AccountList
            accounts={view.data}
            sessionContext={view.sessionContext}
            onUpdate={(account) => setView((current) => current.status === 'ready' ? { ...current, data: current.data.map((item) => item.id === account.id ? account : item) } : current)}
            onDelete={(id) => setView((current) => current.status === 'ready' ? { ...current, data: current.data.filter((account) => account.id !== id) } : current)}
            onAccessChange={(status) => setView({ status })}
          />
        </div>
      )}
    </AuthenticatedLayout>
  );
}
