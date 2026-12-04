import { useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import TextField from '../components/TextField.jsx';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';

const overviewHref = '/foundation';
const loginHref = '/foundation?view=login';
const registerHref = '/foundation?view=register';
const linkStyle = 'rounded-sm font-semibold text-accent underline underline-offset-4';

const navigation = [
  { href: overviewHref, label: 'Overview', current: true },
  { href: loginHref, label: 'Sign-in layout' },
  { href: registerHref, label: 'Registration layout' },
];

const movements = [
  { name: 'Monthly deposit', date: '02/12/2026', amount: '+R$ 3.800,00', income: true },
  { name: 'Groceries', date: '03/12/2026', amount: '−R$ 186,75' },
  { name: 'Internet', date: '03/12/2026', amount: '−R$ 119,00' },
];

function OverviewPreview() {
  return (
    <AuthenticatedLayout
      navigation={navigation}
      title="Overview"
      headerContent={<p className="text-sm text-muted">Local preview</p>}
    >
      <p className="mb-4 text-sm text-muted">Example figures for December 2026</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-panel border border-divider bg-accent-tint p-4 sm:p-6">
          <h2 className="text-sm font-semibold text-accent">Current balance</h2>
          <p className="mt-2 text-page font-semibold tracking-tight tabular-nums">R$ 4.850,25</p>
          <p className="mt-2 text-sm text-muted">As of 03/12/2026</p>
        </section>
        <section className="rounded-panel border border-divider bg-surface p-4 sm:p-6">
          <h2 className="text-sm font-semibold text-muted">Projected balance</h2>
          <p className="mt-2 text-page font-semibold tracking-tight tabular-nums">R$ 4.210,25</p>
          <p className="mt-2 text-sm text-muted">At the end of December</p>
        </section>
      </div>
      <section className="mt-6 rounded-panel border border-divider bg-surface">
        <h2 className="border-b border-divider px-4 py-4 text-section font-semibold sm:px-6">Recent activity</h2>
        <ul className="divide-y divide-divider px-4 sm:px-6">
          {movements.map(({ name, date, amount, income }) => (
            <li key={name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4">
              <div>
                <p className="font-medium">{name}</p>
                <p className="mt-1 text-sm text-muted">{date}</p>
              </div>
              <p className={`font-semibold whitespace-nowrap tabular-nums ${income ? 'text-success' : 'text-ink'}`}>{amount}</p>
            </li>
          ))}
        </ul>
      </section>
    </AuthenticatedLayout>
  );
}

function PublicPreview({ registering }) {
  const [state, setState] = useState('ready');
  const pending = state === 'pending';

  function previewSubmission(event) {
    event.preventDefault();
    if (pending) return;

    event.currentTarget.reset();
    setState('success');
  }

  const samplePicker = (
    <div className="mt-4 grid gap-2 rounded-panel border border-divider bg-surface px-4 py-3">
      <label htmlFor="preview-state" className="text-sm font-semibold">Example state</label>
      <select
        id="preview-state"
        value={state}
        onChange={(event) => setState(event.target.value)}
        className="min-h-11 w-full rounded-control border border-control bg-surface px-3 py-2 text-sm"
      >
        <option value="ready">Ready</option>
        <option value="field-error">Field error</option>
        <option value="error">Form error</option>
        <option value="pending">Pending</option>
        <option value="success">Success</option>
      </select>
    </div>
  );

  return (
    <PublicLayout
      title={registering ? 'Create an account' : 'Sign in'}
      description="Local form preview. Use sample values. Nothing is sent or saved."
      footer={samplePicker}
      headerContent={<a href={overviewHref} className={`${linkStyle} py-2 text-sm`}>Back to overview</a>}
    >
      <form onSubmit={previewSubmission}>
        <div className="grid gap-4">
          <TextField
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            error={state === 'field-error' ? 'Enter a valid email address.' : undefined}
            disabled={pending}
            required
          />
          <TextField
            label="Password"
            type="password"
            autoComplete={registering ? 'new-password' : 'current-password'}
            disabled={pending}
            required
          />
          <Button type="submit" pendingLabel={pending ? 'Previewing…' : undefined}>Preview submission</Button>
        </div>
        <FormFeedback
          error={state === 'error' ? 'The example submission could not be completed. Try again.' : undefined}
          pending={pending ? 'The example submission is in progress.' : undefined}
          success={state === 'success' ? 'The example submission completed.' : undefined}
        />
      </form>
      <p className="mt-4 text-sm text-muted">
        {registering ? 'Already have an account? ' : 'New to Financial Manager? '}
        <a href={registering ? loginHref : registerHref} className={linkStyle}>
          {registering ? 'Sign-in preview' : 'Registration preview'}
        </a>
      </p>
    </PublicLayout>
  );
}

export default function FoundationPreview() {
  const view = new URLSearchParams(window.location.search).get('view');

  if (view === 'login' || view === 'register') {
    return <PublicPreview registering={view === 'register'} />;
  }

  return <OverviewPreview />;
}
