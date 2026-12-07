import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import SelectField from '../components/SelectField.jsx';
import TextField from '../components/TextField.jsx';
import { toApiAmount } from '../finance/amount.js';
import { loadProtectedResource, writeProtectedResource } from '../identity/protectedResource.js';
import SessionChangedFeedback from '../identity/SessionChangedFeedback.jsx';
import { watchSessionChanges } from '../identity/session.js';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';

const path = '/installments';
const api = '/api/installments';
const panel = 'rounded-panel border border-divider bg-surface p-4 sm:p-6';
const link = 'inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const displayDate = date => date?.split('-').reverse().join('/');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

function PlanFields({ plan, accounts, categories, errors, submissionId }) {
  const active = accounts.filter(account => account.status === 'active');
  const error = field => errors?.[field]?.[0];
  return (
    <>
      {submissionId && <input type="hidden" name="submission_id" value={submissionId} />}
      <TextField name="description" label="Description" defaultValue={plan?.description} maxLength={255} required error={error('description') ?? error('replacement.description')} />
      {!plan && <>
        <TextField name="total_amount" label="Total amount (BRL)" inputMode="decimal" required error={error('total_amount')} />
        <TextField name="installment_count" label="Number of installments" type="number" min={1} max={120} required error={error('installment_count')} />
        <TextField name="first_date" label="First installment date" type="date" required error={error('first_date')} />
      </>}
      <SelectField name="account_id" label="Account" defaultValue={plan?.account_id ?? ''} error={error('account_id') ?? error('replacement.account_id')}>
        <option value="" disabled>Select an account</option>
        {active.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
      <SelectField name="category_id" label="Category" defaultValue={plan?.category_id ?? ''} error={error('category_id') ?? error('replacement.category_id')}>
        <option value="" disabled>Select a category</option>
        {categories.filter(category => category.type === 'expense').map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
    </>
  );
}

function PlanDetail({ plan, accounts, categories, context, onAccessChange }) {
  const [through, setThrough] = useState(today);
  const [items, setItems] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [success, setSuccess] = useState('');
  const [current, setCurrent] = useState(plan);
  const [itemPage, setItemPage] = useState({ page: 1, hasMore: false });
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  async function call(endpoint, method, body) {
    setPending(true);
    setFeedback('');
    setSuccess('');
    try {
      const result = await writeProtectedResource(endpoint, method, body, context);
      if (!alive.current) return null;
      if (result.status) onAccessChange(result.status);
      else if (result.errors) {
        // A rejected token means the reviewed preview is stale; the user must preview again.
        if (result.errors.token) setProposal(null);
        setFeedback(result.errors.token?.[0] ?? result.errors.action?.[0] ?? Object.values(result.errors)[0]?.[0] ?? 'Check your changes and try again.');
      }
      return result;
    } catch {
      if (alive.current) setFeedback('We could not complete this request. Try again.');
      return null;
    } finally {
      if (alive.current) setPending(false);
    }
  }

  async function loadItems(page = 1) {
    const result = await call(`${api}/${plan.id}/items?through=${through}&page=${page}`, 'GET');
    if (result?.data) {
      setItems(result.data.items);
      setItemPage({ page: result.data.page, hasMore: result.data.has_more });
    }
  }

  async function preview(fields) {
    const result = await call(`${api}/${plan.id}/preview`, 'POST', fields);
    if (result?.data) setProposal({ data: result.data, fields });
  }

  async function confirm() {
    const result = await call(`${api}/${plan.id}`, 'PATCH', { ...proposal.fields, token: proposal.data.token });
    if (result?.data) {
      setProposal(null);
      setCurrent(result.data);
      setItems(null);
      setSuccess('The installments were updated. Load them again to see the result.');
    }
  }

  const accountName = id => accounts.find(account => account.id === id)?.name;
  const categoryName = id => categories.find(category => category.id === id)?.name;
  return (
    <div className="grid gap-4">
      <section className={panel} aria-labelledby="plan-title">
        <h2 id="plan-title" className="wrap-anywhere text-section font-semibold">{current.description}</h2>
        <p className="mt-2 tabular-nums">{brl.format(Number(current.total_amount))} · {current.installment_count}x · first {displayDate(current.first_date)}</p>
        <p className="mt-2 wrap-anywhere text-sm text-muted">{accountName(current.account_id)} · {categoryName(current.category_id)}</p>
        <FormFeedback error={feedback} success={success} pending={pending ? 'Working…' : undefined} />
      </section>

      <section className={panel} aria-labelledby="items-title">
        <h2 id="items-title" className="text-section font-semibold">Installments</h2>
        <form className="mt-4 grid items-end gap-3 sm:flex sm:flex-wrap" onSubmit={event => { event.preventDefault(); void loadItems(1); }}>
          <TextField label="Through date" type="date" value={through} required disabled={pending} onChange={event => { setThrough(event.target.value); setItems(null); }} />
          <Button type="submit" pendingLabel={pending ? 'Loading…' : undefined}>Load installments</Button>
        </form>
        {items && (items.length === 0 ? <p className="mt-4 text-muted">No installments through this date.</p> : (
          <ul className="mt-3 divide-y divide-divider">
            {items.map(entry => (
              <li key={entry.id} className="py-2">
                <a className={`${link} wrap-anywhere`} href={`/expenses/${entry.id}`}>{displayDate(entry.expected_date)} · {entry.description}</a>
                <p className="text-sm tabular-nums">{brl.format(Number(entry.amount))} · {entry.due ? `Pending · ${entry.due}` : 'Paid'}</p>
              </li>
            ))}
          </ul>
        ))}
        {items && (itemPage.page > 1 || itemPage.hasMore) && (
          <nav aria-label="Installment pages" className="mt-4 flex flex-wrap items-center gap-3">
            {itemPage.page > 1 && <Button variant="secondary" disabled={pending} onClick={() => loadItems(itemPage.page - 1)}>Previous page</Button>}
            <span>Page {itemPage.page}</span>
            {itemPage.hasMore && <Button variant="secondary" disabled={pending} onClick={() => loadItems(itemPage.page + 1)}>Next page</Button>}
          </nav>
        )}
      </section>

      <section className={panel} aria-labelledby="change-title">
        <h2 id="change-title" className="text-section font-semibold">Change pending installments</h2>
        <p className="mt-2 text-sm text-muted">Only pending installments due today or later are changed. Paid and overdue installments stay as they are.</p>
        <form className="mt-4 grid max-w-lg gap-4" onSubmit={event => {
          event.preventDefault();
          const data = Object.fromEntries(new FormData(event.currentTarget));
          preview({ action: 'edit', replacement: { description: data.description, account_id: Number(data.account_id), category_id: Number(data.category_id) } });
        }}>
          <fieldset className="grid gap-4" disabled={pending}>
            <PlanFields plan={plan} accounts={accounts} categories={categories} />
            <div><Button type="submit" pendingLabel={pending ? 'Working…' : undefined}>Preview changes</Button></div>
          </fieldset>
        </form>
        <div className="mt-4">
          <Button variant="secondary" disabled={pending} onClick={() => preview({ action: 'cancel' })}>Preview cancellation</Button>
        </div>
        {proposal && (
          <div className="mt-4 rounded-control border border-divider p-4" role="region" aria-label="Preview">
            <p>{proposal.data.affected.length} pending installment(s) due from {displayDate(proposal.data.effective_date)} will be affected.</p>
            <ul className="mt-2 text-sm">
              {proposal.data.affected.map(entry => <li key={entry.id}>{displayDate(entry.expected_date)} · {brl.format(Number(entry.amount))}</li>)}
            </ul>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button variant="secondary" disabled={pending} onClick={() => setProposal(null)}>Keep current installments</Button>
              <Button disabled={pending || proposal.data.affected.length === 0} pendingLabel={pending ? 'Saving…' : undefined} onClick={confirm}>Confirm</Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function InstallmentsPage({ id, mode }) {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [submissionId] = useState(() => crypto.randomUUID());
  const [createError, setCreateError] = useState({});
  const page = new URLSearchParams(window.location.search).get('page') || '1';
  const title = { list: 'Installment purchases', new: 'Create installment purchase', detail: 'Installment purchase' }[mode];

  useEffect(() => {
    const controller = new AbortController();
    const unwatch = watchSessionChanges(() => {
      controller.abort();
      setView({ status: 'session-changed' });
    });
    const read = url => loadProtectedResource(url, controller.signal);
    const endpoint = id ? `${api}/${id}` : `${api}?page=${encodeURIComponent(page)}`;
    Promise.all([mode === 'new' ? null : read(endpoint), read('/api/accounts'), read('/api/categories')])
      .then(([resource, accounts, categories]) => {
        if (controller.signal.aborted) return;
        const responses = [resource, accounts, categories].filter(Boolean);
        const unavailable = responses.find(response => response.status !== 'ready');
        if (unavailable) setView(unavailable);
        else if (responses.some(response => response.sessionContext !== accounts.sessionContext)) setView({ status: 'session-changed' });
        else setView({ status: 'ready', resource: resource?.data, accounts: accounts.data, categories: categories.data, context: accounts.sessionContext });
      }).catch(() => { if (!controller.signal.aborted) setView({ status: 'error' }); });
    return () => {
      controller.abort();
      unwatch();
    };
  }, [attempt, id, mode, page]);

  async function create(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setCreateError({});
    const result = await writeProtectedResource(api, 'POST', {
      ...data,
      total_amount: toApiAmount(data.total_amount),
      installment_count: Number(data.installment_count),
      account_id: Number(data.account_id),
      category_id: Number(data.category_id),
    }, view.context).catch(() => ({ errors: { message: ['We could not create the purchase. Try again.'] } }));
    if (result.status) setView({ status: result.status });
    else if (result.errors) setCreateError(result.errors);
    else window.location.assign(`${path}/${result.data.id}`);
  }

  if (view.status === 'signed-out') return <PublicLayout title={title}><a className={link} href="/login">Sign in</a></PublicLayout>;
  const action = mode === 'list'
    ? <a className={link} href={`${path}/new`}>Create purchase</a>
    : <a className={link} href={path}>Back to installments</a>;
  return (
    <AuthenticatedLayout title={title} navigation={financialNavigation(path)} action={action}>
      {view.status === 'loading' && <p role="status" className="text-muted">Loading installments…</p>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {view.status === 'unverified' && <FormFeedback error="A verified email is required to manage installments." />}
      {view.status === 'not-found' && <FormFeedback error="This purchase could not be found." />}
      {view.status === 'error' && <>
        <FormFeedback error="We could not load installments." />
        <Button variant="secondary" onClick={() => { setView({ status: 'loading' }); setAttempt(value => value + 1); }}>Try again</Button>
      </>}
      {view.status === 'ready' && (mode === 'list' ? (
        <section className={panel} aria-label="Installment purchases">
          {view.resource.items.length === 0 ? <p className="text-muted">No installment purchases on this page.</p> : (
            <ul className="divide-y divide-divider">
              {view.resource.items.map(plan => <li className="py-2" key={plan.id}>
                <a className={`${link} wrap-anywhere`} href={`${path}/${plan.id}`}>{plan.description}</a>
                <p className="text-sm text-muted tabular-nums">{brl.format(Number(plan.total_amount))} · {plan.installment_count}x</p>
              </li>)}
            </ul>
          )}
          {(view.resource.page > 1 || view.resource.has_more) && <nav className="mt-3 flex flex-wrap items-center gap-3" aria-label="Purchase pages">
            {view.resource.page > 1 && <a className={link} href={`?page=${view.resource.page - 1}`}>Previous page</a>}
            <span>Page {view.resource.page}</span>
            {view.resource.has_more && <a className={link} href={`?page=${view.resource.page + 1}`}>Next page</a>}
          </nav>}
        </section>
      ) : mode === 'new' ? (
        <form className={`max-w-lg grid gap-4 ${panel}`} onSubmit={create}>
          <PlanFields accounts={view.accounts} categories={view.categories} errors={createError} submissionId={submissionId} />
          <div><Button type="submit">Create purchase</Button></div>
          <FormFeedback error={createError.message?.[0]} />
        </form>
      ) : <PlanDetail plan={view.resource} accounts={view.accounts} categories={view.categories} context={view.context}
        onAccessChange={status => setView({ status })} />)}
    </AuthenticatedLayout>
  );
}
