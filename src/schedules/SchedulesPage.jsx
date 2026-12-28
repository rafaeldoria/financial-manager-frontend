import { useRef, useState } from 'react';
import { apiRequest, errorMessage, formFailure, isPageStatus, loadAll } from '../api/client.js';
import { useFocusInvalidField, useGuardedAction, useProtectedPage, useWrite } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import ProtectedPage from '../components/ProtectedPage.jsx';
import SelectField from '../components/SelectField.jsx';
import { link, panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';
import { toApiAmount } from '../finance/amount.js';
import { categoryOptions } from '../finance/categories.js';
import { businessToday, formatBrl, formatDate } from '../finance/format.js';
import { financialNavigation } from '../layouts/financialNavigation.js';

const path = '/recurrences';
const api = '/api/recurrences';
const frequencies = { weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const types = { income: 'Income', expense: 'Expense' };
const dueLabels = { overdue: 'Overdue', today: 'Due today', future: 'Future' };
const optionalDate = (date, empty) => (date ? formatDate(date) : empty);

function ScheduleFields({ record, accounts, categories, errors }) {
  const [type, setType] = useState(record?.type ?? 'income');
  const active = accounts.filter(account => account.status === 'active');
  const matching = categories.filter(category => category.type === type);
  const accountId = active.some(account => account.id === record?.account_id) ? record.account_id : '';
  const categoryId = matching.some(category => category.id === record?.category_id) ? record.category_id : '';
  const error = field => (errors?.[field] ?? errors?.[`replacement.${field}`])?.[0];
  return (
    <>
      {record ? <input type="hidden" name="type" value={type} /> : (
        <SelectField name="type" label="Entry type" value={type} onChange={event => setType(event.target.value)} error={error('type')}>
          {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
      )}
      <TextField name="description" label="Description" defaultValue={record?.description} maxLength={255} required error={error('description')} />
      <TextField name="amount" label="Amount (BRL)" inputMode="decimal" defaultValue={record?.amount.replace('.', ',')} required error={error('amount')} />
      <SelectField name="account_id" label="Account" defaultValue={accountId} error={error('account_id')}>
        <option value="" disabled>Select an account</option>
        {active.map(({id, name}) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
      <SelectField key={type} name="category_id" label="Category" defaultValue={categoryId} error={error('category_id')}>
        <option value="" disabled>Select a category</option>
        {categoryOptions(matching).map(({id, name}) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
      <SelectField name="frequency" label="Frequency" defaultValue={record?.frequency ?? 'monthly'} error={error('frequency')}>
        {Object.entries(frequencies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </SelectField>
      <TextField name="start_date" label="Start date" type="date" defaultValue={record?.start_date} required error={error('start_date')} />
      <TextField name="end_date" label="End date (optional)" type="date" defaultValue={record?.end_date ?? ''} error={error('end_date')} />
    </>
  );
}

function Occurrences({ record, context, onAccessChange, accounts, categories }) {
  const [through, setThrough] = useState(businessToday);
  const [result, setResult] = useState(null);
  const [pending, run] = useGuardedAction();
  const [error, setError] = useState('');

  function load(page) {
    void run(async () => {
      setError('');
      try {
        const response = await apiRequest(`${api}/${record.id}/occurrences`, { method: 'POST', body: { through, page }, sessionContext: context, saves: false });
        if (response.ok) setResult(response.data);
        else if (isPageStatus(response.status)) onAccessChange(response);
        else {
          const failure = formFailure(response, 'Could not load occurrences.');
          setError(failure.errors?.through?.[0] ?? failure.errors?.account_id?.[0] ?? failure.message);
        }
      } catch (error) {
        setError(errorMessage(error, 'Could not load occurrences. Try again.'));
      }
    });
  }

  return (
    <section className={panel} aria-labelledby="occurrence-title">
      <h2 id="occurrence-title" className="text-section font-semibold">Occurrences</h2>
      <form className="mt-4 grid items-end gap-3 sm:flex sm:flex-wrap" onSubmit={event => { event.preventDefault(); load(1); }}>
        <TextField label="Through date" type="date" value={through} required disabled={pending} onChange={event => {
          setThrough(event.target.value);
          setResult(null);
        }} />
        <Button type="submit" pendingLabel={pending ? 'Loading…' : undefined}>Load occurrences</Button>
      </form>
      <FormFeedback error={error} />
      {result && (result.items.length > 0 ? (
        <ul className="mt-3 divide-y divide-divider">
          {result.items.map(entry => (
            <li key={entry.id} className="py-2">
              <a className={`${link} wrap-anywhere`} href={`/${record.type === 'expense' ? 'expenses' : 'income'}/${entry.id}`}>
                {entry.description} · {formatDate(entry.expected_date)}
              </a>
              <p className="text-sm text-muted">{accounts.find(account => account.id === entry.account_id)?.name} · {categories.find(category => category.id === entry.category_id)?.name}</p>
              <p className="text-sm">{formatBrl(entry.amount)} · {entry.due ? `Pending · ${dueLabels[entry.due]}` : entry.status === 'paid' ? 'Paid' : 'Received'}</p>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-muted">No occurrences through this date.</p>)}
      {result?.complete === false && <div className="mt-4">
        <Button variant="secondary" disabled={pending} onClick={() => load(result.page)}>Continue resolving occurrences</Button>
      </div>}
      {result && (result.page > 1 || result.has_more) && (
        <nav aria-label="Occurrence pages" className="mt-4 flex flex-wrap items-center gap-3">
          {result.page > 1 && <Button variant="secondary" disabled={pending} onClick={() => load(result.page - 1)}>Previous page</Button>}
          <span>Page {result.page}</span>
          {result.has_more && <Button variant="secondary" disabled={pending} onClick={() => load(result.page + 1)}>Next page</Button>}
        </nav>
      )}
    </section>
  );
}

function ScheduleRecord({ mode, record, accounts, categories, context, onAccessChange }) {
  const form = useRef(null);
  const [proposal, setProposal] = useState(null);
  const { pending, feedback, submit } = useWrite({
    sessionContext: context,
    onAccessChange,
    failureText: 'We could not change the series. Try again.',
    onSuccess: ({ data }, { phase, body }) => {
      if (phase === 'preview') {
        setProposal({ data, fields: body });
        return false;
      }
      window.location.assign(`${path}/${data.id}`);
      return true;
    },
  });
  const archived = accounts.some(account => account.id === record?.account_id && account.status === 'archived');
  const preview = proposal?.data;
  const message = feedback.errors?.token?.[0] ?? feedback.errors?.account_id?.[0] ?? feedback.errors?.action?.[0] ?? feedback.message;
  useFocusInvalidField(form, feedback.errors, pending);

  function request(phase, body) {
    const endpoint = phase === 'create' ? api : `${api}/${record.id}${phase === 'preview' ? '/preview' : ''}`;
    if (phase !== 'confirm') setProposal(null);
    void submit({ phase, path: endpoint, method: phase === 'confirm' ? 'PATCH' : 'POST', body, idempotent: phase === 'create', saves: phase !== 'preview' });
  }

  return (
    <>
      {mode === 'detail' ? (
        <div className="grid gap-4">
          <section className={panel} aria-labelledby="schedule-description">
            <h2 id="schedule-description" className="wrap-anywhere text-section font-semibold">{record.description}</h2>
            <p className="mt-2 tabular-nums">{formatBrl(record.amount)} · {types[record.type]} · {frequencies[record.frequency]}</p>
            <p className="mt-2 text-sm text-muted">{formatDate(record.start_date)} to {optionalDate(record.end_date, 'no end date')}</p>
            <p className="mt-2 wrap-anywhere text-sm text-muted">{accounts.find(account => account.id === record.account_id)?.name} · {categories.find(category => category.id === record.category_id)?.name}</p>
            {record.cancelled ? <p className="mt-4 text-muted">Cancelled</p> : archived ? <p className="mt-4 text-muted">Reactivate this account before changing its series.</p> : (
              <div className="mt-4 flex flex-wrap gap-4">
                <a className={link} href={`${path}/${record.id}/edit`}>Edit series</a>
                <Button variant="secondary" disabled={pending} onClick={() => request('preview', { action: 'cancel' })}>Preview cancellation</Button>
              </div>
            )}
            <FormFeedback error={proposal ? undefined : message} pending={pending ? 'Working…' : undefined} />
          </section>
          <Occurrences record={record} context={context} onAccessChange={onAccessChange} accounts={accounts} categories={categories} />
        </div>
      ) : archived || record?.cancelled ? <FormFeedback error="This series cannot be edited in its current state." /> : (
        <form ref={form} className={`max-w-lg ${panel}`} onSubmit={event => {
          event.preventDefault();
          const fields = Object.fromEntries(new FormData(event.currentTarget));
          fields.amount = toApiAmount(fields.amount);
          fields.end_date ||= null;
          if (record) request('preview', { action: 'edit', replacement: fields });
          else request('create', fields);
        }}>
          <fieldset className="grid gap-4" disabled={pending}>
            <ScheduleFields record={record} accounts={accounts} categories={categories} errors={feedback.errors} />
            <div><Button type="submit" pendingLabel={pending ? 'Working…' : undefined}>{record ? 'Preview changes' : 'Create series'}</Button></div>
          </fieldset>
          <FormFeedback error={proposal ? undefined : message} />
        </form>
      )}
      <ConfirmDialog open={Boolean(proposal)} title={proposal?.fields.action === 'cancel' ? 'Confirm cancellation' : 'Confirm series changes'}
        confirmLabel="Confirm" cancelLabel="Keep current series" pendingLabel="Saving…" pending={pending} error={message}
        onCancel={() => setProposal(null)} onConfirm={() => request('confirm', { ...proposal.fields, token: preview.token })}>
        {preview && <>
          <p className="text-ink">Pending occurrences due from {formatDate(preview.effective_date)} are affected.</p>
          <p className="mt-2 text-sm">
            {frequencies[preview.current_schedule.frequency]} from {formatDate(preview.current_schedule.start_date)} through {optionalDate(preview.current_schedule.end_date, 'no end date')}.
            {preview.current_schedule.next_unresolved_date && ` Next ungenerated date: ${formatDate(preview.current_schedule.next_unresolved_date)}.`}
          </p>
          {preview.affected.length > 0 ? (
            <ul className="mt-3 max-h-44 overflow-auto rounded-control border border-divider text-ink" aria-label="Affected saved occurrences" tabIndex={0}>
              {preview.affected.map(entry => <li className="wrap-anywhere border-b border-divider px-3 py-2 last:border-0" key={entry.id}>
                {formatDate(entry.expected_date)} · {entry.description} · {formatBrl(entry.amount)}
              </li>)}
            </ul>
          ) : <p className="mt-3 text-sm">There are no affected saved occurrences.</p>}
        </>}
      </ConfirmDialog>
    </>
  );
}

function SeriesList({ resource }) {
  return (
    <section className={panel} aria-label="Recurring series">
      {resource.items.length === 0 ? <p className="text-muted">No recurring series on this page.</p> : (
        <ul className="divide-y divide-divider">
          {resource.items.map(record => <li className="py-2" key={record.id}>
            <a className={`${link} wrap-anywhere`} href={`${path}/${record.id}`}>{record.description}</a>
            <p className="text-sm text-muted">{types[record.type]} · {frequencies[record.frequency]} · {formatBrl(record.amount)}{record.cancelled ? ' · Cancelled' : ''}</p>
          </li>)}
        </ul>
      )}
      {(resource.page > 1 || resource.has_more) && <nav className="mt-3 flex flex-wrap items-center gap-3" aria-label="Series pages">
        {resource.page > 1 && <a className={link} href={`?page=${resource.page - 1}`}>Previous page</a>}
        <span>Page {resource.page}</span>
        {resource.has_more && <a className={link} href={`?page=${resource.page + 1}`}>Next page</a>}
      </nav>}
    </section>
  );
}

export default function SchedulesPage({ id, mode }) {
  const page = new URLSearchParams(window.location.search).get('page') || '1';
  const title = { list: 'Recurring entries', new: 'Create recurring series', detail: 'Recurring series', edit: 'Edit recurring series' }[mode];

  const [view, setView, retry] = useProtectedPage(async signal => {
    const endpoint = id ? `${api}/${id}` : `${api}?page=${encodeURIComponent(page)}`;
    const loaded = await loadAll([mode === 'new' ? null : endpoint, '/api/accounts', '/api/categories'], signal);
    if (loaded.status !== 'ready') return loaded;

    const [resource, accounts, categories] = loaded.data;
    if (id && (!accounts.some(account => account.id === resource.account_id) || !categories.some(category => category.id === resource.category_id))) return { status: 'error' };

    return { status: 'ready', sessionContext: loaded.sessionContext, resource, accounts, categories };
  }, [id, mode, page]);

  const action = mode === 'list'
    ? <a className={link} href={`${path}/new`}>Create series</a>
    : <a className={link} href={mode === 'edit' ? `${path}/${id}` : path}>{mode === 'edit' ? 'Back to series' : 'Back to recurring entries'}</a>;
  return (
    <ProtectedPage view={view} onRetry={retry} title={title} subject="recurring entries" notFound="This series could not be found." navigation={financialNavigation(path)} action={action}>
      {mode === 'list' ? (
        <SeriesList resource={view.resource} />
      ) : <ScheduleRecord mode={mode} record={view.resource} accounts={view.accounts} categories={view.categories} context={view.sessionContext}
        onAccessChange={({ status, retryAfter }) => setView({ status, retryAfter })} />}
    </ProtectedPage>
  );
}
