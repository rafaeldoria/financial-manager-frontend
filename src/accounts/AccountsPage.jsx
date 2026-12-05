import { useEffect, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';
import AccountForm from './AccountForm.jsx';
import { listAccounts } from './accountsApi.js';

const navigation = financialNavigation('/accounts');
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function AccountList({ accounts }) {
  return (
    <section aria-labelledby="account-list-title" className="min-w-0 self-start rounded-panel border border-divider bg-surface p-4 sm:p-6">
      <h2 id="account-list-title" className="mb-4 text-section font-semibold">Your accounts</h2>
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
            {accounts.map(({ id, name, current_balance }) => (
              <tr key={id} className="border-b border-divider last:border-0">
                <th scope="row" className="wrap-anywhere py-3 pe-2 text-start font-medium">{name}</th>
                <td className="py-3 text-end font-semibold whitespace-nowrap tabular-nums">{brl.format(current_balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function AccountsPage() {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listAccounts(controller.signal).then((result) => {
      if (!controller.signal.aborted) setView(result);
    }).catch(() => {
      if (!controller.signal.aborted) setView({ status: 'error' });
    });
    return () => controller.abort();
  }, [attempt]);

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

  return (
    <AuthenticatedLayout title="Accounts" navigation={navigation}>
      {view.status === 'loading' && <p role="status" className="text-muted">Loading your accounts…</p>}
      {view.status === 'error' && (
        <>
          <FormFeedback error="We could not load your accounts." />
          <div className="mt-4"><Button variant="secondary" onClick={retry}>Try again</Button></div>
        </>
      )}
      {view.status === 'unverified' && <p role="status" className="text-muted">A verified email address is required to manage accounts.</p>}
      {view.status === 'ready' && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-6">
          <AccountForm
            onCreate={(account) => setView((current) => ({ ...current, accounts: [account, ...current.accounts] }))}
            onAccessChange={(status) => setView({ status })}
          />
          <AccountList accounts={view.accounts} />
        </div>
      )}
    </AuthenticatedLayout>
  );
}
