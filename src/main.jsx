import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import AccountsPage from './accounts/AccountsPage.jsx';
import CategoriesPage from './categories/CategoriesPage.jsx';
import LoginPage from './identity/LoginPage.jsx';
import RegistrationPage from './identity/RegistrationPage.jsx';

const root = createRoot(document.getElementById('root'));
const pathname = window.location.pathname;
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
} else if (pathname === '/categories' || categoryEdit) {
  render(CategoriesPage, { categoryId: categoryEdit?.[1] });
} else {
  render(App);
}
