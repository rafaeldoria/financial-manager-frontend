import { useState } from 'react';
import { apiRequest, failedView, loadAll } from '../api/client.js';
import { useProtectedPage, useWrite } from '../api/hooks.js';
import FormFeedback from '../components/FormFeedback.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { readPageSize } from '../components/pageSize.js';
import NegativeBalances from '../components/NegativeBalances.jsx';
import ProtectedPage from '../components/ProtectedPage.jsx';
import { link, panel } from '../components/styles.js';
import { accountsById } from '../finance/accounts.js';
import { formatBrl, formatDate } from '../finance/format.js';
import { financialNavigation } from '../layouts/financialNavigation.js';
import EntryForm from './EntryForm.jsx';
import ExpenseFilters from './ExpenseFilters.jsx';
import { expenseQuery, readExpenseFilters, readPage, unfilteredQuery } from './expenseQuery.js';
import { paymentMethodLabel } from './paymentMethods.js';
import RepeatExpenseDialog from './RepeatExpenseDialog.jsx';

const dueLabels = { overdue: 'Overdue', today: 'Due today', future: 'Future' };

function statusLabel(entry, options) {
  return entry.status === options.settled ? options.settledLabel : `Pending · ${dueLabels[entry.due]}`;
}

function History({ options, data, accounts, categories, pageQuery, filtered, clearHref }) {
  const empty = filtered ? 'No expenses match these filters.' : options.empty;

  return (
    <section className={panel} aria-labelledby="entry-history">
      <h2 id="entry-history" className="text-section font-semibold">{options.type === 'expense' ? 'Expense' : 'Income'} history</h2>
      {data.items.length ? (
        <ul className="mt-2 divide-y divide-divider">
          {data.items.map((entry) => (
            <li key={entry.id} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
              <div className="min-w-0 wrap-anywhere">
                <a className={link} href={`${options.path}/${entry.id}`}>{entry.description}</a>
                <p className="text-sm text-muted">{accounts[entry.account_id]?.name} · {categories[entry.category_id]?.name}{entry.purchase_date && ` · Purchased ${formatDate(entry.purchase_date)}`}</p>
              </div>
              <div className="sm:text-end">
                <p className="font-semibold tabular-nums">{formatBrl(entry.amount)}</p>
                <p className="text-sm text-muted">{statusLabel(entry, options)} · {formatDate(entry.actual_date ?? entry.expected_date)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-muted">
          {data.page === 1 ? empty : 'There are no entries on this page.'}
          {filtered && <> <a className={link} href={clearHref}>Clear filters</a></>}
        </p>
      )}
      {(data.page > 1 || data.has_more) && (
        <nav aria-label="History pages" className="mt-4 flex flex-wrap items-center gap-x-4 text-sm">
          {data.page > 1 && <a className={link} href={`?${pageQuery(data.page - 1)}`}>Previous page</a>}
          <span>Page {data.page}</span>
          {data.has_more && <a className={link} href={`?${pageQuery(data.page + 1)}`}>Next page</a>}
        </nav>
      )}
    </section>
  );
}

function EntryDetails({ options, entry, accounts, categories, sessionContext, onAccessChange }) {
  const [asking, setAsking] = useState(false);
  const [repeating, setRepeating] = useState(false);
  const { pending, feedback, confirmation, submit, confirm, cancel } = useWrite({
    sessionContext,
    onAccessChange,
    onSuccess: () => window.location.assign(options.path),
    failureText: `We could not delete the ${options.name}. Try again.`,
  });
  const account = accounts[entry.account_id];
  const repeatable = options.type === 'expense' && entry.payment_method === 'credit_card' && account?.status !== 'archived';
  const request = { path: `/api${options.path}/${entry.id}`, method: 'DELETE', body: { confirmed: true } };
  const error = feedback.errors ? Object.values(feedback.errors)[0]?.[0] ?? feedback.message : feedback.message;
  const dismiss = () => { cancel(); setAsking(false); };

  return (
    <section className={`max-w-2xl ${panel}`} aria-labelledby="entry-description">
      <h2 id="entry-description" className="wrap-anywhere text-section font-semibold">{entry.description}</h2>
      <p className="mt-2 text-page font-semibold tabular-nums">{formatBrl(entry.amount)}</p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        {[
          ['Status', statusLabel(entry, options)], ['Account', account?.name], ['Category', categories[entry.category_id]?.name],
          ...(options.type === 'expense' ? [['Payment method', paymentMethodLabel(entry)]] : []),
          [`Expected ${options.dateKind} date`, formatDate(entry.expected_date)], [`Actual ${options.dateKind} date`, entry.actual_date ? formatDate(entry.actual_date) : 'Pending'],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 wrap-anywhere"><dt className="text-sm text-muted">{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {account?.status === 'archived' ? (
        <p className="mt-5 text-muted">Reactivate the account to edit or delete this {options.name}.</p>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <a className={link} href={`${options.path}/${entry.id}/edit`}>{entry.status === 'pending' ? `Edit or record ${options.dateKind}` : `Edit ${options.name}`}</a>
          {repeatable && <button type="button" className={link} onClick={() => setRepeating(true)}>Repeat expense</button>}
          <button type="button" className="min-h-11 font-semibold text-danger underline" onClick={() => setAsking(true)}>Delete {options.name}</button>
        </div>
      )}
      {repeatable && <RepeatExpenseDialog open={repeating} entry={entry} sessionContext={sessionContext} onAccessChange={onAccessChange} onClose={() => setRepeating(false)} />}
      <ConfirmDialog open={asking && !confirmation} title={`Delete ${options.name}?`} variant="danger" confirmLabel={`Delete ${options.name}`}
        pending={pending} pendingLabel={`Deleting ${options.name}…`} error={error} onCancel={dismiss} onConfirm={() => submit(request)}>
        {entry.description} will be permanently deleted.
      </ConfirmDialog>
      <ConfirmDialog open={Boolean(confirmation)} title="Confirm negative balance" variant="danger" confirmLabel={`Delete ${options.name}`}
        pending={pending} pendingLabel={`Deleting ${options.name}…`} onCancel={dismiss} onConfirm={confirm}>
        {confirmation && <NegativeBalances intro={`Deleting this ${options.name} would leave these balances.`} balances={confirmation.balances} accounts={accounts} />}
      </ConfirmDialog>
    </section>
  );
}

export default function EntriesPage({ options, entryId, mode }) {
  const { path, title: sectionTitle, name, type } = options;
  const params = new URLSearchParams(window.location.search);
  // Only the expense list has filters and a page size; income keeps asking for a page alone.
  const filtering = mode === 'list' && type === 'expense';
  const page = filtering ? readPage(params) : params.get('page') || '1';
  const filters = filtering ? readExpenseFilters(params) : {};
  const perPage = filtering ? readPageSize(params) : null;
  const pageQuery = (number) => (filtering ? expenseQuery(filters, perPage, number) : `page=${encodeURIComponent(number)}`);
  const listQuery = pageQuery(page);
  const subject = sectionTitle.toLowerCase();
  const title = { list: sectionTitle, new: `Record ${name}`, detail: `${sectionTitle === 'Expenses' ? 'Expense' : sectionTitle} details`, edit: `Edit ${name}` }[mode];

  const [view, setView, retry] = useProtectedPage(async (signal) => {
    const entryPath = entryId ? `/api${path}/${entryId}` : `/api${path}?${listQuery}`;
    // A refused filter must leave the form to correct it, so the filtered list is read apart from the rest.
    const [loaded, list] = await Promise.all([
      loadAll([mode === 'new' || filtering ? null : entryPath, '/api/accounts', '/api/categories'], signal),
      filtering ? apiRequest(entryPath, { signal }) : null,
    ]);
    if (loaded.status !== 'ready') return loaded;
    if (list && !list.ok && list.status !== 'invalid') return failedView(list);
    if (list?.ok && list.sessionContext !== loaded.sessionContext) return { status: 'session-changed' };

    const [entry, accounts, categories] = loaded.data;
    const ofType = categories.filter((category) => category.type === type);
    return {
      status: 'ready',
      sessionContext: loaded.sessionContext,
      data: list ? list.data : entry,
      errors: list?.errors,
      accounts: accountsById(accounts),
      categories: Object.fromEntries(ofType.map((category) => [category.id, category])),
    };
  }, [entryId, mode, listQuery, path, type]);

  const blocked = ({ status, retryAfter }) => setView({ status, retryAfter });
  const action = mode === 'list'
    ? <a className={link} href={`${path}/new`}>Record {name}</a>
    : <a className={link} href={mode === 'edit' ? `${path}/${entryId}` : path}>{mode === 'edit' ? `Back to ${name} details` : `Back to ${subject}`}</a>;
  const archived = view.accounts?.[view.data?.account_id]?.status === 'archived';

  return (
    <ProtectedPage view={view} onRetry={retry} title={title} subject={subject} notFound={`This ${name} could not be found.`} navigation={financialNavigation(path)} action={action}>
      {mode === 'list' && (
        <div className="grid gap-6">
          {filtering && <ExpenseFilters path={path} filters={filters} perPage={perPage} accounts={view.accounts} categories={view.categories} errors={view.errors} />}
          {view.data && <History options={options} data={view.data} accounts={view.accounts} categories={view.categories}
            pageQuery={pageQuery} filtered={Object.keys(filters).length > 0} clearHref={`${path}${unfilteredQuery(perPage)}`} />}
        </div>
      )}
      {mode === 'detail' && <EntryDetails options={options} entry={view.data} accounts={view.accounts} categories={view.categories} sessionContext={view.sessionContext} onAccessChange={blocked} />}
      {(mode === 'new' || mode === 'edit') && (mode === 'edit' && archived
        ? <FormFeedback error={`Reactivate the account to edit this ${name}.`} />
        : <EntryForm options={options} entry={mode === 'edit' ? view.data : undefined} accounts={view.accounts} categories={view.categories} sessionContext={view.sessionContext} onAccessChange={blocked} />)}
    </ProtectedPage>
  );
}
