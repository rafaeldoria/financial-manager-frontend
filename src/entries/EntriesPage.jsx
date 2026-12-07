import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import SessionChangedFeedback from '../identity/SessionChangedFeedback.jsx';
import { watchSessionChanges } from '../identity/session.js';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';
import EntryForm from './EntryForm.jsx';
import { loadProtectedResource, writeProtectedResource } from '../identity/protectedResource.js';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4';
const panel = 'rounded-panel border border-divider bg-surface p-4 sm:p-6';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dueLabels = { overdue: 'Overdue', today: 'Due today', future: 'Future' };

function date(value) {
  return value.split('-').reverse().join('/');
}

function statusLabel(entry, options) {
  return entry.status === options.settled ? options.settledLabel : `Pending · ${dueLabels[entry.due]}`;
}

function History({ options, data, accountNames, categoryNames }) {
  return (
    <section className={panel} aria-labelledby="entry-history">
      <h2 id="entry-history" className="text-section font-semibold">{options.type === 'expense' ? 'Expense' : 'Income'} history</h2>
      {data.items.length ? (
        <ul className="mt-2 divide-y divide-divider">
          {data.items.map((entry) => (
            <li key={entry.id} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
              <div className="min-w-0 wrap-anywhere">
                <a className={link} href={`${options.path}/${entry.id}`}>{entry.description}</a>
                <p className="text-sm text-muted">{accountNames[entry.account_id]} · {categoryNames[entry.category_id]}</p>
              </div>
              <div className="sm:text-end">
                <p className="font-semibold tabular-nums">{brl.format(entry.amount)}</p>
                <p className="text-sm text-muted">{statusLabel(entry, options)} · {date(entry.actual_date ?? entry.expected_date)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-muted">{data.page === 1 ? options.empty : 'There are no entries on this page.'}</p>}
      {(data.page > 1 || data.has_more) && (
        <nav aria-label="History pages" className="mt-4 flex flex-wrap items-center gap-x-4 text-sm">
          {data.page > 1 && <a className={link} href={`?page=${data.page - 1}`}>Previous page</a>}
          <span>Page {data.page}</span>
          {data.has_more && <a className={link} href={`?page=${data.page + 1}`}>Next page</a>}
        </nav>
      )}
    </section>
  );
}

function EntryDetails({ options, entry, account, category, sessionContext, onAccessChange }) {
  const dialog = useRef(null);
  const cancel = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const archived = account?.status === 'archived';

  async function deleteEntry(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const result = await writeProtectedResource(`/api${options.path}/${entry.id}`, 'DELETE', { confirmed: true }, sessionContext);
      if (!dialog.current) return;

      if (result.status) {
        onAccessChange(result.status);
      } else if (result.errors) {
        setError(Object.values(result.errors)[0][0]);
      } else {
        window.location.assign(options.path);
      }
    } catch {
      if (dialog.current) setError(`We could not delete the ${options.name}. Try again.`);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className={`max-w-2xl ${panel}`} aria-labelledby="entry-description">
      <h2 id="entry-description" className="wrap-anywhere text-section font-semibold">{entry.description}</h2>
      <p className="mt-2 text-page font-semibold tabular-nums">{brl.format(entry.amount)}</p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        {[
          ['Status', statusLabel(entry, options)], ['Account', account?.name], ['Category', category?.name],
          [`Expected ${options.dateKind} date`, date(entry.expected_date)], [`Actual ${options.dateKind} date`, entry.actual_date ? date(entry.actual_date) : 'Pending'],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 wrap-anywhere"><dt className="text-sm text-muted">{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {archived ? (
        <p className="mt-5 text-muted">Reactivate the account to edit or delete this {options.name}.</p>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <a className={link} href={`${options.path}/${entry.id}/edit`}>{entry.status === 'pending' ? `Edit or record ${options.dateKind}` : `Edit ${options.name}`}</a>
          <button type="button" className="min-h-11 font-semibold text-danger underline" onClick={() => {
            setError('');
            dialog.current.showModal();
            cancel.current.focus();
          }}>Delete {options.name}</button>
        </div>
      )}
      <dialog ref={dialog} aria-labelledby="confirm-delete-entry" aria-describedby="confirm-delete-description"
        onCancel={(event) => { if (pending) event.preventDefault(); }}
        className={`m-auto w-[calc(100%-2rem)] max-w-md text-ink shadow-xl backdrop:bg-scrim/40 ${panel}`}>
        <h2 id="confirm-delete-entry" className="text-section font-semibold">Delete {options.name}?</h2>
        <p id="confirm-delete-description" className="mt-3 wrap-anywhere text-muted">{entry.description} will be permanently deleted.</p>
        <form onSubmit={deleteEntry}>
          <FormFeedback error={error} pending={pending ? `Deleting ${options.name}…` : undefined} />
          <div className="mt-4 flex flex-wrap justify-end gap-3">
            <Button ref={cancel} variant="secondary" disabled={pending} onClick={() => dialog.current.close()}>Cancel</Button>
            <Button type="submit" variant="danger" disabled={pending}>Delete {options.name}</Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

export default function EntriesPage({ options, entryId, mode }) {
  const { path, title: sectionTitle, name, type } = options;
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const page = new URLSearchParams(window.location.search).get('page') || '1';
  const title = { list: sectionTitle, new: `Record ${name}`, detail: `${sectionTitle === 'Expenses' ? 'Expense' : sectionTitle} details`, edit: `Edit ${name}` }[mode];

  useEffect(() => {
    const controller = new AbortController();
    const stopWatching = watchSessionChanges(() => {
      controller.abort();
      setView({ status: 'session-changed' });
    });
    const entryPath = entryId ? `/api${path}/${entryId}` : `/api${path}?page=${encodeURIComponent(page)}`;
    Promise.all([
      mode === 'new' ? null : loadProtectedResource(entryPath, controller.signal),
      loadProtectedResource('/api/accounts', controller.signal),
      loadProtectedResource('/api/categories', controller.signal),
    ]).then((results) => {
      if (controller.signal.aborted) return;
      const [entries, accounts, categories] = results;
      const responses = results.filter(Boolean);
      const access = responses.find((result) => result.status !== 'ready');
      if (access) setView(access);
      else if (responses.some((result) => result.sessionContext !== accounts.sessionContext)) setView({ status: 'session-changed' });
      else setView({ status: 'ready', data: entries?.data, sessionContext: accounts.sessionContext, accounts: accounts.data, categories: categories.data.filter((category) => category.type === type) });
    }).catch(() => {
      if (!controller.signal.aborted) setView({ status: 'error' });
    });
    return () => {
      controller.abort();
      stopWatching();
    };
  }, [attempt, entryId, mode, page, path, type]);

  if (view.status === 'signed-out') {
    return <PublicLayout title={title}><p className="text-muted">Sign in to manage {sectionTitle.toLowerCase()}.</p><a className={link} href="/login">Sign in</a></PublicLayout>;
  }

  function onAccessChange(status) {
    setView({ status });
  }

  const action = mode === 'list'
    ? <a className={link} href={`${path}/new`}>Record {name}</a>
    : <a className={link} href={mode === 'edit' ? `${path}/${entryId}` : path}>{mode === 'edit' ? `Back to ${name} details` : `Back to ${sectionTitle.toLowerCase()}`}</a>;
  const account = view.accounts?.find(({ id }) => id === view.data?.account_id);
  return (
    <AuthenticatedLayout title={title} navigation={financialNavigation(path)} action={action}>
      {view.status === 'loading' && <p role="status" className="text-muted">Loading {sectionTitle.toLowerCase()}…</p>}
      {view.status === 'unverified' && <p role="status" className="text-muted">A verified email is required to manage {sectionTitle.toLowerCase()}.</p>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {view.status === 'not-found' && <FormFeedback error={`This ${name} could not be found.`} />}
      {view.status === 'error' && <>
        <FormFeedback error={`We could not load ${sectionTitle.toLowerCase()}.`} />
        <div className="mt-4"><Button variant="secondary" onClick={() => {
          setView({ status: 'loading' });
          setAttempt((previous) => previous + 1);
        }}>Try again</Button></div>
      </>}
      {view.status === 'ready' && mode === 'list' && <History options={options} data={view.data}
        accountNames={Object.fromEntries(view.accounts.map(({ id, name }) => [id, name]))}
        categoryNames={Object.fromEntries(view.categories.map(({ id, name }) => [id, name]))} />}
      {view.status === 'ready' && mode === 'detail' && <EntryDetails options={options} entry={view.data} account={account}
        category={view.categories.find(({ id }) => id === view.data.category_id)}
        sessionContext={view.sessionContext} onAccessChange={onAccessChange} />}
      {view.status === 'ready' && (mode === 'new' || mode === 'edit') && (
        mode === 'edit' && account?.status === 'archived'
          ? <FormFeedback error={`Reactivate the account to edit this ${name}.`} />
          : <EntryForm options={options} entry={mode === 'edit' ? view.data : undefined} accounts={view.accounts} categories={view.categories}
            sessionContext={view.sessionContext} onAccessChange={onAccessChange} />
      )}
    </AuthenticatedLayout>
  );
}
