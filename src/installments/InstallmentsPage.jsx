import { useRef, useState } from 'react';
import { apiRequest, errorMessage, isPageStatus, loadAll, rateLimitMessage } from '../api/client.js';
import { useFocusInvalidField, useGuardedAction, useProtectedPage, useWrite } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import ProtectedPage from '../components/ProtectedPage.jsx';
import SelectField from '../components/SelectField.jsx';
import { link, panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';
import CardPurchaseFields from '../entries/CardPurchaseFields.jsx';
import { cardPurchaseBody } from '../entries/cardPurchaseBody.js';
import { toApiAmount } from '../finance/amount.js';
import { categoryOptions } from '../finance/categories.js';
import { businessToday, formatBrl, formatDate } from '../finance/format.js';
import { financialNavigation } from '../layouts/financialNavigation.js';

const path = '/installments';
const api = '/api/installments';

function PlanFields({ plan, accounts, categories, errors }) {
  const active = accounts.filter(account => account.status === 'active');
  const error = field => errors?.[field]?.[0];
  return (
    <>
      <TextField name="description" label="Description" defaultValue={plan?.description} maxLength={255} required error={error('description') ?? error('replacement.description')} />
      {!plan && <>
        <TextField name="total_amount" label="Total amount (BRL)" inputMode="decimal" required error={error('total_amount')} />
        <TextField name="installment_count" label="Number of installments" type="number" min={1} max={120} required error={error('installment_count')} />
        <TextField name="first_date" label="First installment date" type="date" required error={error('first_date')} />
        <CardPurchaseFields errors={errors} />
      </>}
      <SelectField name="account_id" label="Account" defaultValue={plan?.account_id ?? ''} error={error('account_id') ?? error('replacement.account_id')}>
        <option value="" disabled>Select an account</option>
        {active.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
      <SelectField name="category_id" label="Category" defaultValue={plan?.category_id ?? ''} error={error('category_id') ?? error('replacement.category_id')}>
        <option value="" disabled>Select a category</option>
        {categoryOptions(categories.filter(category => category.type === 'expense')).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
    </>
  );
}

function PlanDetail({ plan, accounts, categories, context, onAccessChange }) {
  const [through, setThrough] = useState(businessToday);
  const [items, setItems] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [pending, run] = useGuardedAction();
  const [feedback, setFeedback] = useState('');
  const [success, setSuccess] = useState('');
  const [current, setCurrent] = useState(plan);
  const [itemPage, setItemPage] = useState({ page: 1, hasMore: false });

  function call(endpoint, method, body, { saves } = {}) {
    return run(async () => {
      setFeedback('');
      setSuccess('');
      try {
        const result = await apiRequest(endpoint, { method, body, sessionContext: context, saves });
        if (result.ok) return result;

        if (isPageStatus(result.status)) {
          onAccessChange(result);
        } else if (result.status === 'rate-limited') {
          setFeedback(rateLimitMessage(result));
        } else {
          // A rejected token means the reviewed preview is stale; the user must preview again.
          if (result.errors?.token) setProposal(null);
          setFeedback(result.errors?.token?.[0] ?? result.errors?.action?.[0] ?? Object.values(result.errors ?? {})[0]?.[0] ?? 'Check your changes and try again.');
        }
      } catch (error) {
        setFeedback(errorMessage(error, 'We could not complete this request. Try again.'));
      }
      return null;
    });
  }

  async function loadItems(page = 1) {
    const result = await call(`${api}/${plan.id}/items?through=${through}&page=${page}`, 'GET');
    if (result) {
      setItems(result.data.items);
      setItemPage({ page: result.data.page, hasMore: result.data.has_more });
    }
  }

  async function preview(fields) {
    const result = await call(`${api}/${plan.id}/preview`, 'POST', fields, { saves: false });
    if (result) setProposal({ data: result.data, fields });
  }

  async function confirm() {
    const result = await call(`${api}/${plan.id}`, 'PATCH', { ...proposal.fields, token: proposal.data.token });
    if (result) {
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
        <p className="mt-2 tabular-nums">{formatBrl(current.total_amount)} · {current.installment_count}x · first {formatDate(current.first_date)}</p>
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
                <a className={`${link} wrap-anywhere`} href={`/expenses/${entry.id}`}>{formatDate(entry.expected_date)} · {entry.description}</a>
                <p className="text-sm tabular-nums">{formatBrl(entry.amount)} · {entry.due ? `Pending · ${entry.due}` : 'Paid'}</p>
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
            <p>{proposal.data.affected.length} pending installment(s) due from {formatDate(proposal.data.effective_date)} will be affected.</p>
            <ul className="mt-2 text-sm">
              {proposal.data.affected.map(entry => <li key={entry.id}>{formatDate(entry.expected_date)} · {formatBrl(entry.amount)}</li>)}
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

function CreatePurchase({ accounts, categories, sessionContext, onAccessChange }) {
  const form = useRef(null);
  const { pending, feedback, submit } = useWrite({
    sessionContext,
    onAccessChange,
    onSuccess: ({ data }) => window.location.assign(`${path}/${data.id}`),
    failureText: 'We could not create the purchase. Try again.',
  });
  useFocusInvalidField(form, feedback.errors, pending);

  function onSubmit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    submit({
      path: api,
      method: 'POST',
      idempotent: true,
      body: {
        ...data,
        ...cardPurchaseBody(data),
        total_amount: toApiAmount(data.total_amount),
        installment_count: Number(data.installment_count),
        account_id: Number(data.account_id),
        category_id: Number(data.category_id),
      },
    });
  }

  return (
    <form ref={form} className={`max-w-lg grid gap-4 ${panel}`} onSubmit={onSubmit} aria-busy={pending}>
      <fieldset disabled={pending} className="grid gap-4">
        <PlanFields accounts={accounts} categories={categories} errors={feedback.errors} />
        <div><Button type="submit" pendingLabel={pending ? 'Creating…' : undefined}>Create purchase</Button></div>
      </fieldset>
      <FormFeedback error={feedback.message} />
    </form>
  );
}

function PurchaseList({ resource }) {
  return (
    <section className={panel} aria-label="Installment purchases">
      {resource.items.length === 0 ? <p className="text-muted">No installment purchases on this page.</p> : (
        <ul className="divide-y divide-divider">
          {resource.items.map(plan => <li className="py-2" key={plan.id}>
            <a className={`${link} wrap-anywhere`} href={`${path}/${plan.id}`}>{plan.description}</a>
            <p className="text-sm text-muted tabular-nums">{formatBrl(plan.total_amount)} · {plan.installment_count}x</p>
          </li>)}
        </ul>
      )}
      {(resource.page > 1 || resource.has_more) && <nav className="mt-3 flex flex-wrap items-center gap-3" aria-label="Purchase pages">
        {resource.page > 1 && <a className={link} href={`?page=${resource.page - 1}`}>Previous page</a>}
        <span>Page {resource.page}</span>
        {resource.has_more && <a className={link} href={`?page=${resource.page + 1}`}>Next page</a>}
      </nav>}
    </section>
  );
}

export default function InstallmentsPage({ id, mode }) {
  const page = new URLSearchParams(window.location.search).get('page') || '1';
  const title = { list: 'Installment purchases', new: 'Create installment purchase', detail: 'Installment purchase' }[mode];

  const [view, setView, retry] = useProtectedPage(async signal => {
    const endpoint = id ? `${api}/${id}` : `${api}?page=${encodeURIComponent(page)}`;
    const loaded = await loadAll([mode === 'new' ? null : endpoint, '/api/accounts', '/api/categories'], signal);
    if (loaded.status !== 'ready') return loaded;

    const [resource, accounts, categories] = loaded.data;
    return { status: 'ready', sessionContext: loaded.sessionContext, resource, accounts, categories };
  }, [id, mode, page]);

  const blocked = ({ status, retryAfter }) => setView({ status, retryAfter });
  const action = mode === 'list'
    ? <a className={link} href={`${path}/new`}>Create purchase</a>
    : <a className={link} href={path}>Back to installments</a>;
  return (
    <ProtectedPage view={view} onRetry={retry} title={title} subject="installments" notFound="This purchase could not be found." navigation={financialNavigation(path)} action={action}>
      {mode === 'list' ? (
        <PurchaseList resource={view.resource} />
      ) : mode === 'new' ? (
        <CreatePurchase accounts={view.accounts} categories={view.categories} sessionContext={view.sessionContext} onAccessChange={blocked} />
      ) : <PlanDetail plan={view.resource} accounts={view.accounts} categories={view.categories} context={view.sessionContext} onAccessChange={blocked} />}
    </ProtectedPage>
  );
}
