import { useRef, useState } from 'react';
import { apiRequest, errorMessage, isAccessStatus, loadOne, rateLimitMessage } from '../api/client.js';
import { useGuardedAction, useProtectedPage } from '../api/hooks.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import ProtectedPage from '../components/ProtectedPage.jsx';
import { link, panel } from '../components/styles.js';
import { formatBrl } from '../finance/format.js';
import { financialNavigation } from '../layouts/financialNavigation.js';
import AccountForm from './AccountForm.jsx';

const navigation = financialNavigation('/accounts');

function failureMessage(result, action) {
  if (result.status === 'rate-limited') return rateLimitMessage(result);
  if (result.status === 'not-found') return 'This account is no longer available. Reload the page to refresh your accounts.';
  return result.errors?.account?.[0] ?? `The account could not be ${action === 'delete' ? 'deleted' : `${action}d`}.`;
}

function AccountList({ accounts, sessionContext, onDelete, onUpdate, onAccessChange }) {
  const headingRef = useRef(null);
  const [target, setTarget] = useState(null);
  const [pending, run] = useGuardedAction();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function ask(next) {
    setError('');
    setSuccess('');
    setTarget(next);
  }

  const action = target?.action ?? 'delete';
  const verb = { delete: 'Delete', archive: 'Archive', reactivate: 'Reactivate' }[action];
  const message = { delete: 'will be permanently deleted.', archive: 'will be archived and its history will be retained.', reactivate: 'will be available for new entries.' }[action];

  function confirmChange() {
    void run(async () => {
      setError('');
      try {
        const path = `/api/accounts/${target.id}`;
        const result = action === 'delete'
          ? await apiRequest(path, { method: 'DELETE', sessionContext })
          : await apiRequest(`${path}/${action}`, { method: 'POST', sessionContext });
        if (!result.ok && isAccessStatus(result.status)) {
          setTarget(null);
          onAccessChange(result);
        } else if (result.ok) {
          setTarget(null);
          requestAnimationFrame(() => headingRef.current?.focus());
          if (action === 'delete') onDelete(target.id);
          else onUpdate(result.data);
          setSuccess({ delete: 'Account deleted.', archive: 'Account archived.', reactivate: 'Account reactivated.' }[action]);
        } else {
          setError(failureMessage(result, action));
        }
      } catch (error) {
        setError(errorMessage(error, `We could not ${action} the account. Try again.`));
      }
    });
  }

  return (
    <section aria-labelledby="account-list-title" className={`min-w-0 self-start ${panel}`}>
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
                    <a className={link} aria-label={`Edit ${name}`} href={`/accounts/${id}/edit`}>Edit</a>
                    <button
                      type="button"
                      className="min-h-11 font-semibold text-danger underline underline-offset-4"
                      aria-label={`Delete ${name}`}
                      onClick={() => ask({ id, name, action: 'delete' })}
                    >
                      Delete
                    </button>
                    {(can_archive || status === 'archived') && <button type="button"
                      className={link}
                      aria-label={`${status === 'archived' ? 'Reactivate' : 'Archive'} ${name}`}
                      onClick={() => ask({ id, name, action: status === 'archived' ? 'reactivate' : 'archive' })}>
                      {status === 'archived' ? 'Reactivate' : 'Archive'}
                    </button>}
                  </div>
                </th>
                <td className="py-3 text-end font-semibold whitespace-nowrap tabular-nums">{formatBrl(current_balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <FormFeedback success={success} />
      <ConfirmDialog open={Boolean(target)} title={`${verb} account?`} variant={action === 'delete' ? 'danger' : 'primary'} confirmLabel={`${verb} account`}
        pending={pending} pendingLabel="Updating accounts…" error={error} onCancel={() => setTarget(null)} onConfirm={confirmChange}>
        <strong className="text-ink">{target?.name}</strong> {message}
      </ConfirmDialog>
    </section>
  );
}

export default function AccountsPage({ accountId }) {
  const [view, setView, retry] = useProtectedPage((signal) => loadOne(accountId ? `/api/accounts/${accountId}` : '/api/accounts', signal), [accountId]);
  const update = (change) => setView((current) => (current.status === 'ready' ? { ...current, data: change(current.data) } : current));
  const blocked = ({ status, retryAfter }) => setView({ status, retryAfter });

  return (
    <ProtectedPage
      view={view}
      onRetry={retry}
      title={accountId ? 'Edit account' : 'Accounts'}
      subject={accountId ? 'this account' : 'your accounts'}
      notFound="This account could not be found."
      navigation={navigation}
      action={accountId && <a className={link} href="/accounts">Back to accounts</a>}
    >
      {accountId ? (
        <div className="max-w-md">
          <AccountForm account={view.data} sessionContext={view.sessionContext} onSave={(account) => update(() => account)} onAccessChange={blocked} />
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-6">
          <AccountForm sessionContext={view.sessionContext} onSave={(account) => update((accounts) => [account, ...accounts])} onAccessChange={blocked} />
          <AccountList
            accounts={view.data}
            sessionContext={view.sessionContext}
            onUpdate={(account) => update((accounts) => accounts.map((item) => (item.id === account.id ? account : item)))}
            onDelete={(id) => update((accounts) => accounts.filter((account) => account.id !== id))}
            onAccessChange={blocked}
          />
        </div>
      )}
    </ProtectedPage>
  );
}
