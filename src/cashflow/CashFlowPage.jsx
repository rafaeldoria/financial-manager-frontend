import { useEffect, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import { loadProtectedResource, writeProtectedResource } from '../identity/protectedResource.js';
import { watchSessionChanges } from '../identity/session.js';
import SessionChangedFeedback from '../identity/SessionChangedFeedback.jsx';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';

const path = '/cash-flow';
const link = 'inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4';
const panel = 'rounded-panel border border-divider bg-surface p-4 sm:p-6';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dueLabels = { overdue: 'Overdue', today: 'Due today', future: 'Upcoming' };
const field = 'min-h-11 w-full min-w-0 rounded-control border border-control bg-surface px-3 py-2';
const typeLabels = { all: 'All movements', income: 'Income', expense: 'Expenses', transfer: 'Transfers' };
const statusLabels = { received: 'Received', paid: 'Paid', completed: 'Completed' };

function displayDate(date) {
  return date.split('-').reverse().join('/');
}

function shiftMonth(month, delta) {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, number - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

function monthName(month) {
  const [year, number] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, number - 1, 1)));
}

function Figure({ label, value, note }) {
  return (
    <div className={panel}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-section font-semibold tabular-nums">{brl.format(value)}</dd>
      {note && <dd className="mt-1 text-sm text-muted">{note}</dd>}
    </div>
  );
}

function filterQuery(filters) {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => { if (value && value !== 'all') query.set(key, value); });
  return query.toString();
}

function readFilters(params) {
  const id = (key) => (/^[1-9]\d{0,18}$/.test(params.get(key) ?? '') ? params.get(key) : '');
  const type = params.get('type');
  return {
    account_id: id('account_id'),
    category_id: id('category_id'),
    type: Object.hasOwn(typeLabels, type) ? type : 'all',
    search: (params.get('search') ?? '').slice(0, 100),
  };
}

function Filters({ filters, month, options }) {
  return (
    <form method="get" action={path} aria-labelledby="cash-flow-filters" className={`${panel} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
      <h2 id="cash-flow-filters" className="text-section font-semibold sm:col-span-2 lg:col-span-4">Filters</h2>
      <input type="hidden" name="month" value={month} />
      <label className="grid gap-2 text-sm font-semibold">Account
        <select name="account_id" defaultValue={filters.account_id} className={field}>
          <option value="">All accounts</option>
          {options.accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="grid gap-2 text-sm font-semibold">Category
        <select name="category_id" defaultValue={filters.category_id} className={field}>
          <option value="">All categories</option>
          {options.categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="grid gap-2 text-sm font-semibold">Type
        <select name="type" defaultValue={filters.type} className={field}>
          {Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="grid gap-2 text-sm font-semibold">Description
        <input type="search" name="search" maxLength={100} defaultValue={filters.search} className={field} />
      </label>
      <div className="flex flex-wrap items-center gap-x-4 sm:col-span-2 lg:col-span-4">
        <Button type="submit">Apply filters</Button>
        <a className={link} href={`${path}?month=${month}`}>Clear filters</a>
      </div>
    </form>
  );
}

function Summary({ summary, name, scope }) {
  return (
    <section aria-labelledby="cash-flow-summary">
      <h2 id="cash-flow-summary" className="text-section font-semibold">Balances in {name}{scope && ` · ${scope}`}</h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Figure label="Starting balance" value={summary.opening_balance} note="Before the first day of the month" />
        {Number(summary.accounts_created_opening_balance) !== 0 && (
          <Figure label="Opening balances of new accounts" value={summary.accounts_created_opening_balance} note="Accounts created this month, not income" />
        )}
        <Figure label="Completed income" value={summary.completed_income} />
        <Figure label="Completed expenses" value={summary.completed_expense} />
        <Figure label="Planned income" value={summary.pending_income} note="Pending, expected this month" />
        <Figure label="Planned expenses" value={summary.pending_expense} note="Pending, expected this month" />
        <Figure label="Overdue income" value={summary.overdue_income} note="All months, still pending" />
        <Figure label="Overdue expenses" value={summary.overdue_expense} note="All months, still pending" />
        <Figure label="Current balance" value={summary.current_balance} note="Completed movements up to today" />
        <Figure label={`Projected balance at end of ${name}`} value={summary.projected_balance} note="Completed and pending movements, including recurrences and installments" />
      </dl>
    </section>
  );
}

function Movement({ item }) {
  const transfer = item.kind === 'transfer';
  const title = transfer
    ? `Transfer: ${item.source_account?.name} to ${item.destination_account?.name}`
    : item.description;
  const archived = transfer
    ? [item.source_account, item.destination_account].some((account) => account?.archived)
    : item.account?.archived;
  const label = item.status === 'pending' ? dueLabels[item.due] : statusLabels[item.status];
  const sign = item.kind === 'expense' || item.direction === 'out' ? '-' : '';

  return (
    <li className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
      <div className="min-w-0">
        <p className="font-semibold wrap-anywhere">{title}</p>
        <p className="text-sm text-muted wrap-anywhere">
          {transfer ? 'Transfer' : `${item.kind === 'income' ? 'Income' : 'Expense'} · ${item.category_name} · ${item.account?.name}`}
          {archived && ' (archived account)'}
        </p>
        {!transfer && item.actual_date && item.actual_date !== item.expected_date && (
          <p className="text-sm text-muted">Expected {displayDate(item.expected_date)}, completed {displayDate(item.actual_date)}</p>
        )}
      </div>
      <div className="sm:text-end">
        <p className="font-semibold tabular-nums">{sign}{brl.format(item.amount)}</p>
        {item.direction && <p className="text-sm text-muted">{item.direction === 'in' ? 'Inflow' : 'Outflow'}</p>}
        <p className="text-sm text-muted">{displayDate(item.date)} · {label}</p>
      </div>
    </li>
  );
}

function Movements({ movements, month, filters }) {
  const query = (page) => `?${filterQuery({ month, ...filters, page })}`;

  return (
    <section className={panel} aria-labelledby="cash-flow-movements">
      <h2 id="cash-flow-movements" className="text-section font-semibold">Movements</h2>
      <p className="mt-1 text-sm text-muted">Income {brl.format(movements.subtotals.income)} · Expenses {brl.format(movements.subtotals.expense)}</p>
      {movements.items.length > 0 ? (
        <ul className="mt-2 divide-y divide-divider">{movements.items.map((item) => <Movement key={`${item.kind}-${item.id}`} item={item} />)}</ul>
      ) : <p className="mt-3 text-muted">{movements.page === 1 ? 'No movements match this month and these filters.' : 'There are no movements on this page.'} <a className={link} href={`?month=${month}`}>Clear filters</a></p>}
      {(movements.page > 1 || movements.has_more) && (
        <nav aria-label="Movement pages" className="mt-4 flex flex-wrap items-center gap-x-4 text-sm">
          {movements.page > 1 && <a className={link} href={query(movements.page - 1)}>Previous page</a>}
          <span>Page {movements.page}</span>
          {movements.has_more && <a className={link} href={query(movements.page + 1)}>Next page</a>}
        </nav>
      )}
    </section>
  );
}

export default function CashFlowPage() {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('month');
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested ?? '') ? requested : undefined;
  const page = /^[1-9]\d{0,4}$/.test(params.get('page') ?? '') ? params.get('page') : '1';
  const filters = readFilters(params);
  const filterString = filterQuery(filters);

  useEffect(() => {
    const controller = new AbortController();
    const stopWatching = watchSessionChanges(() => {
      controller.abort();
      setView({ status: 'session-changed' });
    });
    const monthQuery = `${month ? `month=${month}&` : ''}${filterString ? `${filterString}&` : ''}`;
    const prepared = month ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
    loadProtectedResource('/api/accounts', controller.signal).then(async (session) => {
      if (session.status !== 'ready') return session;
      const result = await writeProtectedResource('/api/cash-flow/prepare', 'POST', { month: prepared }, session.sessionContext);
      if (result.status) return result;
      if (result.errors) throw new Error('Could not prepare the projection');
      const categories = await loadProtectedResource('/api/categories', controller.signal);
      if (categories.status !== 'ready') return categories;
      return { ...session, options: { accounts: session.data, categories: categories.data } };
    }).then((session) => {
      if (session.status !== 'ready') return [session, session, session];
      return Promise.all([
        loadProtectedResource(`/api/cash-flow/summary?${monthQuery}`, controller.signal),
        loadProtectedResource(`/api/cash-flow/movements?${monthQuery}page=${page}`, controller.signal),
        session.options,
      ]);
    }).then(([summary, movements, options]) => {
      if (controller.signal.aborted) return;
      if (summary.status !== 'ready') setView(summary);
      else if (movements.status !== 'ready') setView(movements);
      else if (summary.sessionContext !== movements.sessionContext) setView({ status: 'session-changed' });
      else setView({ status: 'ready', summary: summary.data, movements: movements.data, options });
    }).catch(() => {
      if (!controller.signal.aborted) setView({ status: 'error' });
    });
    return () => {
      controller.abort();
      stopWatching();
    };
  }, [attempt, month, page, filterString]);

  if (view.status === 'signed-out') {
    return <PublicLayout title="Cash flow"><p className="text-muted">Sign in to view your cash flow.</p><a className={link} href="/login">Sign in</a></PublicLayout>;
  }

  const shown = view.summary?.month ?? month;
  return (
    <AuthenticatedLayout title="Cash flow" navigation={financialNavigation(path)}>
      {view.status === 'loading' && <p role="status" className="text-muted">Loading cash flow…</p>}
      {view.status === 'unverified' && <p role="status" className="text-muted">A verified email is required to view cash flow.</p>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {['error', 'not-found'].includes(view.status) && <>
        <FormFeedback error="We could not load cash flow." />
        <div className="mt-4 flex flex-wrap items-center gap-x-4">
          <Button variant="secondary" onClick={() => { setView({ status: 'loading' }); setAttempt((value) => value + 1); }}>Try again</Button>
          <a className={link} href={path}>Clear filters and current month</a>
        </div>
      </>}
      {view.status === 'ready' && (
        <div className="grid gap-6">
          <nav aria-label="Month" className="flex flex-wrap items-center gap-x-4">
            <a className={link} href={`?${filterQuery({ month: shiftMonth(shown, -1), ...filters })}`}>Previous month</a>
            <h2 className="text-section font-semibold capitalize">{monthName(shown)}</h2>
            <a className={link} href={`?${filterQuery({ month: shiftMonth(shown, 1), ...filters })}`}>Next month</a>
            <a className={link} href={path}>Current month</a>
          </nav>
          <Filters filters={filters} month={shown} options={view.options} />
          <Summary summary={view.summary} name={monthName(shown)} scope={view.options.accounts.find(({ id }) => String(id) === filters.account_id)?.name} />
          <Movements movements={view.movements} month={shown} filters={filters} />
        </div>
      )}
    </AuthenticatedLayout>
  );
}
