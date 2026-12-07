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

const path = '/recurrences';
const api = '/api/recurrences';
const panel = 'rounded-panel border border-divider bg-surface p-4 sm:p-6';
const link = 'inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const frequencies = { weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const types = { income: 'Income', expense: 'Expense' };
const dueLabels = { overdue: 'Overdue', today: 'Due today', future: 'Future' };
const displayDate = date => date?.split('-').reverse().join('/');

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
        {matching.map(({id, name}) => <option key={id} value={id}>{name}</option>)}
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
  const alive = useRef(null);
  const busy = useRef(false);
  const [through, setThrough] = useState(() => new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo', dateStyle:'short'}).format(new Date()));
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function load(page) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const response = await writeProtectedResource(`${api}/${record.id}/occurrences`, 'POST', { through, page }, context);
      if (!alive.current) return;
      if (response.status) onAccessChange(response.status);
      else if (response.data) setResult(response.data);
      else setError(response.errors?.through?.[0] ?? response.errors?.account_id?.[0] ?? 'Could not load occurrences.');
    } catch {
      if (alive.current) setError('Could not load occurrences. Try again.');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <section ref={alive} className={panel} aria-labelledby="occurrence-title">
      <h2 id="occurrence-title" className="text-section font-semibold">Occurrences</h2>
      <form className="mt-4 grid items-end gap-3 sm:flex sm:flex-wrap" onSubmit={event => { event.preventDefault(); void load(1); }}>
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
                {entry.description} · {displayDate(entry.expected_date)}
              </a>
              <p className="text-sm text-muted">{accounts.find(account => account.id === entry.account_id)?.name} · {categories.find(category => category.id === entry.category_id)?.name}</p>
              <p className="text-sm">{brl.format(entry.amount)} · {entry.due ? `Pending · ${dueLabels[entry.due]}` : entry.status === 'paid' ? 'Paid' : 'Received'}</p>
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
  const dialog = useRef(null);
  const cancelButton = useRef(null);
  const trigger = useRef(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [proposal, setProposal] = useState(null);
  const [feedback, setFeedback] = useState({});
  const archived = accounts.some(account => account.id === record?.account_id && account.status === 'archived');

  useEffect(() => {
    if (proposal && !pending && !dialog.current.open) {
      dialog.current.showModal();
      cancelButton.current.focus();
    }
  }, [pending, proposal]);

  function dismiss() {
    dialog.current.close();
    setProposal(null);
    requestAnimationFrame(() => {
      if (dialog.current && !dialog.current.open) trigger.current?.focus();
    });
  }

  async function request(phase, fields) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFeedback({});
    const endpoint = phase === 'create' ? api : `${api}/${record.id}${phase === 'preview' ? '/preview' : ''}`;
    let navigating = false;
    try {
      const result = await writeProtectedResource(endpoint, phase === 'confirm' ? 'PATCH' : 'POST', fields, context);
      if (!dialog.current) return;
      if (result.status) {
        onAccessChange(result.status);
      } else if (result.errors) {
        if (dialog.current.open) dismiss();
        setFeedback({ errors: result.errors, message: result.errors.token?.[0] ?? result.errors.account_id?.[0] ?? result.errors.action?.[0] ?? 'Check your changes and try again.' });
      } else if (phase === 'preview') {
        setProposal({ data: result.data, fields });
      } else {
        navigating = true;
        window.location.assign(`${path}/${result.data.id}`);
      }
    } catch {
      if (!dialog.current) return;
      if (dialog.current.open) dismiss();
      setFeedback({ message: 'We could not change the series. Try again.' });
    } finally {
      if (!navigating) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  const preview = proposal?.data;
  return (
    <>
      {mode === 'detail' ? (
        <div className="grid gap-4">
          <section className={panel} aria-labelledby="schedule-description">
            <h2 id="schedule-description" className="wrap-anywhere text-section font-semibold">{record.description}</h2>
            <p className="mt-2 tabular-nums">{brl.format(record.amount)} · {types[record.type]} · {frequencies[record.frequency]}</p>
            <p className="mt-2 text-sm text-muted">{displayDate(record.start_date)} to {displayDate(record.end_date) ?? 'no end date'}</p>
            <p className="mt-2 wrap-anywhere text-sm text-muted">{accounts.find(account => account.id === record.account_id)?.name} · {categories.find(category => category.id === record.category_id)?.name}</p>
            {record.cancelled ? <p className="mt-4 text-muted">Cancelled</p> : archived ? <p className="mt-4 text-muted">Reactivate this account before changing its series.</p> : (
              <div className="mt-4 flex flex-wrap gap-4">
                <a className={link} href={`${path}/${record.id}/edit`}>Edit series</a>
                <Button ref={trigger} variant="secondary" disabled={pending} onClick={() => request('preview', { action: 'cancel' })}>Preview cancellation</Button>
              </div>
            )}
            <FormFeedback error={feedback.message} pending={pending ? 'Working…' : undefined} />
          </section>
          <Occurrences record={record} context={context} onAccessChange={onAccessChange} accounts={accounts} categories={categories} />
        </div>
      ) : archived || record?.cancelled ? <FormFeedback error="This series cannot be edited in its current state." /> : (
        <form className={`max-w-lg ${panel}`} onSubmit={event => {
          event.preventDefault();
          const fields = Object.fromEntries(new FormData(event.currentTarget));
          fields.amount = toApiAmount(fields.amount);
          fields.end_date ||= null;
          if (record) void request('preview', { action: 'edit', replacement: fields });
          else void request('create', fields);
        }}>
          <fieldset className="grid gap-4" disabled={pending}>
            <ScheduleFields record={record} accounts={accounts} categories={categories} errors={feedback.errors} />
            <div><Button ref={trigger} type="submit" pendingLabel={pending ? 'Working…' : undefined}>{record ? 'Preview changes' : 'Create series'}</Button></div>
          </fieldset>
          <FormFeedback error={feedback.message} />
        </form>
      )}
      <dialog ref={dialog} aria-labelledby="schedule-preview-title"
        onCancel={event => { event.preventDefault(); if (!pending) dismiss(); }}
        className={`m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-lg overflow-auto text-ink shadow-xl backdrop:bg-scrim/40 ${panel}`}>
        <h2 id="schedule-preview-title" className="text-section font-semibold">{proposal?.fields.action === 'cancel' ? 'Confirm cancellation' : 'Confirm series changes'}</h2>
        {preview && <>
          <p className="mt-3">Pending occurrences due from {displayDate(preview.effective_date)} are affected.</p>
          <p className="mt-2 text-sm text-muted">
            {frequencies[preview.current_schedule.frequency]} from {displayDate(preview.current_schedule.start_date)} through {displayDate(preview.current_schedule.end_date) ?? 'no end date'}.
            {preview.current_schedule.next_unresolved_date && ` Next ungenerated date: ${displayDate(preview.current_schedule.next_unresolved_date)}.`}
          </p>
          {preview.affected.length > 0 ? (
            <ul className="mt-3 max-h-44 overflow-auto rounded-control border border-divider" aria-label="Affected saved occurrences" tabIndex={0}>
              {preview.affected.map(entry => <li className="wrap-anywhere border-b border-divider px-3 py-2 last:border-0" key={entry.id}>
                {displayDate(entry.expected_date)} · {entry.description} · {brl.format(entry.amount)}
              </li>)}
            </ul>
          ) : <p className="mt-3 text-sm text-muted">There are no affected saved occurrences.</p>}
        </>}
        <form className="mt-5 flex flex-wrap justify-end gap-3" onSubmit={event => {
          event.preventDefault();
          if (proposal) void request('confirm', { ...proposal.fields, token: preview.token });
        }}>
          <Button ref={cancelButton} variant="secondary" onClick={dismiss} disabled={pending}>Keep current series</Button>
          <Button type="submit" pendingLabel={pending ? 'Saving…' : undefined}>Confirm</Button>
        </form>
      </dialog>
    </>
  );
}

export default function SchedulesPage({ id, mode }) {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const page = new URLSearchParams(window.location.search).get('page') || '1';
  const title = { list: 'Recurring entries', new: 'Create recurring series', detail: 'Recurring series', edit: 'Edit recurring series' }[mode];
  useEffect(() => {
    const controller = new AbortController();
    const read = url => loadProtectedResource(url, controller.signal);
    const unwatch = watchSessionChanges(() => {
      controller.abort();
      setView({status:'session-changed'});
    });
    const endpoint = id ? `${api}/${id}` : `${api}?page=${encodeURIComponent(page)}`;
    Promise.all([mode === 'new' ? null : read(endpoint), read('/api/accounts'), read('/api/categories')])
      .then(([resource, accounts, categories]) => {
        if (controller.signal.aborted) return;
        const responses = [resource, accounts, categories].filter(Boolean);
        const unavailable = responses.find(response => response.status !== 'ready');
        if (unavailable) setView(unavailable);
        else if (responses.some(response => response.sessionContext !== accounts.sessionContext)) setView({status:'session-changed'});
        else if (id && (!accounts.data.some(account => account.id === resource.data.account_id) || !categories.data.some(category => category.id === resource.data.category_id))) setView({status:'error'});
        else setView({ status:'ready', resource:resource?.data, accounts:accounts.data, categories:categories.data, context:accounts.sessionContext });
      }).catch(() => { if (!controller.signal.aborted) setView({status:'error'}); });
    return () => {
      controller.abort();
      unwatch();
    };
  }, [attempt, id, mode, page]);

  if (view.status === 'signed-out') return <PublicLayout title={title}><a className={link} href="/login">Sign in</a></PublicLayout>;
  const action = mode === 'list'
    ? <a className={link} href={`${path}/new`}>Create series</a>
    : <a className={link} href={mode === 'edit' ? `${path}/${id}` : path}>{mode === 'edit' ? 'Back to series' : 'Back to recurring entries'}</a>;
  return (
    <AuthenticatedLayout title={title} navigation={financialNavigation(path)} action={action}>
      {view.status === 'loading' && <p role="status" className="text-muted">Loading recurring entries…</p>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {view.status === 'unverified' && <FormFeedback error="A verified email is required to manage recurring entries." />}
      {view.status === 'not-found' && <FormFeedback error="This series could not be found." />}
      {view.status === 'error' && <>
        <FormFeedback error="We could not load recurring entries." />
        <Button variant="secondary" onClick={() => { setView({status:'loading'}); setAttempt(value => value + 1); }}>Try again</Button>
      </>}
      {view.status === 'ready' && (mode === 'list' ? (
        <section className={panel} aria-label="Recurring series">
          {view.resource.items.length === 0 ? <p className="text-muted">No recurring series on this page.</p> : (
            <ul className="divide-y divide-divider">
              {view.resource.items.map(record => <li className="py-2" key={record.id}>
                <a className={`${link} wrap-anywhere`} href={`${path}/${record.id}`}>{record.description}</a>
                <p className="text-sm text-muted">{types[record.type]} · {frequencies[record.frequency]} · {brl.format(record.amount)}{record.cancelled ? ' · Cancelled' : ''}</p>
              </li>)}
            </ul>
          )}
          {(view.resource.page > 1 || view.resource.has_more) && <nav className="mt-3 flex flex-wrap items-center gap-3" aria-label="Series pages">
            {view.resource.page > 1 && <a className={link} href={`?page=${view.resource.page - 1}`}>Previous page</a>}
            <span>Page {view.resource.page}</span>
            {view.resource.has_more && <a className={link} href={`?page=${view.resource.page + 1}`}>Next page</a>}
          </nav>}
        </section>
      ) : <ScheduleRecord mode={mode} record={view.resource} accounts={view.accounts} categories={view.categories} context={view.context}
        onAccessChange={status => setView({status})} />)}
    </AuthenticatedLayout>
  );
}
