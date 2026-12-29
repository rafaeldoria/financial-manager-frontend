import BulkPayment from './BulkPayment.jsx';
import { apiRequest, failedView, isPageStatus, loadAll } from '../api/client.js';
import FormFeedback from '../components/FormFeedback.jsx';
import PageSizeSelect from '../components/PageSizeSelect.jsx';
import { defaultPageSize, readPageSize } from '../components/pageSize.js';
import { useProtectedPage } from '../api/hooks.js';
import { loadProjection } from '../api/projection.js';
import SwitchField from '../components/SwitchField.jsx';
import Button from '../components/Button.jsx';
import ProtectedPage from '../components/ProtectedPage.jsx';
import SelectField from '../components/SelectField.jsx';
import { link, panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';
import { categoryOptions } from '../finance/categories.js';
import { businessMonth, formatBrl, formatDate, formatMonth } from '../finance/format.js';
import { financialNavigation } from '../layouts/financialNavigation.js';

const path = '/cash-flow';
const dueLabels = { overdue: 'Overdue', today: 'Due today', future: 'Upcoming' };
const typeLabels = { all: 'All movements', income: 'Income', expense: 'Expenses', transfer: 'Transfers' };
const statusLabels = { received: 'Received', paid: 'Paid', completed: 'Completed' };
const recordPaths = { income: '/income', expense: '/expenses', transfer: '/transfers' };

function shiftMonth(month, delta) {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, number - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

function Figure({ label, value, note }) {
  return (
    <div className={panel}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-section font-semibold tabular-nums">{formatBrl(value)}</dd>
      {note && <dd className="mt-1 text-sm text-muted">{note}</dd>}
    </div>
  );
}

function filterQuery(filters) {
  const query = new URLSearchParams();
  // "all" means no filter only for the type: a description can be searched for that word.
  Object.entries(filters).forEach(([key, value]) => { if (value && !(key === 'type' && value === 'all')) query.set(key, value); });
  return query.toString();
}

function readFilters(params) {
  const id = (key) => (/^[1-9]\d{0,18}$/.test(params.get(key) ?? '') ? params.get(key) : '');
  const date = (key) => (/^\d{4}-\d{2}-\d{2}$/.test(params.get(key) ?? '') ? params.get(key) : '');
  const type = params.get('type');
  return {
    account_id: id('account_id'),
    category_id: id('category_id'),
    type: Object.hasOwn(typeLabels, type) ? type : 'all',
    search: (params.get('search') ?? '').slice(0, 100),
    credit_card: params.get('credit_card') === '1' ? '1' : '',
    purchase_from: date('purchase_from'),
    purchase_to: date('purchase_to'),
  };
}

/** The bulk payment preview is read only for one account with the card filter on and a type that includes expenses. */
function bulkPath(month, filters) {
  if (!filters.account_id || !filters.credit_card || !['all', 'expense'].includes(filters.type)) return null;
  const { account_id, category_id, search, purchase_from, purchase_to } = filters;
  return `/api/cash-flow/bulk-payment?${filterQuery({ month: month ?? businessMonth(), account_id, category_id, search, purchase_from, purchase_to })}`;
}

function Filters({ filters, month, perPage, options, errors, clearHref }) {
  const error = (field) => errors?.[field]?.[0];

  return (
    <form method="get" action={path} aria-labelledby="cash-flow-filters" className={`${panel} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
      <h2 id="cash-flow-filters" className="text-section font-semibold sm:col-span-2 lg:col-span-4">Filters</h2>
      {errors && <div className="sm:col-span-2 lg:col-span-4"><FormFeedback error="Check the highlighted filters and try again." /></div>}
      <input type="hidden" name="month" value={month} />
      <SelectField label="Account" name="account_id" required={false} defaultValue={filters.account_id}>
        <option value="">All accounts</option>
        {options.accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
      <SelectField label="Category" name="category_id" required={false} defaultValue={filters.category_id}>
        <option value="">All categories</option>
        {categoryOptions(options.categories).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
      <SelectField label="Type" name="type" required={false} defaultValue={filters.type}>
        {Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </SelectField>
      <TextField label="Description" type="search" name="search" maxLength={100} defaultValue={filters.search} />
      <TextField label="Purchase date from" type="date" name="purchase_from" min="1000-01-01" max="9999-12-31" defaultValue={filters.purchase_from} error={error('purchase_from')} />
      <TextField label="Purchase date to" type="date" name="purchase_to" min="1000-01-01" max="9999-12-31" defaultValue={filters.purchase_to} error={error('purchase_to')} />
      <PageSizeSelect value={perPage} error={error('per_page')} />
      <div className="sm:col-span-2 lg:col-span-4"><SwitchField label="Credit card only" name="credit_card" value="1" defaultChecked={filters.credit_card === '1'} /></div>
      <div className="flex flex-wrap items-center gap-x-4 sm:col-span-2 lg:col-span-4">
        <Button type="submit">Apply filters</Button>
        <a className={link} href={clearHref}>Clear filters</a>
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
    <li className="relative grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
      <div className="min-w-0">
        {/* The link stretches over the whole row. */}
        <p className="wrap-anywhere"><a className={`${link} after:absolute after:inset-0`} href={`${recordPaths[item.kind]}/${item.id}/edit`}>{title}</a></p>
        <p className="text-sm text-muted wrap-anywhere">
          {transfer ? 'Transfer' : `${item.kind === 'income' ? 'Income' : 'Expense'} · ${item.category_name} · ${item.account?.name}`}
          {item.is_credit_card && ' · Credit card'}
          {item.purchase_date && ` · Purchased ${formatDate(item.purchase_date)}`}
          {archived && ' (archived account)'}
        </p>
        {!transfer && item.actual_date && item.actual_date !== item.expected_date && (
          <p className="text-sm text-muted">Expected {formatDate(item.expected_date)}, completed {formatDate(item.actual_date)}</p>
        )}
      </div>
      <div className="sm:text-end">
        <p className="font-semibold tabular-nums">{sign}{formatBrl(item.amount)}</p>
        {item.direction && <p className="text-sm text-muted">{item.direction === 'in' ? 'Inflow' : 'Outflow'}</p>}
        <p className="text-sm text-muted">{formatDate(item.date)} · {label}</p>
      </div>
    </li>
  );
}

function Movements({ movements, month, filters, carried, clearHref, bulk, account, sessionContext, onAccessChange }) {
  const query = (page) => `?${filterQuery({ month, ...carried, page })}`;

  return (
    <section className={panel} aria-labelledby="cash-flow-movements">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="cash-flow-movements" className="text-section font-semibold">Movements</h2>
        {bulk?.groups.length > 0 && <BulkPayment bulk={bulk} account={account} month={month} filters={filters} sessionContext={sessionContext} onAccessChange={onAccessChange} />}
      </div>
      <p className="mt-1 text-sm text-muted">Income {formatBrl(movements.subtotals.income)} · Expenses {formatBrl(movements.subtotals.expense)}</p>
      {(filters.purchase_from || filters.purchase_to) && <p className="mt-1 text-sm text-muted">Income and transfers are hidden while a purchase date filter is active.</p>}
      {movements.items.length > 0 ? (
        <ul className="mt-2 divide-y divide-divider">{movements.items.map((item) => <Movement key={`${item.kind}-${item.id}`} item={item} />)}</ul>
      ) : <p className="mt-3 text-muted">{movements.page === 1 ? 'No movements match this month and these filters.' : 'There are no movements on this page.'} <a className={link} href={clearHref}>Clear filters</a></p>}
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

function CashFlow({ view, month, filters, perPage, onAccessChange }) {
  const account = view.options.accounts.find(({ id }) => String(id) === filters.account_id);
  const shown = view.summary.month ?? month;
  // The page size is not a filter: every link keeps it, including "Clear filters".
  const size = perPage === defaultPageSize ? '' : perPage;
  const carried = { ...filters, per_page: size };
  const current = filterQuery(carried);
  const clearHref = `${path}?${filterQuery({ month: shown, per_page: size })}`;

  return (
    <div className="grid gap-6">
      <nav aria-label="Month" className="flex flex-wrap items-center gap-x-4">
        <a className={link} href={`?${filterQuery({ month: shiftMonth(shown, -1), ...carried })}`}>Previous month</a>
        <h2 className="text-section font-semibold capitalize">{formatMonth(shown)}</h2>
        <a className={link} href={`?${filterQuery({ month: shiftMonth(shown, 1), ...carried })}`}>Next month</a>
        <a className={link} href={current ? `${path}?${current}` : path}>Current month</a>
      </nav>
      <Filters filters={filters} month={shown} perPage={perPage} options={view.options} errors={view.errors} clearHref={clearHref} />
      <Summary summary={view.summary} name={formatMonth(shown)} scope={account?.name} />
      {view.movements && <Movements movements={view.movements} month={shown} filters={filters} carried={carried} clearHref={clearHref} bulk={view.bulk} account={account} sessionContext={view.sessionContext} onAccessChange={onAccessChange} />}
    </div>
  );
}

export default function CashFlowPage() {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('month');
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested ?? '') ? requested : undefined;
  const page = /^[1-9]\d{0,4}$/.test(params.get('page') ?? '') ? params.get('page') : '1';
  const filters = readFilters(params);
  const perPage = readPageSize(params);
  const filterString = filterQuery(filters);

  const [view, setView, retry] = useProtectedPage(async (signal) => {
    const session = await loadAll(['/api/accounts', '/api/categories'], signal);
    if (session.status !== 'ready') return session;

    // Balances ignore the card and purchase date filters, which narrow only the list.
    const { credit_card: _card, purchase_from: _from, purchase_to: _to, ...balanceFilters } = filters;
    const projection = await loadProjection({
      month: month ?? businessMonth(),
      sessionContext: session.sessionContext,
      signal,
      // A refused filter must leave the form to correct it, so the list is read apart from the summary.
      read: async () => {
        const [totals, list] = await Promise.all([
          loadAll([`/api/cash-flow/summary?${filterQuery({ month, ...balanceFilters })}`], signal),
          apiRequest(`/api/cash-flow/movements?${filterQuery({ month, ...filters, per_page: perPage, page })}`, { signal }),
        ]);
        if (totals.status !== 'ready') return totals;
        if (!list.ok && list.status !== 'invalid') return failedView(list);
        if (list.ok && list.sessionContext !== totals.sessionContext) return { status: 'session-changed' };

        return { status: 'ready', sessionContext: totals.sessionContext, summary: totals.data[0], movements: list.data, errors: list.errors };
      },
    });
    if (projection.status !== 'ready') return projection;
    if (projection.sessionContext !== session.sessionContext) return { status: 'session-changed' };

    const [accounts, categories] = session.data;
    const { summary, movements, errors } = projection;
    // The preview only adds a button, so a failed read must not fail the page.
    const path = errors ? null : bulkPath(month, filters);
    const preview = path ? await apiRequest(path, { signal }).catch(() => null) : null;
    if (preview && !preview.ok && (isPageStatus(preview.status) || preview.status === 'rate-limited')) return failedView(preview);
    const bulk = preview?.ok && preview.sessionContext === session.sessionContext ? preview.data : null;
    return { status: 'ready', sessionContext: session.sessionContext, summary, movements, errors, bulk, options: { accounts, categories } };
  }, [month, page, perPage, filterString]);

  return (
    <ProtectedPage view={view} onRetry={retry} title="Cash flow" subject="cash flow" navigation={financialNavigation(path)}>
      <CashFlow view={view} month={month} filters={filters} perPage={perPage} onAccessChange={({ status, retryAfter }) => setView({ status, retryAfter })} />
    </ProtectedPage>
  );
}
