import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { resolveRoute } from './routes.js';

// One chunk per page: a page load only downloads the code of the page it shows.
const pages = {
  home: lazy(() => import('./identity/HomePage.jsx')),
  login: lazy(() => import('./identity/LoginPage.jsx')),
  register: lazy(() => import('./identity/RegistrationPage.jsx')),
  'verify-email': lazy(() => import('./identity/VerifyEmailPage.jsx')),
  'forgot-password': lazy(() => import('./identity/ForgotPasswordPage.jsx')),
  'reset-password': lazy(() => import('./identity/ResetPasswordPage.jsx')),
  dashboard: lazy(() => import('./dashboard/DashboardPage.jsx')),
  'cash-flow': lazy(() => import('./cashflow/CashFlowPage.jsx')),
  profile: lazy(() => import('./identity/ProfilePage.jsx')),
  accounts: lazy(() => import('./accounts/AccountsPage.jsx')),
  categories: lazy(() => import('./categories/CategoriesPage.jsx')),
  entries: lazy(() => import('./entries/EntriesPage.jsx')),
  transfers: lazy(() => import('./transfers/TransfersPage.jsx')),
  schedules: lazy(() => import('./schedules/SchedulesPage.jsx')),
  installments: lazy(() => import('./installments/InstallmentsPage.jsx')),
  'not-found': lazy(() => import('./identity/NotFoundPage.jsx')),
  ...(import.meta.env.DEV && { foundation: lazy(() => import('./foundation/FoundationPreview.jsx')) }),
};

const { name, props } = resolveRoute(window.location.pathname, { development: import.meta.env.DEV });
const Page = pages[name];

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Suspense fallback={<p role="status" className="p-4 text-muted">Loading…</p>}>
      <Page {...props} />
    </Suspense>
  </StrictMode>,
);
