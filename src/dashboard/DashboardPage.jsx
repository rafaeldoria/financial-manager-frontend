import { useEffect, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import { loadProtectedResource, writeProtectedResource } from '../identity/protectedResource.js';
import { watchSessionChanges } from '../identity/session.js';
import SessionChangedFeedback from '../identity/SessionChangedFeedback.jsx';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';

const path = '/dashboard';
const link = 'inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4';
const panel = 'rounded-panel border border-divider bg-surface p-4 sm:p-6';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const percent = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const th = 'py-2 pe-1 sm:pe-3 font-semibold';
const td = 'py-2 pe-1 sm:pe-3 tabular-nums';

function monthName(month, style = 'long') {
  const [year, number] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { month: style, year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, number - 1, 1)));
}

function Figure({ label, value, period, note }) {
  return (
    <div className={panel}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-section font-semibold tabular-nums">{brl.format(value)}</dd>
      <dd className="mt-1 text-sm text-muted">{period}{note && ` · ${note}`}</dd>
    </div>
  );
}

function Summary({ summary }) {
  const name = monthName(summary.month);
  const result = Number(summary.result);
  return (
    <section aria-labelledby="dashboard-summary">
      <h2 id="dashboard-summary" className="text-section font-semibold">Balances and result · {name}</h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Figure label="Current balance" value={summary.current_balance} period="All accounts, up to today" />
        <Figure label="Projected balance" value={summary.projected_balance} period={`End of ${name}`} />
        <Figure label="Received income" value={summary.income} period={name} />
        <Figure label="Paid expenses" value={summary.expense} period={name} />
        <Figure label="Monthly result" value={summary.result} period={name} note={result > 0 ? 'Surplus' : result < 0 ? 'Deficit' : 'Break-even'} />
      </dl>
    </section>
  );
}

const series = [
  { key: 'income', label: 'Income', className: 'fill-success' },
  { key: 'expense', label: 'Expenses', className: 'fill-danger' },
  { key: 'result', label: 'Result', className: 'fill-surface stroke-ink stroke-2' },
];

function Chart({ months, label }) {
  const width = 360;
  const height = 200;
  const top = 12;
  const bottom = 4;
  const values = months.flatMap((month) => series.map(({ key }) => Number(month[key])));
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const scale = (height - top - bottom) / (high - low || 1);
  const zero = top + high * scale;
  const slot = width / months.length;
  const bar = slot / 4;

  return (
    <div className="mx-auto mt-4 w-full max-w-2xl">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="h-auto w-full">
      <line x1="0" x2={width} y1={zero} y2={zero} className="stroke-control" strokeWidth="1" />
      {months.map((month, index) => (
        <g key={month.month}>
          {series.map(({ key, label: name, className }, position) => {
            const value = Number(month[key]);
            const size = Math.abs(value) * scale;
            return (
              <rect key={key} className={className} x={index * slot + bar / 2 + position * bar} y={value < 0 ? zero : zero - size} width={bar - 2} height={Math.max(size, value === 0 ? 0 : 1)}>
                <title>{`${monthName(month.month, 'short')}: ${name} ${brl.format(value)}`}</title>
              </rect>
            );
          })}
        </g>
      ))}
    </svg>
    <ol className="grid grid-cols-6 text-center text-sm text-muted" aria-hidden="true">
      {months.map((month) => <li key={month.month}>{monthName(month.month, 'short').split(' ')[0]}</li>)}
    </ol>
    </div>
  );
}

function Comparison({ comparison }) {
  const period = `${monthName(comparison.from)} to ${monthName(comparison.to)}`;
  return (
    <section className={panel} aria-labelledby="dashboard-comparison">
      <h2 id="dashboard-comparison" className="text-section font-semibold">Income and expenses · {period}</h2>
      <ul className="mt-2 flex flex-wrap gap-x-4 text-sm text-muted">
        {series.map(({ key, label, className }) => (
          <li key={key} className="inline-flex items-center gap-2">
            <svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" className={className} /></svg>{label}
          </li>
        ))}
      </ul>
      <Chart months={comparison.months} label={`Bar chart of income, expenses, and result per month, ${period}. The same values are in the table below.`} />
      <div role="region" aria-label="Monthly income, expenses, and result table" tabIndex={0} className="mt-4 overflow-x-auto">
        <table className="w-full text-start text-xs sm:text-sm">
          <caption className="sr-only">Monthly income, expenses, and result, {period}</caption>
          <thead>
            <tr className="border-b border-divider text-start"><th scope="col" className={`${th} text-start`}>Month</th><th scope="col" className={`${th} text-end`}>Income</th><th scope="col" className={`${th} text-end`}>Expenses</th><th scope="col" className={`${th} text-end`}>Result</th></tr>
          </thead>
          <tbody className="divide-y divide-divider">
            {comparison.months.map((month) => (
              <tr key={month.month}>
                <th scope="row" className={`${th} text-start font-normal`}>{monthName(month.month, 'short')}</th>
                <td className={`${td} text-end`}>{brl.format(month.income)}</td>
                <td className={`${td} text-end`}>{brl.format(month.expense)}</td>
                <td className={`${td} text-end font-semibold`}>{brl.format(month.result)}{Number(month.result) < 0 && <span className="block text-xs font-normal text-muted">Deficit</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Categories({ breakdown }) {
  const name = monthName(breakdown.month);
  return (
    <section className={panel} aria-labelledby="dashboard-categories">
      <h2 id="dashboard-categories" className="text-section font-semibold">Expenses by category · {name}</h2>
      {breakdown.categories.length === 0 ? (
        <>
          <p className="mt-1 text-sm text-muted">Total paid {brl.format(breakdown.total)}</p>
          <p className="mt-3 text-muted">No paid expenses in {name}. <a className={link} href="/expenses">Go to expenses</a></p>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">Total paid {brl.format(breakdown.total)}</p>
          <ul className="mt-3 grid gap-3">
            {breakdown.categories.map((category) => (
              <li key={category.category_id}>
                <div className="flex justify-between gap-4"><span className="min-w-0 wrap-anywhere">{category.name}</span><span className="tabular-nums">{percent.format(category.share)}%</span></div>
                <div className="mt-1 h-2 rounded-control bg-accent-tint" aria-hidden="true"><div className="h-2 rounded-control bg-accent" style={{ width: `${category.share}%` }} /></div>
              </li>
            ))}
          </ul>
          <div role="region" aria-label="Expenses by category table" tabIndex={0} className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Paid expenses by category, {name}</caption>
              <thead><tr className="border-b border-divider"><th scope="col" className={`${th} text-start`}>Category</th><th scope="col" className={`${th} text-end`}>Amount</th><th scope="col" className={`${th} text-end`}>Share</th></tr></thead>
              <tbody className="divide-y divide-divider">
                {breakdown.categories.map((category) => (
                  <tr key={category.category_id}>
                    <th scope="row" className={`${th} text-start font-normal wrap-anywhere`}>{category.name}</th>
                    <td className={`${td} text-end`}>{brl.format(category.total)}</td>
                    <td className={`${td} text-end`}>{percent.format(category.share)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const stopWatching = watchSessionChanges(() => {
      controller.abort();
      setView({ status: 'session-changed' });
    });
    const month = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
    loadProtectedResource('/api/accounts', controller.signal).then(async (session) => {
      if (session.status !== 'ready') return [session];
      const prepared = await writeProtectedResource('/api/cash-flow/prepare', 'POST', { month }, session.sessionContext);
      if (prepared.status) return [prepared];
      if (prepared.errors) throw new Error('Could not prepare the projection');
      return Promise.all(['summary', 'comparison', 'categories'].map((name) => loadProtectedResource(`/api/dashboard/${name}`, controller.signal)));
    }).then((results) => {
      if (controller.signal.aborted) return;
      const blocked = results.find((result) => result.status !== 'ready');
      if (blocked) setView(blocked);
      else if (new Set(results.map((result) => result.sessionContext)).size > 1) setView({ status: 'session-changed' });
      else setView({ status: 'ready', summary: results[0].data, comparison: results[1].data, breakdown: results[2].data });
    }).catch(() => {
      if (!controller.signal.aborted) setView({ status: 'error' });
    });
    return () => {
      controller.abort();
      stopWatching();
    };
  }, [attempt]);

  if (view.status === 'signed-out') {
    return <PublicLayout title="Dashboard"><p className="text-muted">Sign in to view your dashboard.</p><a className={link} href="/login">Sign in</a></PublicLayout>;
  }

  return (
    <AuthenticatedLayout title="Dashboard" navigation={financialNavigation(path)}>
      {view.status === 'loading' && <p role="status" className="text-muted">Loading dashboard…</p>}
      {view.status === 'unverified' && <p role="status" className="text-muted">A verified email is required to view the dashboard.</p>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {['error', 'not-found'].includes(view.status) && <>
        <FormFeedback error="We could not load the dashboard." />
        <div className="mt-4"><Button variant="secondary" onClick={() => { setView({ status: 'loading' }); setAttempt((value) => value + 1); }}>Try again</Button></div>
      </>}
      {view.status === 'ready' && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <Summary summary={view.summary} />
          <Comparison comparison={view.comparison} />
          <Categories breakdown={view.breakdown} />
        </div>
      )}
    </AuthenticatedLayout>
  );
}
