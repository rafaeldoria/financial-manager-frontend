import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import AccountsPage from './accounts/AccountsPage.jsx';
import { entryOptions } from './entries/entryOptions.js';
import EntriesPage from './entries/EntriesPage.jsx';
import CategoriesPage from './categories/CategoriesPage.jsx';
import LoginPage from './identity/LoginPage.jsx';
import RegistrationPage from './identity/RegistrationPage.jsx';
import TransfersPage from './transfers/TransfersPage.jsx';
import SchedulesPage from './schedules/SchedulesPage.jsx';
import InstallmentsPage from './installments/InstallmentsPage.jsx';
import CashFlowPage from './cashflow/CashFlowPage.jsx';
import DashboardPage from './dashboard/DashboardPage.jsx';

const root = createRoot(document.getElementById('root'));
const pathname = window.location.pathname;
const entries = /^\/(income|expenses)(?:\/(new|[0-9]+)(\/edit)?)?$/.exec(pathname);
const transfers = /^\/transfers(?:\/(new|[0-9]+)(\/edit)?)?$/.exec(pathname);
const schedules = /^\/recurrences(?:\/(new|[0-9]+)(\/edit)?)?$/.exec(pathname);
const installments = /^\/installments(?:\/(new|[0-9]+))?$/.exec(pathname);
const categoryEdit = /^\/categories\/([0-9]+)\/edit$/.exec(pathname);
const accountEdit = /^\/accounts\/([0-9]+)\/edit$/.exec(pathname);

function render(Page, props) {
  root.render(
    <StrictMode>
      <Page {...props} />
    </StrictMode>,
  );
}

if (import.meta.env.DEV && pathname === '/foundation') {
  import('./foundation/FoundationPreview.jsx').then(({ default: FoundationPreview }) => {
    render(FoundationPreview);
  });
} else if (pathname === '/register') {
  render(RegistrationPage);
} else if (pathname === '/login') {
  render(LoginPage);
} else if (pathname === '/accounts' || accountEdit) {
  render(AccountsPage, { accountId: accountEdit?.[1] });
} else if (entries && !(entries[2] === 'new' && entries[3])) {
  const [, kind, target, editing] = entries;
  const mode = target === 'new' ? 'new' : editing ? 'edit' : target ? 'detail' : 'list';
  render(EntriesPage, { options: entryOptions[kind], entryId: target === 'new' ? undefined : target, mode });
} else if (transfers && !(transfers[1] === 'new' && transfers[2])) {
  const [, target, editing] = transfers;
  const mode = target === 'new' ? 'new' : editing ? 'edit' : target ? 'detail' : 'list';
  render(TransfersPage, { transferId: target === 'new' ? undefined : target, mode });
} else if (schedules && !(schedules[1] === 'new' && schedules[2])) {
  const [, target, editing] = schedules;
  render(SchedulesPage, { id: target === 'new' ? undefined : target, mode: target === 'new' ? 'new' : editing ? 'edit' : target ? 'detail' : 'list' });
} else if (installments) {
  const target = installments[1];
  render(InstallmentsPage, { id: target === 'new' ? undefined : target, mode: target === 'new' ? 'new' : target ? 'detail' : 'list' });
} else if (pathname === '/dashboard') {
  render(DashboardPage);
} else if (pathname === '/cash-flow') {
  render(CashFlowPage);
} else if (pathname === '/categories' || categoryEdit) {
  render(CategoriesPage, { categoryId: categoryEdit?.[1] });
} else {
  render(App);
}
